(() => {
  "use strict";

  const canvas = document.querySelector("#game");
  const ctx = canvas.getContext("2d", { alpha: false });
  const gsap = window.gsap;
  const endingFrame = document.querySelector("#ending-frame");

  const query = new URLSearchParams(window.location.search);
  const openingEnabled = query.get("opening") !== "0" && !query.has("skipOpening");
  const ENDING_SRC = "./ending.html?embed=1&clean=1&v=joined-ending-1";

  const WORLD = { w: 844, h: 390, ground: 306 };
  const TAU = Math.PI * 2;

  const CONFIG = {
    player: {
      startX: 190,
      speed: 430,
      glowDrainFail: 0,
      hitRadius: 46,
      strikeCooldown: 0.35,
      strikeRange: 210,
      dashCooldown: 0.6,
      dashDuration: 0.2,
      dashIFrame: 0.15,
      dashSpeed: 980,
    },
    greed: {
      x: 620,
      y: 230,
      startBloat: 0.86,
      exposeAt: 0.1,
      breathNa: 4.5,
      breathTu: 1.8,
      siphon: 0.04,
      grabSiphon: 0.22,
      ambientFeed: 0.006,
      embraceHold: 1.2,
      reInflate: 0.3,
    },
    introDuration: 3.4,
    failRestart: 2.8,
    endingStartDelay: 5.2,
  };
  const FIGURE = { headY: 92, bodyHitY: 66, handX: 48, handY: 72 };

  const layout = { viewW: 1, viewH: 1, scale: 1, ox: 0, oy: 0, dpr: 1 };
  const pointer = {
    active: false,
    id: null,
    x: CONFIG.player.startX,
    y: WORLD.ground,
    startX: CONFIG.player.startX,
    startY: WORLD.ground,
    lastX: CONFIG.player.startX,
    lastY: WORLD.ground,
    aimX: CONFIG.greed.x,
    aimY: CONFIG.greed.y,
    aimUpdatedAt: -999,
    hasAim: false,
    downAt: 0,
    dashed: false,
  };
  const keys = new Set();

  const rng = mulberry32(0x51a0f);
  const ruins = makeRuins();
  const grasses = makeGrass();
  const grain = makeGrain();
  const tendrilSeeds = Array.from({ length: 50 }, (_, i) => ({
    angle: lerp(-2.72, 0.96, i / 49) + Math.sin(i * 2.17) * 0.23 + (rng() - 0.5) * 0.72,
    curl: rng() * 1.95 + 0.55,
    thickness: rng() * 4.5 + 1.8,
    length: rng() * 0.8 + 0.52,
    phase: rng() * TAU,
    side: i % 2 ? -1 : 1,
    taper: 0.48 + rng() * 0.52,
    root: 0.22 + rng() * 0.44,
  }));

  const audio = createAudio();
  let openingCompleted = !openingEnabled;
  let chapterCardSeen = openingEnabled;
  const game = {
    mode: openingCompleted ? "intro" : "opening",
    time: 0,
    modeTime: 0,
    player: null,
    greed: null,
    motes: [],
    particles: [],
    shockwaves: [],
    attacks: [],
    slashes: [],
    flows: [],
    ghosts: [],
    fx: { shake: 0, flash: 0, warm: 0, hitStop: 0 },
    lastOpen: false,
    wonOnce: false,
    failedOnce: false,
    chapterCard: false,
    endingQueued: false,
    endingStarted: false,
    endingComplete: false,
  };
  let endingTransitionTimer = 0;

  window.__greedDebug = {
    snapshot: () => ({
      mode: game.mode,
      modeTime: Number(game.modeTime.toFixed(2)),
      playerGlow: Number(game.player.glow.toFixed(3)),
      playerX: Number(game.player.x.toFixed(1)),
      greedBloat: Number(game.greed.bloat.toFixed(3)),
      greedBreath: game.greed.breath,
      greedStagger: Number(game.greed.stagger.toFixed(3)),
      coreExposed: isCoreExposed(),
      coreHold: Number(game.greed.coreHold.toFixed(3)),
      phaseOpen: greedPhase().open,
      phaseClosed: greedPhase().closed,
      attacks: game.attacks.length,
      grabbed: game.player.grabbed > 0,
      manualAim: pointer.hasAim,
      aimX: Number(pointer.aimX.toFixed(1)),
      aimY: Number(pointer.aimY.toFixed(1)),
      endingQueued: game.endingQueued,
      endingStarted: game.endingStarted,
      endingComplete: game.endingComplete,
      endingFrameLoaded: Boolean(endingFrame?.getAttribute("src")),
      lastSlash: game.slashes.length
        ? {
            x1: Number(game.slashes[game.slashes.length - 1].x1.toFixed(1)),
            y1: Number(game.slashes[game.slashes.length - 1].y1.toFixed(1)),
            x2: Number(game.slashes[game.slashes.length - 1].x2.toFixed(1)),
            y2: Number(game.slashes[game.slashes.length - 1].y2.toFixed(1)),
          }
        : null,
    }),
    reset: resetGame,
    startFromOpening,
    forcePlay: () => {
      openingCompleted = true;
      game.mode = "play";
      game.modeTime = 0;
      game.greed.spawn = 1;
    },
    forceFail: () => {
      openingCompleted = true;
      resetGame();
      game.mode = "play";
      game.modeTime = 0;
      game.greed.spawn = 1;
      enterFail();
    },
    forceWin: () => {
      openingCompleted = true;
      resetGame();
      game.mode = "play";
      game.modeTime = 0;
      game.greed.spawn = 1;
      game.greed.bloat = 0;
      game.greed.exposure = 1;
      game.greed.coreHold = CONFIG.greed.embraceHold;
      enterWin();
    },
    startEnding: beginEndingTransition,
  };

  resetGame();
  resize();
  window.addEventListener("resize", resize);
  window.addEventListener("orientationchange", () => setTimeout(resize, 120));

  canvas.addEventListener("pointerdown", onPointerDown, { passive: false });
  window.addEventListener("pointermove", onPointerMove, { passive: false });
  window.addEventListener("pointerup", onPointerUp, { passive: false });
  window.addEventListener("pointercancel", onPointerUp, { passive: false });
  window.addEventListener("mousemove", onMouseAim, { passive: true });
  canvas.addEventListener("mousedown", onMouseAim, { passive: true });
  window.addEventListener("mouseup", onMouseAim, { passive: true });
  window.addEventListener("message", onWindowMessage);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);

  let last = performance.now();
  requestAnimationFrame(tick);

  function startFromOpening() {
    if (openingCompleted && game.mode !== "opening") return;
    openingCompleted = true;
    chapterCardSeen = true;
    resetGame();
    game.mode = "intro";
    game.modeTime = 0;
    game.time = 0;
    last = performance.now();
  }

  function resetGame() {
    resetEndingLayer();
    game.mode = openingCompleted ? "intro" : "opening";
    game.time = 0;
    game.modeTime = 0;
    game.particles = [];
    game.shockwaves = [];
    game.attacks = [];
    game.slashes = [];
    game.flows = [];
    game.ghosts = [];
    game.fx = { shake: 0, flash: 0, warm: 0, hitStop: 0 };
    game.lastOpen = false;
    game.wonOnce = false;
    game.failedOnce = false;
    game.chapterCard = openingCompleted && !chapterCardSeen;
    game.endingQueued = false;
    game.endingStarted = false;
    game.endingComplete = false;
    if (game.chapterCard) chapterCardSeen = true;
    pointer.active = false;
    pointer.id = null;
    pointer.dashed = false;

    game.player = {
      x: CONFIG.player.startX,
      y: WORLD.ground,
      targetX: CONFIG.player.startX,
      glow: 0.95,
      strikeCooldown: 0,
      dashCooldown: 0,
      dashTimer: 0,
      dashDir: 1,
      dashCoreChecked: false,
      strikePose: 0,
      aggression: 0,
      gold: 0,
      grabbed: 0,
      face: 1,
      bob: 0,
      invuln: 0,
      wrest: 0,
      backlash: 0,
      hitStop: 0,
    };

    game.greed = {
      x: CONFIG.greed.x,
      y: CONFIG.greed.y,
      bloat: CONFIG.greed.startBloat,
      breath: "na",
      breathTimer: CONFIG.greed.breathNa,
      attackClock: 0.48,
      stagger: 0,
      exposure: 0,
      coreHold: 0,
      grabCooldown: 0,
      hitFlash: 0,
      reInflateFlash: 0,
      wrestFlash: 0,
      staggerFlash: 0,
      spawn: 0,
      vanish: 0,
    };

    game.motes = Array.from({ length: 38 }, (_, i) => makeMote(i));
  }

  function tick(now) {
    const dt = Math.min(0.033, Math.max(0, (now - last) / 1000));
    last = now;
    update(dt);
    render();
    requestAnimationFrame(tick);
  }

  function update(dt) {
    game.time += dt;
    game.modeTime += dt;
    updateParticles(dt);
    updateAudio();

    if (game.mode === "opening") {
      return;
    }

    if (game.mode === "intro") {
      updateIntro(dt);
      return;
    }
    if (game.mode === "play") {
      updatePlay(dt);
      return;
    }
    if (game.mode === "fail") {
      if (game.modeTime > CONFIG.failRestart) resetGame();
      return;
    }
    if (game.mode === "win") {
      game.player.gold = approach(game.player.gold, 1, dt * 0.6);
      game.greed.vanish = approach(game.greed.vanish, 1, dt * 0.8);
      if (game.modeTime >= CONFIG.endingStartDelay) beginEndingTransition();
    }
  }

  function updateIntro(dt) {
    const t = game.modeTime;
    game.greed.spawn = clamp01(easeOutCubic((t + 0.25) / 2.65));
    game.player.glow = 0.88 + Math.sin(t * 4) * 0.035;
    game.player.x = lerp(205, CONFIG.player.startX, easeInOutCubic(clamp01(t / 2.4)));
    game.player.targetX = game.player.x;

    if (t < 3.4 && rng() < dt * 20) {
      spawnParticle(
        lerp(WORLD.w + 80, CONFIG.greed.x, game.greed.spawn) + (rng() - 0.5) * 210,
        58 + rng() * (WORLD.ground - 92),
        "#050505",
        10 + rng() * 18,
        1.2,
        (rng() - 0.5) * 120,
        -260 - rng() * 160,
      );
    }

    if (t > 1.1 && rng() < dt * 18) {
      spawnSpark(CONFIG.greed.x + (rng() - 0.5) * 230, CONFIG.greed.y + (rng() - 0.5) * 120, 0.7);
    }

    if (t > CONFIG.introDuration) {
      game.mode = "play";
      game.modeTime = 0;
      game.greed.spawn = 1;
      audio.heartbeat();
    }
  }

  function updatePlay(dt) {
    const p = game.player;
    const g = game.greed;
    const phase = greedPhase();
    const open = phase.open;
    const coreExposed = isCoreExposed();

    if (open && !game.lastOpen) {
      burstMist(g.x, g.y, 10, "rgba(247,214,159,0.32)");
    }
    game.lastOpen = open;

    updatePlayerMovement(dt);
    updateCharge(dt);
    updateMotes(dt, coreExposed);
    updateWrest(dt, phase, coreExposed);

    g.hitFlash = Math.max(0, g.hitFlash - dt * 2.5);
    g.reInflateFlash = Math.max(0, g.reInflateFlash - dt * 2.8);
    g.wrestFlash = Math.max(0, g.wrestFlash - dt * 3.6);
    g.grabCooldown = Math.max(0, g.grabCooldown - dt);
    p.invuln = Math.max(0, p.invuln - dt);
    p.backlash = Math.max(0, p.backlash - dt * 3.4);

    if (!coreExposed) {
      updateSiphonAndGrab(dt, phase);
      g.exposure = approach(g.exposure, clamp01((CONFIG.greed.exposeAt - g.bloat) / CONFIG.greed.exposeAt), dt * 2);
      if (g.bloat <= CONFIG.greed.exposeAt) {
        g.bloat = Math.min(g.bloat, CONFIG.greed.exposeAt * 0.82);
        g.exposure = approach(g.exposure, 1, dt * 5);
        burstMist(g.x, g.y, 34, "rgba(255,222,167,0.52)");
        audio.chime(0.7);
      }
    } else {
      updateEmbrace(dt);
    }

    p.glow = clamp01(p.glow);
    if (p.glow <= CONFIG.player.glowDrainFail) {
      enterFail();
    }
  }

  function updatePlayerMovement(dt) {
    const p = game.player;
    let desired = p.targetX;
    let keyboard = 0;
    if (keys.has("arrowleft") || keys.has("a")) keyboard -= 1;
    if (keys.has("arrowright") || keys.has("d")) keyboard += 1;
    if (keyboard) desired = p.x + keyboard * CONFIG.player.speed * 0.7;

    desired = clamp(desired, 115, 1130);
    const leftEdge = greedLeftEdge();
    if (p.x <= game.greed.x && desired > leftEdge) desired = leftEdge;

    const grabSlow = p.grabbed > 0 ? 0.38 : 1;
    const before = p.x;
    p.x = approach(p.x, desired, CONFIG.player.speed * grabSlow * dt);
    if (before <= game.greed.x && p.x > leftEdge) p.x = leftEdge;
    p.face = p.x < game.greed.x ? 1 : -1;
    p.bob += dt * (Math.abs(p.x - before) > 0.1 ? 11 : 4.5);

    if (p.grabbed > 0) {
      p.grabbed = Math.max(0, p.grabbed - dt);
      p.x = lerp(p.x, Math.min(game.greed.x - 70, greedLeftEdge() + 12), dt * 2.2);
    }
  }

  function updateCharge(dt) {
    const p = game.player;
    if (pointer.active || keys.has(" ")) {
      p.charge = clamp(p.charge + dt, 0, CONFIG.player.chargeMax);
      p.shield = approach(p.shield, clamp01(p.charge / 0.42), dt * 5.5);
    } else {
      p.shield = approach(p.shield, 0, dt * 3.8);
    }
  }

  function updateWrest(dt, phase, coreExposed) {
    const p = game.player;
    const g = game.greed;
    const holding = pointer.active || keys.has(" ");
    const bodyD = dist(p.x, WORLD.ground - FIGURE.bodyHitY, g.x, g.y);
    const near = bodyD < greedRadius() + CONFIG.player.wrestRange;
    p.wrest = approach(p.wrest, holding && near ? 1 : 0, dt * 6);

    if (!holding || !near) return;

    if (coreExposed) {
      return;
    }

    if (phase.open) {
      const closeness = clamp01(1 - (bodyD - greedRadius() * 0.42) / CONFIG.player.wrestRange);
      const pull = (CONFIG.player.wrestRate + p.shield * 0.07) * (0.35 + closeness * 0.9) * dt;
      g.bloat = clamp01(g.bloat - pull);
      g.hitFlash = Math.max(g.hitFlash, 0.32 + closeness * 0.38);
      g.wrestFlash = 1;
      p.glow = clamp01(p.glow + pull * 0.9);
      p.x = approach(p.x, greedLeftEdge() + 8, CONFIG.player.pushForce * closeness * dt);

      if (rng() < dt * (28 + closeness * 36)) {
        const sx = lerp(g.x, p.x, 0.28 + rng() * 0.46);
        const sy = lerp(g.y, WORLD.ground - FIGURE.headY, rng());
        spawnSpark(sx, sy, 0.85 + closeness * 0.45);
      }
      if (rng() < dt * 7) addShockwave(p.x + 32 * p.face, WORLD.ground - FIGURE.handY, 0.34, "#ffe3ad");
      audio.setDrone(0.16);
    } else if (phase.closed && g.grabCooldown <= 0 && p.invuln <= 0) {
      p.backlash = 1;
      p.grabbed = 0.42;
      p.glow = clamp01(p.glow - 0.075);
      p.x = Math.max(115, p.x - 64);
      p.targetX = p.x;
      g.bloat = clamp01(g.bloat + 0.035);
      g.grabCooldown = 1.05;
      burstMist(p.x + 36 * p.face, WORLD.ground - FIGURE.handY, 22, "rgba(0,0,0,0.8)");
      addShockwave(p.x + 34 * p.face, WORLD.ground - FIGURE.handY, 0.86, "#0a0908");
      audio.startle();
    }
  }

  function updateMotes(dt, coreExposed) {
    const p = game.player;
    const g = game.greed;
    for (let i = 0; i < game.motes.length; i += 1) {
      const mote = game.motes[i];
      mote.life += dt;
      const pull = coreExposed ? 7 : 16 + g.bloat * 34;
      const toG = norm(g.x - mote.x, g.y - mote.y);
      mote.x += (toG.x * pull + Math.sin(game.time * 1.7 + mote.seed) * 12) * dt;
      mote.y += (toG.y * pull + Math.cos(game.time * 1.2 + mote.seed) * 9) * dt;

      const playerHead = getPlayerHead();
      if (dist(mote.x, mote.y, playerHead.x, playerHead.y) < 48 + p.shield * 18) {
        p.glow = clamp01(p.glow + 0.035);
        spawnSpark(mote.x, mote.y, 0.8);
        game.motes[i] = makeMote(i);
        continue;
      }

      if (!coreExposed && dist(mote.x, mote.y, g.x, g.y) < greedRadius() * 0.55) {
        g.bloat = clamp01(g.bloat + CONFIG.greed.ambientFeed);
        spawnParticle(g.x, g.y, "rgba(0,0,0,0.75)", 18, 0.7, (rng() - 0.5) * 90, (rng() - 0.5) * 90);
        game.motes[i] = makeMote(i);
      }
    }
  }

  function updateSiphonAndGrab(dt, phase) {
    const p = game.player;
    const g = game.greed;
    const reach = greedReach();
    const bodyD = dist(p.x, WORLD.ground - FIGURE.bodyHitY, g.x, g.y);
    const ambientPull = (0.024 + g.bloat * 0.018) * (1 - p.shield * 0.28);
    p.glow -= ambientPull * dt;

    if (bodyD < reach) {
      const closeness = 1 - bodyD / reach;
      const shieldReduction = 1 - p.shield * 0.66;
      p.glow -= (CONFIG.greed.siphon + g.bloat * 0.066) * closeness * shieldReduction * dt;

      if (phase.closed && g.grabCooldown <= 0 && p.invuln <= 0 && bodyD < reach * 0.82) {
        const grabStrength = 1 - p.shield * 0.68;
        p.grabbed = 0.72 * grabStrength;
        g.grabCooldown = 1.4;
        p.glow -= 0.055 * grabStrength;
        burstMist(p.x, WORLD.ground - FIGURE.headY + 6, 18, "rgba(0,0,0,0.74)");
        audio.startle();
      }
    }

    if (p.grabbed > 0) {
      p.glow -= CONFIG.greed.grabSiphon * (1 - p.shield * 0.42) * dt;
    }
  }

  function updateEmbrace(dt) {
    const p = game.player;
    const g = game.greed;
    const coreDistance = dist(p.x, WORLD.ground - FIGURE.bodyHitY, g.x, g.y);
    const holding = pointer.active || keys.has(" ");
    if (holding && coreDistance < 116) {
      g.coreHold = clamp(g.coreHold + dt, 0, CONFIG.greed.embraceHold);
      p.glow = clamp01(p.glow + dt * 0.06);
      p.x = lerp(p.x, g.x - 66, dt * 1.8);
      if (rng() < dt * 24) spawnSpark(lerp(p.x, g.x, rng()), lerp(WORLD.ground - FIGURE.headY, g.y, rng()), 1);
      if (g.coreHold >= CONFIG.greed.embraceHold) enterWin();
    } else {
      g.coreHold = Math.max(0, g.coreHold - dt * 0.45);
    }
  }

  function fireCharge() {
    if (game.mode === "fail") {
      resetGame();
      return;
    }
    if (game.mode === "win") {
      return;
    }
    if (game.mode !== "play") return;

    const p = game.player;
    const g = game.greed;
    const coreExposed = isCoreExposed();
    const nearCore = dist(p.x, WORLD.ground - FIGURE.bodyHitY, g.x, g.y) < 122;
    if (coreExposed && nearCore && g.coreHold < CONFIG.greed.embraceHold * 0.58) {
      reInflateGreed();
      p.glow = clamp01(p.glow - 0.04);
    }
    p.charge = 0;
    p.shield = 0;
    p.invuln = 0.12;
  }

  function reInflateGreed() {
    const g = game.greed;
    g.bloat = clamp01(g.bloat + CONFIG.greed.reInflate);
    g.exposure = 0;
    g.coreHold = 0;
    g.reInflateFlash = 1;
    burstMist(g.x, g.y, 36, "rgba(0,0,0,0.86)");
    addShockwave(g.x, g.y, 1.35, "#0a0908");
    audio.fracture();
  }

  function enterFail() {
    if (game.mode === "fail") return;
    game.mode = "fail";
    game.modeTime = 0;
    game.failedOnce = true;
    burstMist(game.player.x, WORLD.ground - FIGURE.bodyHitY, 48, "rgba(0,0,0,0.92)");
    addShockwave(game.player.x, WORLD.ground - FIGURE.bodyHitY, 2.4, "#050505");
    audio.fail();
  }

  function enterWin() {
    if (game.mode === "win") return;
    game.mode = "win";
    game.modeTime = 0;
    game.wonOnce = true;
    game.player.gold = 0.36;
    burstMist(game.greed.x, game.greed.y, 64, "rgba(255,219,139,0.72)");
    addShockwave(game.greed.x, game.greed.y, 2.2, "#ffd98b");
    audio.win();
  }

  function render() {
    document.body.dataset.gameMode = game.mode;
    document.body.dataset.world = `${WORLD.w}x${WORLD.h}`;
    ctx.setTransform(layout.dpr, 0, 0, layout.dpr, 0, 0);
    ctx.clearRect(0, 0, layout.viewW, layout.viewH);
    ctx.fillStyle = "#020202";
    ctx.fillRect(0, 0, layout.viewW, layout.viewH);

    ctx.save();
    ctx.translate(layout.ox, layout.oy);
    ctx.scale(layout.scale, layout.scale);
    drawWorld();
    ctx.restore();
  }

  function drawWorld() {
    drawSky();
    drawFarRuins();
    drawGround();
    drawMotes();
    drawBreathSignals();
    drawShadows();
    drawTendrils(true);
    drawGreed();
    drawWrestLight();
    drawPlayer();
    drawTendrils(false);
    drawParticles();
    drawShockwaves();
    drawForegroundGrass();
    drawHud();
    drawPost();
  }

  function drawSky() {
    const sky = ctx.createLinearGradient(0, 0, 0, WORLD.h);
    sky.addColorStop(0, "#040607");
    sky.addColorStop(0.28, "#07110f");
    sky.addColorStop(0.62, "#242034");
    sky.addColorStop(1, "#090a0d");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, WORLD.w, WORLD.h);

    drawRadial(game.player.x, WORLD.ground - FIGURE.headY + 8, 14, 285 + game.player.glow * 92, "rgba(255,238,202,0.46)", "rgba(255,215,154,0)");
    if (game.mode === "win") {
      drawRadial(game.player.x + 12, WORLD.ground - 112, 8, 590, "rgba(255,209,102,0.44)", "rgba(255,209,102,0)");
    }
    drawRadial(game.greed.x, game.greed.y, 70, 360, "rgba(0,0,0,0.48)", "rgba(0,0,0,0)");

    ctx.save();
    ctx.globalAlpha = 0.22;
    const fog = ctx.createLinearGradient(0, 260, 0, 560);
    fog.addColorStop(0, "rgba(255,243,220,0)");
    fog.addColorStop(0.58, "rgba(255,243,220,0.44)");
    fog.addColorStop(1, "rgba(255,243,220,0)");
    ctx.fillStyle = fog;
    ctx.fillRect(0, 240, WORLD.w, 330);
    ctx.restore();
  }

  function drawFarRuins() {
    ctx.save();
    ctx.globalAlpha = 0.42;
    ctx.fillStyle = "#11100f";
    for (const r of ruins.back) ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.globalAlpha = 0.56;
    ctx.fillStyle = "#0b0b0b";
    for (const r of ruins.front) ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.restore();
  }

  function drawGround() {
    ctx.save();
    ctx.fillStyle = "#0b0908";
    ctx.fillRect(0, WORLD.ground, WORLD.w, WORLD.h - WORLD.ground);

    const groundGlow = ctx.createRadialGradient(game.player.x, WORLD.ground, 0, game.player.x, WORLD.ground, 350);
    groundGlow.addColorStop(0, `rgba(255,230,183,${0.16 + game.player.glow * 0.12})`);
    groundGlow.addColorStop(1, "rgba(255,230,183,0)");
    ctx.fillStyle = groundGlow;
    ctx.fillRect(0, WORLD.ground - 90, WORLD.w, 190);

    ctx.strokeStyle = "rgba(231,214,185,0.18)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, WORLD.ground + 1);
    for (let x = 0; x <= WORLD.w; x += 46) {
      ctx.lineTo(x, WORLD.ground + Math.sin(x * 0.017) * 3);
    }
    ctx.stroke();

    ctx.globalAlpha = 0.24;
    ctx.fillStyle = "#1a1511";
    for (let i = 0; i < 44; i += 1) {
      const x = (i * 127) % WORLD.w;
      const y = WORLD.ground + 15 + ((i * 43) % 120);
      ctx.fillRect(x, y, 24 + (i % 5) * 18, 1 + (i % 4));
    }
    ctx.restore();
  }

  function drawShadows() {
    ctx.save();
    drawFigureShadow(game.player.x, WORLD.ground, 0.74, game.player.glow);
    if (game.greed.spawn > 0.03) {
      ctx.globalAlpha = 0.46 * game.greed.spawn;
      ctx.fillStyle = "#010101";
      ctx.beginPath();
      ctx.ellipse(game.greed.x + 30, WORLD.ground + 12, greedRadius() * 1.04, 34 + game.greed.bloat * 18, 0.05, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawMotes() {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const mote of game.motes) {
      const pulse = 0.7 + Math.sin(game.time * 3 + mote.seed) * 0.3;
      drawRadial(mote.x, mote.y, 0, 18 * pulse, "rgba(255,235,190,0.9)", "rgba(255,213,145,0)");
      ctx.fillStyle = "rgba(255,247,221,0.82)";
      ctx.beginPath();
      ctx.arc(mote.x, mote.y, 1.4 + pulse * 1.4, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawBreathSignals() {
    if (game.mode !== "play" || isCoreExposed()) return;
    const phase = greedPhase();
    const g = game.greed;
    const openA = clamp01((phase.value + 0.1) / 1.1);
    const closedA = clamp01((-phase.value - 0.35) / 0.65);

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    for (let i = 0; i < 3; i += 1) {
      const t = (game.time * 0.42 + i / 3) % 1;
      const r = 86 + t * (phase.open ? 210 : 142);
      const a = (1 - t) * (phase.open ? 0.18 + openA * 0.2 : 0.08);
      ctx.strokeStyle = `rgba(255,226,177,${a})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(g.x, g.y, r, Math.PI * 0.72, Math.PI * 1.42);
      ctx.stroke();
    }

    if (closedA > 0.04) {
      for (let i = 0; i < 5; i += 1) {
        const t = (game.time * 0.9 + i / 5) % 1;
        const x0 = lerp(g.x - 420, g.x - 110, t);
        const y0 = g.y - 50 + Math.sin(i * 1.7) * 56;
        ctx.strokeStyle = `rgba(255,219,164,${closedA * (0.1 + t * 0.22)})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x0 + 32, y0 + Math.sin(game.time * 4 + i) * 6);
        ctx.stroke();
      }
    }

    if (game.modeTime < 6.5 && game.player.glow > 0.18) {
      drawGuidanceArrows(openA);
    }
    ctx.restore();
  }

  function drawGuidanceArrows(alpha) {
    const a = clamp01(alpha) * clamp01(1 - game.modeTime / 6.5);
    if (a <= 0.02) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = `rgba(255,232,183,${0.2 + a * 0.44})`;
    ctx.fillStyle = `rgba(255,238,205,${0.24 + a * 0.5})`;
    ctx.lineWidth = 3;
    for (let i = 0; i < 6; i += 1) {
      const x = 150 + i * 66 + Math.sin(game.time * 3 + i) * 5;
      const y = WORLD.ground - 112 + Math.sin(game.time * 2 + i * 0.8) * 4;
      ctx.beginPath();
      ctx.moveTo(x - 18, y);
      ctx.lineTo(x + 14, y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + 22, y);
      ctx.lineTo(x + 8, y - 9);
      ctx.lineTo(x + 8, y + 9);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawTendrils(behind) {
    const g = game.greed;
    if (g.spawn <= 0.02 || game.mode === "win") return;
    const phase = greedPhase();
    const coreExposed = isCoreExposed();
    const radius = greedRadius();
    ctx.save();
    ctx.globalAlpha = g.spawn * (coreExposed ? 0.56 : 0.92) * (1 - g.vanish);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.shadowColor = "rgba(0,0,0,0.92)";
    ctx.shadowBlur = 20;
    for (let i = 0; i < tendrilSeeds.length; i += 1) {
      if ((i % 2 === 0) !== behind) continue;
      const seed = tendrilSeeds[i];
      const restless = Math.sin(game.time * (1.3 + seed.curl) + seed.phase);
      const pullToPlayer = phase.closed && !coreExposed && dist(game.player.x, WORLD.ground - FIGURE.bodyHitY, g.x, g.y) < greedReach();
      const len = (coreExposed ? 42 : 62 + g.bloat * 112) * seed.length * (0.72 + Math.abs(restless) * 0.32);
      const angle = seed.angle + restless * 0.18 + (phase.closed ? -0.15 : 0.08) * seed.side;
      const rootAngle = angle - seed.side * 0.18 + Math.sin(seed.phase) * 0.12;
      const sx = g.x + Math.cos(rootAngle) * radius * seed.root;
      const sy = g.y + Math.sin(rootAngle) * radius * (0.22 + seed.root * 0.28);
      let ex = sx + Math.cos(angle) * len;
      let ey = sy + Math.sin(angle) * len * 0.72;
      if (pullToPlayer && i % 3 === 0) {
        ex = lerp(ex, game.player.x, 0.45);
        ey = lerp(ey, WORLD.ground - FIGURE.bodyHitY, 0.45);
      }
      if (coreExposed) {
        ey = Math.max(ey, WORLD.ground - 38 + Math.sin(seed.phase) * 8);
      }

      ctx.strokeStyle = "rgba(0,0,0,0.98)";
      ctx.lineWidth = seed.thickness * (coreExposed ? 0.32 : 0.72 + g.bloat * 0.52);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.bezierCurveTo(
        sx + Math.cos(angle + seed.side * 0.82) * len * (0.22 + seed.root * 0.2),
        sy + Math.sin(angle + 0.6) * len * (0.18 + seed.root * 0.18),
        ex - Math.cos(angle - seed.side * 0.74) * len * (0.18 + seed.taper * 0.16),
        ey - Math.sin(angle - 0.52) * len * (0.16 + seed.taper * 0.16),
        ex,
        ey,
      );
      ctx.stroke();

      ctx.strokeStyle = "rgba(18,16,14,0.74)";
      ctx.lineWidth = Math.max(0.6, seed.thickness * seed.taper * (coreExposed ? 0.12 : 0.24));
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.bezierCurveTo(
        sx + Math.cos(angle + seed.side * 0.82) * len * (0.22 + seed.root * 0.2),
        sy + Math.sin(angle + 0.6) * len * (0.18 + seed.root * 0.18),
        ex - Math.cos(angle - seed.side * 0.74) * len * (0.18 + seed.taper * 0.16),
        ey - Math.sin(angle - 0.52) * len * (0.16 + seed.taper * 0.16),
        ex,
        ey,
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawGreed() {
    const g = game.greed;
    if (g.spawn <= 0.01) return;
    const coreExposed = isCoreExposed();
    const phase = greedPhase();
    const radius = greedRadius();
    const hitGlow = g.hitFlash * 0.5 + g.reInflateFlash * 0.35 + g.wrestFlash * 0.22;
    const vanish = game.mode === "win" ? g.vanish : 0;

    ctx.save();
    ctx.globalAlpha = g.spawn * (1 - vanish * 0.86);
    ctx.translate(g.x, g.y);
    ctx.scale(1 + phase.value * 0.035, 0.95 + g.bloat * 0.16 - phase.value * 0.025);
    ctx.shadowColor = "rgba(0,0,0,0.95)";
    ctx.shadowBlur = 34;
    drawBlobPath(0, 0, radius, game.time, coreExposed);
    const body = ctx.createRadialGradient(-radius * 0.2, -radius * 0.24, 8, 0, 0, radius * 1.1);
    body.addColorStop(0, coreExposed ? "rgba(25,19,12,0.95)" : "rgba(10,9,8,1)");
    body.addColorStop(0.62, "#030303");
    body.addColorStop(1, "#000000");
    ctx.fillStyle = body;
    ctx.fill();

    drawInkFringe(radius, coreExposed);

    if (hitGlow > 0) {
      ctx.globalCompositeOperation = "lighter";
      drawRadial(0, 0, 0, radius * 1.2, `rgba(255,216,158,${hitGlow})`, "rgba(255,216,158,0)");
      ctx.globalCompositeOperation = "source-over";
    }

    if (coreExposed || g.exposure > 0.25) {
      const coreA = clamp01(g.exposure + (coreExposed ? 0.55 : 0));
      ctx.globalCompositeOperation = "lighter";
      drawRadial(0, 0, 0, 68, `rgba(255,224,175,${0.3 * coreA})`, "rgba(255,209,122,0)");
      ctx.fillStyle = `rgba(255,244,215,${0.4 * coreA})`;
      ctx.beginPath();
      ctx.arc(0, 0, 14 + Math.sin(game.time * 5) * 2, 0, TAU);
      ctx.fill();
      ctx.globalCompositeOperation = "source-over";
    }

    drawGreedEyes(radius, coreExposed, vanish);
    ctx.restore();

    if (coreExposed && g.coreHold > 0) drawEmbraceThread(g.coreHold / CONFIG.greed.embraceHold);
  }

  function drawInkFringe(radius, coreExposed) {
    const g = game.greed;
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.95)";
    ctx.strokeStyle = "rgba(0,0,0,0.9)";
    ctx.lineCap = "round";
    for (let i = 0; i < 42; i += 1) {
      const a = i * 2.399 + Math.sin(game.time * 0.9 + i) * 0.08;
      const restless = Math.sin(game.time * (1.1 + (i % 5) * 0.17) + i) * 0.5 + 0.5;
      const base = radius * (0.62 + (i % 7) * 0.045);
      const x = Math.cos(a) * base * 1.06;
      const y = Math.sin(a) * base * 0.82;
      const len = (coreExposed ? 16 : 16 + g.bloat * 24) * (0.4 + restless);
      if (i % 3 === 0) {
        ctx.lineWidth = coreExposed ? 1.6 : 2.1 + restless * 2.6;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len * 0.75);
        ctx.stroke();
      } else {
        ctx.globalAlpha = coreExposed ? 0.38 : 0.48 + restless * 0.36;
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * len, y + Math.sin(a) * len * 0.75, 1.3 + restless * 3.4, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawGreedEyes(radius, coreExposed, vanish) {
    if (coreExposed) return;
    const blink = 0.82 + Math.sin(game.time * 3.2) * 0.08;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = `rgba(255,242,210,${0.9 * (1 - vanish)})`;
    ctx.shadowColor = "rgba(255,222,175,0.92)";
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.ellipse(-radius * 0.2, -radius * 0.1, 10, 18 * blink, -0.1, 0, TAU);
    ctx.ellipse(radius * 0.12, -radius * 0.08, 9, 17 * blink, 0.12, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawWrestLight() {
    const p = game.player;
    if (p.wrest <= 0.02 || game.mode !== "play") return;
    const g = game.greed;
    const hand = getPlayerHand();
    const phase = greedPhase();
    const coreExposed = isCoreExposed();
    const a = p.wrest * (coreExposed ? 0.26 : phase.open ? 0.48 : 0.18);

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = phase.open || coreExposed ? `rgba(255,229,177,${a})` : `rgba(255,210,150,${a * 0.45})`;
    ctx.lineWidth = 3 + p.shield * 4;
    ctx.shadowColor = "rgba(255,221,164,0.95)";
    ctx.shadowBlur = 28;
    ctx.beginPath();
    ctx.moveTo(hand.x, hand.y);
    ctx.bezierCurveTo(lerp(hand.x, g.x, 0.33), hand.y - 28, lerp(hand.x, g.x, 0.66), g.y + 16, g.x, g.y);
    ctx.stroke();

    for (let i = 0; i < 7; i += 1) {
      const t = (game.time * 0.9 + i / 7) % 1;
      const x = lerp(g.x, hand.x, t);
      const y = lerp(g.y, hand.y, t) + Math.sin(game.time * 5 + i) * 8;
      const size = 14 * (1 - Math.abs(t - 0.5));
      drawRadial(x, y, 0, size, `rgba(255,236,201,${a * 0.82 * (1 - t)})`, "rgba(255,194,92,0)");
    }
    ctx.restore();
  }

  function drawPlayer() {
    const p = game.player;
    drawFigure(p.x, WORLD.ground, {
      glow: p.glow,
      charge: p.charge / CONFIG.player.chargeMax,
      shield: p.shield,
      gold: p.gold,
      grabbed: p.grabbed,
      wrest: p.wrest,
      backlash: p.backlash,
      face: p.face,
      bob: Math.sin(p.bob) * 3,
    });
  }

  function drawFigure(x, footY, pose) {
    const headY = footY - FIGURE.headY + pose.bob;
    const bodyTop = footY - 63 + pose.bob;
    const warm = pose.gold;
    const glowA = 0.29 + pose.glow * 0.25;
    const headR = 18 + pose.glow * 2.8;

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    drawRadial(x, headY, 6, 118 + pose.glow * 92 + pose.charge * 38, `rgba(255,240,210,${glowA})`, "rgba(255,205,123,0)");
    if (pose.shield > 0.02) {
      ctx.strokeStyle = `rgba(255,236,203,${0.18 * pose.shield})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(x, headY + 31, 52 + pose.shield * 14, -0.9, TAU - 0.2);
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.translate(x, pose.bob);
    if (pose.grabbed > 0 || pose.backlash > 0) ctx.rotate(Math.sin(game.time * 34) * 0.04 * Math.max(pose.grabbed, pose.backlash));

    const fill = ctx.createRadialGradient(-8, footY - 94, 4, 0, footY - 62, 64);
    fill.addColorStop(0, mixColor("#fff8e6", "#ffd478", warm));
    fill.addColorStop(0.58, mixColor("#ffe9ba", "#ffc75d", warm));
    fill.addColorStop(1, mixColor("#fff0ce", "#ffcc66", warm));
    ctx.fillStyle = fill;
    ctx.shadowColor = mixColor("rgba(255,235,196,0.95)", "rgba(255,203,80,0.95)", warm);
    ctx.shadowBlur = 22 + pose.glow * 24;

    ctx.beginPath();
    ctx.arc(0, footY - FIGURE.headY, headR, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,249,229,0.82)";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-12, bodyTop + 5);
    ctx.bezierCurveTo(-19, bodyTop + 28, -15, footY - 22, -7, footY - 12);
    ctx.lineTo(7, footY - 12);
    ctx.bezierCurveTo(15, footY - 22, 19, bodyTop + 28, 12, bodyTop + 5);
    ctx.bezierCurveTo(6, bodyTop - 2, -6, bodyTop - 2, -12, bodyTop + 5);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,247,226,0.72)";
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.strokeStyle = "rgba(255,241,211,0.9)";
    ctx.lineWidth = 4.4;
    ctx.lineCap = "round";
    const reach = pose.charge > 0.05 || pose.wrest > 0.05 || isCoreExposed();
    ctx.beginPath();
    ctx.moveTo(13 * pose.face, footY - 56);
    ctx.quadraticCurveTo(30 * pose.face, footY - 66 - pose.wrest * 9, (reach ? 43 + pose.wrest * 10 : 24) * pose.face, footY - FIGURE.handY - pose.wrest * 4);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-12 * pose.face, footY - 54);
    ctx.quadraticCurveTo(-24 * pose.face, footY - 42, (-16 - pose.wrest * 8) * pose.face, footY - 29);
    ctx.stroke();

    ctx.lineWidth = 3.9;
    ctx.beginPath();
    ctx.moveTo(-7, footY - 12);
    ctx.lineTo(-12, footY + 1);
    ctx.moveTo(7, footY - 12);
    ctx.lineTo(12, footY + 1);
    ctx.stroke();

    ctx.shadowBlur = 4;
    ctx.fillStyle = "rgba(255,255,244,0.22)";
    ctx.beginPath();
    ctx.ellipse(-4, footY - FIGURE.headY - 2, 1.4, 2.7, 0, 0, TAU);
    ctx.ellipse(4, footY - FIGURE.headY - 2, 1.4, 2.7, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    if (pose.charge > 0.05) {
      const hand = getPlayerHand();
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      drawRadial(hand.x, hand.y, 0, 28 + pose.charge * 46, `rgba(255,231,184,${0.18 + pose.charge * 0.24})`, "rgba(255,188,98,0)");
      ctx.restore();
    }
  }

  function drawFigureShadow(x, footY, scale, glow) {
    ctx.save();
    ctx.globalAlpha = 0.42;
    ctx.fillStyle = "#010101";
    ctx.translate(x + 42, footY + 12);
    ctx.rotate(-0.05);
    ctx.scale(2.3 * scale + glow * 0.4, 0.38);
    ctx.beginPath();
    ctx.ellipse(0, 0, 38, 22, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawEmbraceThread(progress) {
    const p = game.player;
    const g = game.greed;
    const hand = getPlayerHand();
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = `rgba(255,226,170,${0.22 + progress * 0.58})`;
    ctx.lineWidth = 2 + progress * 4;
    ctx.shadowColor = "rgba(255,213,142,0.92)";
    ctx.shadowBlur = 24;
    ctx.beginPath();
    ctx.moveTo(hand.x, hand.y);
    ctx.bezierCurveTo(lerp(hand.x, g.x, 0.36), hand.y - 34, lerp(hand.x, g.x, 0.7), g.y + 28, g.x, g.y);
    ctx.stroke();
    drawRadial(g.x, g.y, 0, 92 + progress * 80, `rgba(255,220,154,${0.18 + progress * 0.36})`, "rgba(255,188,98,0)");
    ctx.restore();
  }

  function drawParticles() {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const p of game.particles) {
      const a = clamp01(1 - p.age / p.life) * p.alpha;
      ctx.fillStyle = withAlpha(p.color, a);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.35 + a * 0.8), 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawShockwaves() {
    ctx.save();
    for (const wave of game.shockwaves) {
      const t = wave.age / wave.life;
      ctx.globalAlpha = (1 - t) * 0.55;
      ctx.strokeStyle = wave.color;
      ctx.lineWidth = 2 + wave.power * 4 * (1 - t);
      ctx.beginPath();
      ctx.arc(wave.x, wave.y, 26 + t * 160 * wave.power, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawForegroundGrass() {
    ctx.save();
    ctx.strokeStyle = "rgba(0,0,0,0.78)";
    ctx.lineCap = "round";
    for (const grass of grasses) {
      ctx.lineWidth = grass.w;
      ctx.beginPath();
      ctx.moveTo(grass.x, WORLD.ground + grass.y);
      ctx.quadraticCurveTo(grass.x + grass.bend, WORLD.ground - grass.h * 0.5, grass.x + grass.bend * 1.6, WORLD.ground - grass.h);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawHud() {
    ctx.save();
    const pad = 36;
    drawMiniFigureIcon(pad + 23, 35, game.player.glow, game.player.gold);
    ctx.font = "16px 'Segoe UI', sans-serif";
    ctx.fillStyle = "rgba(246,236,215,0.78)";
    ctx.fillText("光量（你）", pad + 58, 18);
    drawBar(pad + 58, 25, 210, 11, game.player.glow, "#fff1d4", "rgba(255,238,202,0.16)");
    ctx.textAlign = "right";
    ctx.fillText("贪婪 · 胀", WORLD.w - pad - 38, 18);
    ctx.textAlign = "left";
    drawBar(WORLD.w - pad - 258, 25, 220, 11, game.greed.bloat, "#d5ad72", "rgba(234,203,158,0.12)");
    drawGreedIcon(WORLD.w - pad - 20, 31, game.greed.bloat);

    if (isCoreExposed() && game.mode === "play") {
      drawRing(WORLD.w - 115, 86, 34, game.greed.coreHold / CONFIG.greed.embraceHold);
    }
    ctx.restore();
  }

  function drawMiniFigureIcon(x, y, glow, gold) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    drawRadial(x, y, 0, 23 + glow * 14, "rgba(255,238,202,0.36)", "rgba(255,204,128,0)");
    ctx.fillStyle = mixColor("#fff3d7", "#ffd278", gold);
    ctx.beginPath();
    ctx.arc(x, y, 10, 0, TAU);
    ctx.fill();
    ctx.fillRect(x - 5, y + 9, 10, 14);
    ctx.restore();
  }

  function drawGreedIcon(x, y, bloat) {
    ctx.save();
    ctx.fillStyle = "#030303";
    ctx.beginPath();
    ctx.arc(x, y, 12 + bloat * 8, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "rgba(255,235,197,0.9)";
    ctx.beginPath();
    ctx.arc(x - 5, y - 1, 2.5, 0, TAU);
    ctx.arc(x + 5, y - 1, 2.5, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawBar(x, y, w, h, value, fillColor, bgColor) {
    ctx.save();
    ctx.strokeStyle = "rgba(246,229,196,0.45)";
    ctx.fillStyle = bgColor;
    roundRect(x, y, w, h, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = fillColor;
    ctx.shadowColor = fillColor;
    ctx.shadowBlur = 10;
    roundRect(x + 2, y + 2, Math.max(2, (w - 4) * clamp01(value)), h - 4, 5);
    ctx.fill();
    ctx.restore();
  }

  function drawRing(x, y, r, value) {
    ctx.save();
    ctx.strokeStyle = "rgba(255,240,207,0.2)";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,225,166,0.9)";
    ctx.beginPath();
    ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + TAU * clamp01(value));
    ctx.stroke();
    ctx.restore();
  }

  function drawPost() {
    ctx.save();
    const vignette = ctx.createRadialGradient(WORLD.w / 2, WORLD.h * 0.46, WORLD.w * 0.18, WORLD.w / 2, WORLD.h * 0.5, WORLD.w * 0.68);
    vignette.addColorStop(0, "rgba(0,0,0,0)");
    vignette.addColorStop(0.65, "rgba(0,0,0,0.18)");
    vignette.addColorStop(1, "rgba(0,0,0,0.76)");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, WORLD.w, WORLD.h);

    ctx.globalAlpha = 0.13;
    for (const dot of grain) {
      ctx.fillStyle = dot.light ? "#fff1d2" : "#000000";
      ctx.fillRect(dot.x, dot.y, dot.s, dot.s);
    }
    ctx.globalAlpha = 1;

    if (game.mode === "intro" && game.chapterCard) {
      drawChapterNarrative();
    }

    if (game.mode === "fail") {
      const a = clamp01(game.modeTime / 1.3);
      ctx.fillStyle = `rgba(0,0,0,${0.25 + a * 0.72})`;
      ctx.fillRect(0, 0, WORLD.w, WORLD.h);
      drawFailSwallow(a);
      drawFailNarrative();
    }

    if (game.mode === "win") {
      const a = clamp01(game.modeTime / 2);
      ctx.fillStyle = `rgba(255,205,104,${0.08 * a})`;
      ctx.fillRect(0, 0, WORLD.w, WORLD.h);
      drawWinBloom(a);
      drawWinNarrative();
    }
    ctx.restore();
  }

  function drawChapterNarrative() {
    const a = narrativeWindow(game.modeTime, 0.18, 2.72, 3.34);
    if (a <= 0.01) return;
    ctx.save();
    ctx.fillStyle = `rgba(2,2,2,${0.68 * a})`;
    ctx.fillRect(0, 0, WORLD.w, WORLD.h);
    drawNarrativeText("贪婪", WORLD.w / 2, 150, 44, a, "rgba(248,231,201,0.94)");
    ctx.globalAlpha = a;
    ctx.strokeStyle = "rgba(248,231,201,0.22)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(WORLD.w / 2 - 52, 188);
    ctx.lineTo(WORLD.w / 2 + 52, 188);
    ctx.stroke();
    drawNarrativeText("你拼命想要的，从未填满你。", WORLD.w / 2, 224, 24, a * 0.82, "rgba(248,231,201,0.78)");
    ctx.restore();
  }

  function drawFailNarrative() {
    const a = narrativeWindow(game.modeTime, 0.58, 2.16, 2.72);
    drawNarrativeText("被压垮，也会再亮起来。", WORLD.w / 2, WORLD.h * 0.58, 23, a, "rgba(248,231,201,0.82)");
  }

  function drawWinNarrative() {
    const a = narrativeWindow(game.modeTime, 0.76, 3.8, 4.8);
    drawNarrativeText("它，回来了。", WORLD.w / 2, WORLD.h * 0.74, 25, a, "rgba(255,226,150,0.76)");
  }

  function drawNarrativeText(text, x, y, size, alpha, color) {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(0,0,0,0.88)";
    ctx.shadowBlur = 22;
    ctx.fillStyle = color;
    ctx.font = `${size}px 'STKaiti', 'KaiTi', 'Kaiti SC', 'FangSong', 'Microsoft YaHei', serif`;
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  function narrativeWindow(time, start, holdEnd, end) {
    return easeInOutCubic(clamp01((time - start) / 0.56)) * (1 - easeInOutCubic(clamp01((time - holdEnd) / Math.max(0.01, end - holdEnd))));
  }

  function drawFailSwallow(amount) {
    const a = clamp01(amount);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    drawRadial(WORLD.w / 2, WORLD.h * 0.48, 30, 520, `rgba(0,0,0,${0.45 + a * 0.35})`, "rgba(0,0,0,0)");
    ctx.fillStyle = `rgba(255,232,196,${0.18 + a * 0.48})`;
    ctx.shadowColor = "rgba(255,220,175,0.9)";
    ctx.shadowBlur = 30;
    ctx.beginPath();
    ctx.ellipse(WORLD.w / 2 - 86, WORLD.h * 0.44, 16 + a * 8, 30 + a * 22, -0.16, 0, TAU);
    ctx.ellipse(WORLD.w / 2 + 86, WORLD.h * 0.44, 16 + a * 8, 30 + a * 22, 0.16, 0, TAU);
    ctx.fill();
    drawRadial(WORLD.w / 2, WORLD.h * 0.56, 0, 72 + a * 80, `rgba(255,210,128,${0.18 * a})`, "rgba(255,210,128,0)");
    ctx.restore();
  }

  function drawWinBloom(amount) {
    const a = clamp01(amount);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    drawRadial(game.player.x, WORLD.ground - 110, 28, 470 + a * 130, `rgba(255,214,117,${0.08 + a * 0.13})`, "rgba(255,188,76,0)");
    ctx.strokeStyle = `rgba(255,224,154,${0.18 * a})`;
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 14; i += 1) {
      const angle = (i / 14) * TAU + game.time * 0.08;
      const r0 = 70 + a * 38;
      const r1 = 170 + a * 260;
      ctx.beginPath();
      ctx.moveTo(game.player.x + Math.cos(angle) * r0, WORLD.ground - 110 + Math.sin(angle) * r0);
      ctx.lineTo(game.player.x + Math.cos(angle) * r1, WORLD.ground - 110 + Math.sin(angle) * r1);
      ctx.stroke();
    }
    ctx.fillStyle = `rgba(255,225,137,${0.56 * a})`;
    ctx.shadowColor = "rgba(255,207,91,0.95)";
    ctx.shadowBlur = 22;
    ctx.beginPath();
    ctx.arc(WORLD.w - 162, 112, 24, 0, TAU);
    ctx.fill();
    ctx.fillStyle = `rgba(255,246,206,${0.72 * a})`;
    ctx.beginPath();
    for (let i = 0; i < 5; i += 1) {
      const angle = -Math.PI / 2 + (i * TAU) / 5;
      const r = i % 2 === 0 ? 9 : 4;
      const x = WORLD.w - 162 + Math.cos(angle) * r;
      const y = 112 + Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function onPointerDown(event) {
    event.preventDefault();
    audio.resume();
    const p = rememberAim(event);
    if (pointer.id !== null) return;
    pointer.active = true;
    pointer.id = event.pointerId;
    pointer.downAt = game.time;
    pointer.x = p.x;
    pointer.y = p.y;
    game.player.targetX = p.x;
    canvas.setPointerCapture?.(event.pointerId);
  }

  function onPointerMove(event) {
    const p = rememberAim(event);
    if (!pointer.active || pointer.id !== event.pointerId) return;
    event.preventDefault();
    pointer.x = p.x;
    pointer.y = p.y;
    game.player.targetX = p.x;
  }

  function onPointerUp(event) {
    if (!pointer.active || pointer.id !== event.pointerId) return;
    event.preventDefault();
    pointer.active = false;
    pointer.id = null;
    fireCharge();
  }

  function onKeyDown(event) {
    if (["ArrowLeft", "ArrowRight", "a", "d", " "].includes(event.key)) event.preventDefault();
    if (!keys.has(event.key.toLowerCase()) && event.key === " ") audio.resume();
    keys.add(event.key.toLowerCase());
    keys.add(event.key);
    if (event.key.toLowerCase() === "r") resetGame();
  }

  function onKeyUp(event) {
    const wasSpace = keys.has(" ");
    keys.delete(event.key.toLowerCase());
    keys.delete(event.key);
    if (event.key === " " && wasSpace) fireCharge();
  }

  function resize() {
    layout.dpr = Math.min(2, window.devicePixelRatio || 1);
    layout.viewW = Math.max(1, window.innerWidth);
    layout.viewH = Math.max(1, window.innerHeight);
    canvas.width = Math.round(layout.viewW * layout.dpr);
    canvas.height = Math.round(layout.viewH * layout.dpr);
    layout.scale = Math.min(layout.viewW / WORLD.w, layout.viewH / WORLD.h);
    layout.ox = (layout.viewW - WORLD.w * layout.scale) / 2;
    layout.oy = (layout.viewH - WORLD.h * layout.scale) / 2;
  }

  function toWorld(clientX, clientY) {
    return {
      x: clamp((clientX - layout.ox) / layout.scale, 0, WORLD.w),
      y: clamp((clientY - layout.oy) / layout.scale, 0, WORLD.h),
    };
  }

  function makeMote(i) {
    const side = i % 4 === 0 ? 1 : 0;
    return {
      x: side ? lerp(WORLD.w * 0.72, WORLD.w * 0.94, rng()) : lerp(WORLD.w * 0.18, WORLD.w * 0.62, rng()),
      y: lerp(70, WORLD.ground - 78, rng()),
      seed: rng() * TAU,
      life: 0,
    };
  }

  function makeRuins() {
    const back = [];
    const front = [];
    for (const side of [0, 1]) {
      const dir = side === 0 ? 1 : -1;
      let baseX = side === 0 ? 0 : WORLD.w;
      for (let i = 0; i < 16; i += 1) {
        const w = 30 + rng() * 70;
        const h = 40 + rng() * 180 * (1 - i / 19);
        const x = baseX + dir * (i * 38 + rng() * 18) - (side ? w : 0);
        const y = WORLD.ground - h - rng() * 35;
        (i < 8 ? front : back).push({ x, y, w, h });
      }
    }
    return { back, front };
  }

  function makeGrass() {
    const list = [];
    for (let i = 0; i < 70; i += 1) {
      const edgeBias = i % 3 === 0 ? rng() * 220 : WORLD.w - rng() * 250;
      list.push({
        x: i % 5 === 0 ? rng() * WORLD.w : edgeBias,
        y: rng() * 26,
        h: 12 + rng() * 38,
        bend: (rng() - 0.5) * 24,
        w: 1 + rng() * 2.5,
      });
    }
    return list;
  }

  function makeGrain() {
    return Array.from({ length: 920 }, () => ({
      x: rng() * WORLD.w,
      y: rng() * WORLD.h,
      s: rng() > 0.87 ? 2 : 1,
      light: rng() > 0.48,
    }));
  }

  function updateParticles(dt) {
    for (let i = game.particles.length - 1; i >= 0; i -= 1) {
      const p = game.particles[i];
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - dt * 0.5;
      p.vy *= 1 - dt * 0.5;
      if (p.age > p.life) game.particles.splice(i, 1);
    }
    for (let i = game.shockwaves.length - 1; i >= 0; i -= 1) {
      const wave = game.shockwaves[i];
      wave.age += dt;
      if (wave.age > wave.life) game.shockwaves.splice(i, 1);
    }
  }

  function spawnParticle(x, y, color, size, life, vx = 0, vy = 0) {
    game.particles.push({
      x,
      y,
      color,
      size,
      life,
      vx,
      vy,
      age: 0,
      alpha: 0.6 + rng() * 0.4,
    });
  }

  function spawnSpark(x, y, power = 1) {
    spawnParticle(
      x,
      y,
      "rgba(255,232,185,1)",
      2 + rng() * 7 * power,
      0.45 + rng() * 0.45,
      (rng() - 0.5) * 90 * power,
      (rng() - 0.7) * 80 * power,
    );
  }

  function burstMist(x, y, count, color) {
    for (let i = 0; i < count; i += 1) {
      const angle = rng() * TAU;
      const speed = 45 + rng() * 260;
      spawnParticle(x, y, color, 3 + rng() * 18, 0.45 + rng() * 0.95, Math.cos(angle) * speed, Math.sin(angle) * speed);
    }
  }

  function addShockwave(x, y, power, color) {
    game.shockwaves.push({ x, y, power, color, age: 0, life: 0.62 + power * 0.08 });
  }

  function greedPhase() {
    const value = Math.sin((game.time * TAU) / CONFIG.greed.breathPeriod);
    return {
      value,
      open: value > -0.1,
      closed: value < -0.48,
    };
  }

  function greedRadius() {
    const g = game.greed;
    const exposed = isCoreExposed();
    const pulse = Math.sin(game.time * 3.1) * (exposed ? 2 : 5.5);
    return (exposed ? 74 : 56 + g.bloat * 72) + pulse;
  }

  function greedReach() {
    return 150 + game.greed.bloat * 275 + (greedPhase().closed ? 56 : 0);
  }

  function isCoreExposed() {
    return game.greed.bloat <= CONFIG.greed.exposeAt;
  }

  function getPlayerHead() {
    return { x: game.player.x, y: WORLD.ground - FIGURE.headY };
  }

  function getPlayerHand() {
    const p = game.player;
    return {
      x: p.x + FIGURE.handX * p.face,
      y: WORLD.ground - FIGURE.handY + Math.sin(p.bob) * 3,
    };
  }

  function greedLeftEdge() {
    const exposed = isCoreExposed();
    return game.greed.x - greedRadius() * (exposed ? 0.62 : 0.84) - (exposed ? 12 : 18);
  }

  function drawBlobPath(x, y, radius, time, droop) {
    const points = 20;
    ctx.beginPath();
    for (let i = 0; i <= points; i += 1) {
      const a = (i / points) * TAU;
      const noise = Math.sin(a * 3 + time * 1.9) * 0.08 + Math.cos(a * 7 - time * 1.1) * 0.06;
      const r = radius * (1 + noise + (droop ? Math.max(0, Math.sin(a)) * 0.28 : 0));
      const px = x + Math.cos(a) * r * (1.08 + Math.sin(time * 0.8) * 0.025);
      const py = y + Math.sin(a) * r * (0.83 + (droop ? 0.22 : 0));
      if (i === 0) ctx.moveTo(px, py);
      else {
        const prevA = ((i - 0.5) / points) * TAU;
        const cpR = radius * (1 + noise * 0.4);
        ctx.quadraticCurveTo(x + Math.cos(prevA) * cpR * 1.15, y + Math.sin(prevA) * cpR * 0.95, px, py);
      }
    }
    ctx.closePath();
  }

  function drawRadial(x, y, r0, r1, c0, c1) {
    const grad = ctx.createRadialGradient(x, y, r0, x, y, r1);
    grad.addColorStop(0, c0);
    grad.addColorStop(1, c1);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r1, 0, TAU);
    ctx.fill();
  }

  function roundRect(x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  function createAudio() {
    let ac = null;
    let drone = null;
    let droneGain = null;

    function resume() {
      if (!ac) {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return;
        ac = new AudioContext();
        drone = ac.createOscillator();
        droneGain = ac.createGain();
        const filter = ac.createBiquadFilter();
        drone.type = "sine";
        drone.frequency.value = 46;
        filter.type = "lowpass";
        filter.frequency.value = 220;
        droneGain.gain.value = 0.0001;
        drone.connect(filter);
        filter.connect(droneGain);
        droneGain.connect(ac.destination);
        drone.start();
      }
      ac.resume?.();
    }

    function tone(freq, duration, gain, type = "sine", when = 0) {
      if (!ac) return;
      const start = ac.currentTime + when;
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), start + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(g);
      g.connect(ac.destination);
      osc.start(start);
      osc.stop(start + duration + 0.02);
    }

    return {
      resume,
      heartbeat() {
        tone(92, 0.12, 0.12, "sine");
        tone(72, 0.16, 0.08, "sine", 0.18);
      },
      zap(power = 0.5) {
        tone(340 + power * 280, 0.18, 0.07 + power * 0.08, "triangle");
        tone(96, 0.12, 0.06, "sine");
      },
      hit(damage = 0.1) {
        tone(160 + damage * 500, 0.1, 0.09, "triangle");
        tone(54, 0.22, 0.08, "sawtooth");
      },
      startle() {
        tone(70, 0.2, 0.12, "sawtooth");
        tone(230, 0.06, 0.07, "square");
      },
      fracture() {
        tone(55, 0.35, 0.12, "sawtooth");
        tone(520, 0.08, 0.06, "triangle", 0.03);
      },
      chime(scale = 1) {
        tone(440 * scale, 0.35, 0.08, "sine");
        tone(660 * scale, 0.42, 0.06, "sine", 0.08);
      },
      fail() {
        tone(40, 0.7, 0.18, "sawtooth");
      },
      win() {
        tone(392, 0.5, 0.1, "sine");
        tone(587, 0.7, 0.08, "sine", 0.12);
        tone(784, 0.9, 0.06, "sine", 0.22);
      },
      setDrone(amount) {
        if (!droneGain || !ac) return;
        const target = 0.008 + amount * 0.035;
        droneGain.gain.setTargetAtTime(target, ac.currentTime, 0.08);
      },
    };
  }

  function updateAudio() {
    const danger = game.mode === "play" ? clamp01((1 - game.player.glow) * 0.7 + game.greed.bloat * 0.3) : 0.15;
    audio.setDrone(danger);
  }

  function norm(x, y) {
    const d = Math.hypot(x, y) || 1;
    return { x: x / d, y: y / d };
  }

  function dist(ax, ay, bx, by) {
    return Math.hypot(ax - bx, ay - by);
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function clamp01(value) {
    return clamp(value, 0, 1);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function approach(current, target, step) {
    if (current < target) return Math.min(target, current + step);
    return Math.max(target, current - step);
  }

  function easeOutCubic(t) {
    t = clamp01(t);
    return 1 - Math.pow(1 - t, 3);
  }

  function easeInOutCubic(t) {
    t = clamp01(t);
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function mulberry32(seed) {
    return function random() {
      let t = (seed += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function withAlpha(color, alpha) {
    if (color.startsWith("rgba")) return color.replace(/rgba\(([^,]+),([^,]+),([^,]+),[^)]+\)/, `rgba($1,$2,$3,${alpha})`);
    return color;
  }

  function mixColor(a, b, t) {
    const ca = parseHex(a);
    const cb = parseHex(b);
    return `rgb(${Math.round(lerp(ca[0], cb[0], t))}, ${Math.round(lerp(ca[1], cb[1], t))}, ${Math.round(lerp(ca[2], cb[2], t))})`;
  }

  function parseHex(hex) {
    const normalized = hex.replace("#", "");
    return [
      Number.parseInt(normalized.slice(0, 2), 16),
      Number.parseInt(normalized.slice(2, 4), 16),
      Number.parseInt(normalized.slice(4, 6), 16),
    ];
  }

  function update(dt) {
    game.time += dt;
    game.modeTime += dt;

    if (game.fx.hitStop > 0) {
      game.fx.hitStop = Math.max(0, game.fx.hitStop - dt);
      dt *= 0.14;
    }

    updateParticles(dt);
    updateAudio();

    if (!gsap) {
      game.fx.shake = approach(game.fx.shake, 0, dt * 2.4);
      game.fx.flash = approach(game.fx.flash, 0, dt * 3.4);
      game.fx.warm = approach(game.fx.warm, 0, dt * 1.4);
    }

    if (game.mode === "intro") {
      updateIntro(dt);
      return;
    }
    if (game.mode === "play") {
      updatePlay(dt);
      return;
    }
    if (game.mode === "fail") {
      if (game.modeTime > CONFIG.failRestart) resetGame();
      return;
    }
    if (game.mode === "win") {
      game.player.gold = approach(game.player.gold, 1, dt * 0.6);
      game.greed.vanish = approach(game.greed.vanish, 1, dt * 0.8);
      if (game.modeTime >= CONFIG.endingStartDelay) beginEndingTransition();
    }
  }

  function updatePlay(dt) {
    const p = game.player;
    const g = game.greed;
    const coreExposed = isCoreExposed();

    updatePlayerMovement(dt);
    updateMotes(dt, coreExposed);

    p.strikeCooldown = Math.max(0, p.strikeCooldown - dt);
    p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    p.invuln = Math.max(0, p.invuln - dt);
    p.backlash = Math.max(0, p.backlash - dt * 4.2);
    p.strikePose = Math.max(0, p.strikePose - dt * 7.6);
    p.aggression = Math.max(0, p.aggression - dt * 3.2);
    p.glow = clamp01(p.glow);

    g.hitFlash = Math.max(0, g.hitFlash - dt * 3.1);
    g.reInflateFlash = Math.max(0, g.reInflateFlash - dt * 2.8);
    g.wrestFlash = Math.max(0, g.wrestFlash - dt * 3.6);
    g.staggerFlash = Math.max(0, g.staggerFlash - dt * 3.4);

    if (!coreExposed) {
      updateBreath(dt);
      updateSiphonAndGrab(dt);
      g.exposure = approach(g.exposure, 0, dt * 2.4);
      if (g.bloat <= CONFIG.greed.exposeAt) exposeCore();
    } else {
      g.breath = "exposed";
      game.attacks = [];
      g.exposure = approach(g.exposure, 1, dt * 4.8);
      updateEmbrace(dt);
    }

    if (p.glow <= CONFIG.player.glowDrainFail) enterFail();
  }

  function updateBreath(dt) {
    const g = game.greed;
    g.breathTimer -= dt;

    if (g.breath === "na") {
      g.attackClock -= dt;
      const progress = clamp01(1 - (g.bloat - CONFIG.greed.exposeAt) / (CONFIG.greed.startBloat - CONFIG.greed.exposeAt));
      const maxSweeps = 1 + Math.floor(progress * 2.6);
      if (g.attackClock <= 0 && game.attacks.filter((a) => !a.severed).length < maxSweeps) {
        spawnAttackTendril(progress);
        g.attackClock = lerp(1.22, 0.78, progress) + rng() * 0.22;
      }
      if (g.stagger >= 1) {
        forceTu();
        return;
      }
      if (g.breathTimer <= 0) startBreath("tu");
    } else if (g.breath === "tu" && g.breathTimer <= 0) {
      startBreath("na");
    }
  }

  function startBreath(kind) {
    const g = game.greed;
    g.breath = kind;
    g.breathTimer = kind === "tu" ? CONFIG.greed.breathTu : CONFIG.greed.breathNa;
    if (kind === "tu") {
      game.attacks = game.attacks.filter((a) => a.severed);
      burstMist(g.x, g.y, 16, "rgba(255,222,167,0.36)");
      addShockwave(g.x, g.y, 0.55, "#f2c78d");
      audio.chime(0.72);
    } else {
      g.attackClock = 0.44;
    }
  }

  function forceTu() {
    const g = game.greed;
    g.stagger = 0;
    g.staggerFlash = 1;
    startBreath("tu");
    hitStop(0.055);
    punchFx(0.7, 0.18, 0.05);
  }

  function exposeCore() {
    const g = game.greed;
    if (g.exposure < 0.08) {
      burstMist(g.x, g.y, 42, "rgba(255,222,167,0.56)");
      addShockwave(g.x, g.y, 1.45, "#ffdca7");
      hitStop(0.09);
      punchFx(0.85, 0.24, 0.14);
      audio.chime(1);
    }
    g.bloat = Math.min(g.bloat, CONFIG.greed.exposeAt * 0.82);
    g.breath = "exposed";
    game.attacks = [];
  }

  function updatePlayerMovement(dt) {
    const p = game.player;
    let desired = pointer.active ? pointer.x : p.targetX;
    let keyboard = 0;
    if (keys.has("arrowleft") || keys.has("a")) keyboard -= 1;
    if (keys.has("arrowright") || keys.has("d")) keyboard += 1;
    if (keyboard) desired = p.x + keyboard * CONFIG.player.speed * dt * 2.2;

    if (p.dashTimer > 0) {
      p.dashTimer = Math.max(0, p.dashTimer - dt);
      p.x += p.dashDir * CONFIG.player.dashSpeed * dt;
      p.targetX = p.x;
      if (rng() < dt * 42) spawnGhost();
      if (isCoreExposed() && !p.dashCoreChecked && dist(p.x, WORLD.ground - FIGURE.bodyHitY, game.greed.x, game.greed.y) < 136) {
        p.dashCoreChecked = true;
        reInflateGreed();
        p.glow = clamp01(p.glow - 0.04);
      }
    } else {
      desired = clamp(desired, 72, WORLD.w - 70);
      const leftEdge = greedLeftEdge();
      if (!isCoreExposed() && p.x <= game.greed.x && desired > leftEdge) desired = leftEdge;
      const before = p.x;
      p.x = approach(p.x, desired, CONFIG.player.speed * dt);
      if (!isCoreExposed() && before <= game.greed.x && p.x > leftEdge) p.x = leftEdge;
      p.targetX = desired;
    }

    p.x = clamp(p.x, 72, WORLD.w - 70);
    p.face = p.x < game.greed.x ? 1 : -1;
    p.bob += dt * (p.dashTimer > 0 ? 18 : Math.abs(p.x - desired) > 0.1 ? 11 : 4.5);
  }

  function tryDash(dir) {
    if (game.mode !== "play") return false;
    const p = game.player;
    if (p.dashCooldown > 0) return false;
    const d = Math.sign(dir || p.face) || p.face;
    p.dashDir = d;
    p.face = d;
    p.dashTimer = CONFIG.player.dashDuration;
    p.dashCooldown = CONFIG.player.dashCooldown;
    p.invuln = CONFIG.player.dashIFrame;
    p.dashCoreChecked = false;
    p.aggression = 0.42;
    spawnGhost();
    addShockwave(p.x, WORLD.ground - 52, 0.42, "#ffe0a6");
    punchFx(0.32, 0.06, 0);
    audio.zap(0.35);
    vibrate(16);
    return true;
  }

  function updateSiphonAndGrab(dt) {
    const p = game.player;
    const g = game.greed;
    const bodyD = dist(p.x, WORLD.ground - FIGURE.bodyHitY, g.x, g.y);
    const reach = greedReach();
    p.glow -= (0.018 + g.bloat * 0.012) * dt;
    if (bodyD < reach) {
      const closeness = 1 - bodyD / reach;
      p.glow -= CONFIG.greed.siphon * closeness * dt;
      if (rng() < dt * (3 + closeness * 8)) {
        spawnParticle(lerp(p.x, g.x, rng()), lerp(WORLD.ground - FIGURE.headY, g.y, rng()), "rgba(255,216,150,0.5)", 2 + rng() * 4, 0.42, (rng() - 0.5) * 26, (rng() - 0.5) * 18);
      }
    }

    updateAttackTendrils(dt);
  }

  function updateAttackTendrils(dt) {
    const p = game.player;
    for (let i = game.attacks.length - 1; i >= 0; i -= 1) {
      const a = game.attacks[i];
      a.age += dt;
      if (a.severed) {
        a.cutAge += dt;
        if (a.cutAge > 0.46) game.attacks.splice(i, 1);
        continue;
      }
      const state = attackState(a);
      if (state.done) {
        game.attacks.splice(i, 1);
        continue;
      }
      if (state.sweep && !a.damaged) {
        const tip = getAttackPoint(a);
        const hitY = WORLD.ground - FIGURE.bodyHitY;
        const danger = Math.min(dist(tip.x, tip.y, p.x, hitY), dist(tip.x, tip.y, p.x, WORLD.ground - FIGURE.headY));
        if (danger < CONFIG.player.hitRadius + a.width * 0.72) {
          a.damaged = true;
          if (p.invuln <= 0) {
            p.backlash = 1;
            p.glow = clamp01(p.glow - 0.12);
            p.x = clamp(p.x - 58 * Math.sign(game.greed.x - p.x || 1), 72, WORLD.w - 70);
            p.targetX = p.x;
            burstMist(p.x, hitY, 24, "rgba(0,0,0,0.82)");
            addShockwave(p.x, hitY, 0.92, "#090807");
            punchFx(0.92, 0.08, 0);
            audio.hit(0.18);
            vibrate(34);
          } else {
            spawnSpark(p.x, hitY, 0.65);
            audio.zap(0.2);
          }
        }
      }
    }
  }

  function spawnAttackTendril(progress) {
    const g = game.greed;
    const targetBias = (rng() - 0.5) * 70;
    const high = rng() > 0.45;
    const rootAngle = Math.PI + lerp(-0.82, 0.78, rng());
    game.attacks.push({
      age: 0,
      seed: rng() * TAU,
      rootAngle,
      rootScale: 0.72 + rng() * 0.22,
      telegraph: 0.5,
      sweep: lerp(0.46, 0.34, progress),
      recover: 0.38,
      targetX: clamp(game.player.x + targetBias, 82, g.x - 28),
      targetY: high ? WORLD.ground - FIGURE.headY - 10 : WORLD.ground - FIGURE.bodyHitY + 16,
      width: 15 + progress * 9 + rng() * 5,
      damaged: false,
      severed: false,
      cutAge: 0,
    });
  }

  function attackState(a) {
    if (a.age < a.telegraph) return { telegraph: true, sweep: false, done: false, t: a.age / a.telegraph };
    if (a.age < a.telegraph + a.sweep) return { telegraph: false, sweep: true, done: false, t: (a.age - a.telegraph) / a.sweep };
    if (a.age < a.telegraph + a.sweep + a.recover) return { telegraph: false, sweep: false, recover: true, done: false, t: (a.age - a.telegraph - a.sweep) / a.recover };
    return { done: true, t: 1 };
  }

  function getAttackRoot(a) {
    const r = greedRadius();
    return {
      x: game.greed.x + Math.cos(a.rootAngle) * r * a.rootScale,
      y: game.greed.y + Math.sin(a.rootAngle) * r * 0.72 * a.rootScale,
    };
  }

  function getAttackPoint(a) {
    const root = getAttackRoot(a);
    const state = attackState(a);
    const liftX = lerp(root.x, a.targetX, 0.42) - 12;
    const liftY = Math.min(root.y, a.targetY) - 142 - Math.sin(a.seed) * 38;
    if (a.severed) {
      const t = easeOutCubic(clamp01(a.cutAge / 0.46));
      return {
        x: lerp(a.cutX, root.x, t) + Math.sin(t * Math.PI) * 28,
        y: lerp(a.cutY, root.y + 40, t),
      };
    }
    if (state.telegraph) {
      const t = easeOutCubic(state.t);
      return { x: lerp(root.x, liftX, t), y: lerp(root.y, liftY, t) };
    }
    if (state.sweep) {
      const t = easeOutCubic(state.t);
      return { x: lerp(liftX, a.targetX, t), y: lerp(liftY, a.targetY, t) };
    }
    const t = easeInOutCubic(state.t);
    return { x: lerp(a.targetX, root.x, t), y: lerp(a.targetY, root.y, t) };
  }

  function updateMotes(dt, coreExposed) {
    const p = game.player;
    const g = game.greed;
    for (let i = 0; i < game.motes.length; i += 1) {
      const mote = game.motes[i];
      mote.life += dt;
      const pull = coreExposed ? 5 : 14 + g.bloat * 30;
      const toG = norm(g.x - mote.x, g.y - mote.y);
      mote.x += (toG.x * pull + Math.sin(game.time * 1.7 + mote.seed) * 12) * dt;
      mote.y += (toG.y * pull + Math.cos(game.time * 1.2 + mote.seed) * 9) * dt;

      const playerHead = getPlayerHead();
      if (dist(mote.x, mote.y, playerHead.x, playerHead.y) < 46) {
        p.glow = clamp01(p.glow + 0.028);
        spawnSpark(mote.x, mote.y, 0.7);
        game.motes[i] = makeMote(i);
        continue;
      }

      if (!coreExposed && dist(mote.x, mote.y, g.x, g.y) < greedRadius() * 0.55) {
        g.bloat = clamp01(g.bloat + CONFIG.greed.ambientFeed);
        spawnParticle(g.x, g.y, "rgba(0,0,0,0.75)", 18, 0.7, (rng() - 0.5) * 90, (rng() - 0.5) * 90);
        game.motes[i] = makeMote(i);
      }
    }
  }

  function updateEmbrace(dt) {
    const p = game.player;
    const g = game.greed;
    const coreDistance = dist(p.x, WORLD.ground - FIGURE.bodyHitY, g.x, g.y);
    const calm = p.aggression <= 0.04 && p.dashTimer <= 0;
    if (calm && coreDistance < 128) {
      g.coreHold = clamp(g.coreHold + dt, 0, CONFIG.greed.embraceHold);
      p.glow = clamp01(p.glow + dt * 0.08);
      p.x = lerp(p.x, g.x - 54, dt * 1.75);
      p.targetX = p.x;
      if (rng() < dt * 28) spawnSpark(lerp(p.x, g.x, rng()), lerp(WORLD.ground - FIGURE.headY, g.y, rng()), 1.1);
      if (g.coreHold >= CONFIG.greed.embraceHold) enterWin();
    } else {
      g.coreHold = Math.max(0, g.coreHold - dt * 0.45);
    }
  }

  function playerStrike() {
    if (game.mode === "fail") {
      resetGame();
      return;
    }
    if (game.mode !== "play") return;
    const p = game.player;
    if (p.strikeCooldown > 0) return;

    p.strikeCooldown = CONFIG.player.strikeCooldown;
    p.strikePose = 1;
    p.aggression = 0.44;
    audio.zap(0.52);

    const target = getStrikeTarget();
    p.face = target.x >= p.x ? 1 : -1;
    const hand = getPlayerHand();
    const aim = norm(target.x - hand.x, target.y - hand.y);
    const blade = {
      x1: hand.x,
      y1: hand.y,
      x2: hand.x + aim.x * CONFIG.player.strikeRange,
      y2: hand.y + aim.y * CONFIG.player.strikeRange,
    };
    spawnSlash(blade, aim);

    if (isCoreExposed()) {
      if (pointSegmentDistance(game.greed.x, game.greed.y, blade.x1, blade.y1, blade.x2, blade.y2) < 92) {
        reInflateGreed();
        p.glow = clamp01(p.glow - 0.04);
        hitStop(0.055);
      }
      return;
    }

    let severed = false;
    for (const a of game.attacks) {
      if (a.severed) continue;
      const state = attackState(a);
      if (!state.telegraph && !state.sweep) continue;
      const tip = getAttackPoint(a);
      const root = getAttackRoot(a);
      const d = Math.min(
        pointSegmentDistance(tip.x, tip.y, blade.x1, blade.y1, blade.x2, blade.y2),
        segmentDistance(blade.x1, blade.y1, blade.x2, blade.y2, root.x, root.y, tip.x, tip.y),
      );
      if (d < 54 + a.width * 0.7) {
        severTendril(a, tip.x, tip.y);
        severed = true;
      }
    }

    if (severed) {
      hitStop(0.048);
      return;
    }

    const bodyHit = pointSegmentDistance(game.greed.x, game.greed.y, blade.x1, blade.y1, blade.x2, blade.y2) < greedRadius() * 0.82;
    const closeEnough = dist(hand.x, hand.y, game.greed.x, game.greed.y) < CONFIG.player.strikeRange + greedRadius() * 0.35;
    if (bodyHit && closeEnough) {
      wrestLight(greedPhase().open ? "tu" : "na");
    }
  }

  function getStrikeAim() {
    const hand = getPlayerHand();
    const target = getStrikeTarget();
    return norm(target.x - hand.x, target.y - hand.y);
  }

  function getStrikeTarget() {
    if (pointer.hasAim && game.time - pointer.aimUpdatedAt < 18) {
      return { x: pointer.aimX, y: pointer.aimY, manual: true };
    }
    const hand = getPlayerHand();
    let best = null;
    let bestScore = Infinity;
    for (const a of game.attacks) {
      if (a.severed) continue;
      const state = attackState(a);
      if (!state.telegraph && !state.sweep) continue;
      const tip = getAttackPoint(a);
      const score = dist(hand.x, hand.y, tip.x, tip.y) + dist(game.player.x, WORLD.ground - FIGURE.bodyHitY, tip.x, tip.y) * 0.35;
      if (score < bestScore) {
        bestScore = score;
        best = tip;
      }
    }
    return best && bestScore < 340 ? best : { x: game.greed.x, y: game.greed.y, manual: false };
  }

  function severTendril(a, x, y) {
    a.severed = true;
    a.cutAge = 0;
    a.cutX = x;
    a.cutY = y;
    const g = game.greed;
    g.stagger = clamp01(g.stagger + 0.25);
    g.bloat = clamp01(g.bloat - 0.035);
    g.staggerFlash = Math.max(g.staggerFlash, 0.7);
    game.player.glow = clamp01(game.player.glow + 0.028);
    burstMist(x, y, 18, "rgba(255,232,185,0.52)");
    addShockwave(x, y, 0.56, "#ffe1ad");
    spawnFlow(x, y, game.player.x, WORLD.ground - FIGURE.headY, 0.62);
    punchFx(0.46, 0.1, 0.02);
    audio.fracture();
    vibrate(24);
    if (g.stagger >= 1) forceTu();
  }

  function wrestLight(kind) {
    const p = game.player;
    const g = game.greed;
    const tu = kind === "tu";
    const drain = tu ? 0.2 : 0.08;
    const gain = tu ? 0.15 : 0.06;
    g.bloat = clamp01(g.bloat - drain);
    g.hitFlash = Math.max(g.hitFlash, tu ? 0.82 : 0.52);
    g.wrestFlash = 1;
    if (!tu) g.stagger = clamp01(g.stagger + 0.16);
    p.glow = clamp01(p.glow + gain);
    spawnFlow(g.x, g.y, p.x, WORLD.ground - FIGURE.headY, tu ? 1.2 : 0.78);
    burstMist(g.x, g.y, tu ? 28 : 14, "rgba(255,225,172,0.42)");
    addShockwave(g.x, g.y, tu ? 0.92 : 0.48, "#ffdca7");
    hitStop(tu ? 0.065 : 0.038);
    punchFx(tu ? 0.72 : 0.4, tu ? 0.17 : 0.08, tu ? 0.06 : 0.02);
    audio.chime(tu ? 1.04 : 0.82);
    vibrate(tu ? 32 : 18);
    if (g.stagger >= 1 && !tu) forceTu();
  }

  function fireCharge() {
    playerStrike();
  }

  function reInflateGreed() {
    const g = game.greed;
    g.bloat = clamp01(Math.max(g.bloat, CONFIG.greed.exposeAt) + CONFIG.greed.reInflate);
    g.exposure = 0;
    g.coreHold = 0;
    g.stagger = 0;
    g.reInflateFlash = 1;
    startBreath("na");
    burstMist(g.x, g.y, 42, "rgba(0,0,0,0.9)");
    addShockwave(g.x, g.y, 1.45, "#0a0908");
    punchFx(1, 0.08, 0);
    audio.fracture();
    vibrate(38);
  }

  function enterFail() {
    if (game.mode === "fail") return;
    game.mode = "fail";
    game.modeTime = 0;
    game.failedOnce = true;
    burstMist(game.player.x, WORLD.ground - FIGURE.bodyHitY, 52, "rgba(0,0,0,0.94)");
    addShockwave(game.player.x, WORLD.ground - FIGURE.bodyHitY, 2.4, "#050505");
    punchFx(1, 0, 0);
    audio.fail();
  }

  function enterWin() {
    if (game.mode === "win") return;
    game.mode = "win";
    game.modeTime = 0;
    game.wonOnce = true;
    game.player.gold = 0.36;
    burstMist(game.greed.x, game.greed.y, 70, "rgba(255,219,139,0.74)");
    addShockwave(game.greed.x, game.greed.y, 2.2, "#ffd98b");
    punchFx(0.55, 0.18, 0.5);
    audio.win();
    vibrate([24, 36, 60]);
  }

  function beginEndingTransition() {
    if (!endingFrame || game.endingQueued || game.endingStarted) return;
    game.endingQueued = true;
    document.body.classList.add("ending-preparing");
    window.clearTimeout(endingTransitionTimer);
    endingTransitionTimer = window.setTimeout(() => {
      endingFrame.src = `${ENDING_SRC}&run=${Date.now()}`;
      game.endingStarted = true;
      document.body.classList.remove("ending-preparing");
      document.body.classList.add("ending-running");
    }, 760);
  }

  function resetEndingLayer() {
    window.clearTimeout(endingTransitionTimer);
    document.body.classList.remove("ending-preparing", "ending-running", "ending-settled");
    if (endingFrame) endingFrame.removeAttribute("src");
  }

  function onWindowMessage(event) {
    if (!event.data || event.data.type !== "shadow-ending-complete") return;
    game.endingComplete = true;
    document.body.classList.add("ending-settled");
  }

  function render() {
    document.body.dataset.gameMode = game.mode;
    document.body.dataset.world = `${WORLD.w}x${WORLD.h}`;
    ctx.setTransform(layout.dpr, 0, 0, layout.dpr, 0, 0);
    ctx.clearRect(0, 0, layout.viewW, layout.viewH);
    ctx.fillStyle = "#020202";
    ctx.fillRect(0, 0, layout.viewW, layout.viewH);

    const shake = game.fx.shake || 0;
    const sx = Math.sin(game.time * 91) * shake * 9;
    const sy = Math.cos(game.time * 73) * shake * 6;
    ctx.save();
    ctx.translate(layout.ox + sx, layout.oy + sy);
    ctx.scale(layout.scale, layout.scale);
    drawWorld();
    ctx.restore();
  }

  function drawWorld() {
    drawSky();
    drawFarRuins();
    drawGround();
    drawMotes();
    drawBreathSignals();
    drawShadows();
    drawTendrils(true);
    drawGreed();
    drawTendrils(false);
    drawLightFlows();
    drawAimGuide();
    drawSlashes();
    drawPlayer();
    drawParticles();
    drawShockwaves();
    drawForegroundGrass();
    drawHud();
    drawPost();
    drawFxOverlay();
  }

  function drawBreathSignals() {
    if (game.mode !== "play" || isCoreExposed()) return;
    const g = game.greed;
    const tu = g.breath === "tu";
    const na = g.breath === "na";
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    if (tu) {
      const pulse = 0.5 + Math.sin(game.time * 7) * 0.5;
      for (let i = 0; i < 5; i += 1) {
        const t = (game.time * 0.58 + i / 5) % 1;
        const r = 70 + t * 185;
        ctx.strokeStyle = `rgba(255,229,181,${(1 - t) * (0.2 + pulse * 0.16)})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(g.x, g.y, r, Math.PI * 0.64, Math.PI * 1.42);
        ctx.stroke();
      }
      drawRadial(g.x, g.y, 0, 125, "rgba(255,222,166,0.18)", "rgba(255,190,96,0)");
    }
    if (na) {
      const p = clamp01(g.breathTimer / CONFIG.greed.breathNa);
      for (let i = 0; i < 6; i += 1) {
        const t = (game.time * 0.7 + i / 6) % 1;
        const x0 = lerp(90, g.x - 105, t);
        const y0 = lerp(WORLD.ground - 295, g.y + 42, t) + Math.sin(i * 1.4 + game.time * 3) * 18;
        ctx.strokeStyle = `rgba(255,218,164,${0.04 + (1 - p) * 0.08 + t * 0.11})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(x0 - 20, y0);
        ctx.lineTo(x0 + 22, y0 + Math.sin(game.time * 5 + i) * 6);
        ctx.stroke();
      }
    }
    if (game.modeTime < 8) drawGuidanceArrows(tu ? 0.9 : 0.28);
    ctx.restore();
  }

  function drawTendrils(behind) {
    const g = game.greed;
    if (g.spawn <= 0.02 || game.mode === "win") return;
    const coreExposed = isCoreExposed();
    const radius = greedRadius();

    ctx.save();
    ctx.globalAlpha = g.spawn * (coreExposed ? 0.46 : 0.82) * (1 - g.vanish);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.shadowColor = "rgba(0,0,0,0.92)";
    ctx.shadowBlur = 20;
    for (let i = 0; i < tendrilSeeds.length; i += 1) {
      if ((i % 2 === 0) !== behind) continue;
      const seed = tendrilSeeds[i];
      const restless = Math.sin(game.time * (1.3 + seed.curl) + seed.phase);
      const len = (coreExposed ? 38 : 48 + g.bloat * 76) * seed.length * (0.7 + Math.abs(restless) * 0.28);
      const angle = seed.angle + restless * 0.18 + (g.breath === "na" ? -0.12 : 0.1) * seed.side;
      const sx = g.x + Math.cos(angle) * radius * seed.root;
      const sy = g.y + Math.sin(angle) * radius * (0.22 + seed.root * 0.28);
      let ex = sx + Math.cos(angle) * len;
      let ey = sy + Math.sin(angle) * len * 0.72;
      if (coreExposed) ey = Math.max(ey, WORLD.ground - 40 + Math.sin(seed.phase) * 7);

      ctx.strokeStyle = "rgba(0,0,0,0.96)";
      ctx.lineWidth = seed.thickness * (coreExposed ? 0.32 : 0.68 + g.bloat * 0.42);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.bezierCurveTo(
        sx + Math.cos(angle + seed.side * 0.82) * len * 0.3,
        sy + Math.sin(angle + 0.6) * len * 0.25,
        ex - Math.cos(angle - seed.side * 0.74) * len * 0.22,
        ey - Math.sin(angle - 0.52) * len * 0.2,
        ex,
        ey,
      );
      ctx.stroke();
    }

    if (!behind) drawAttackTendrils();
    ctx.restore();
  }

  function drawAttackTendrils() {
    for (const a of game.attacks) {
      const root = getAttackRoot(a);
      const tip = getAttackPoint(a);
      const state = attackState(a);
      const tele = state.telegraph ? easeOutCubic(state.t) : 0;
      const sweepA = state.sweep ? 1 : state.recover ? 0.62 : 0.8;
      const cut = a.severed ? clamp01(a.cutAge / 0.46) : 0;

      ctx.save();
      ctx.globalAlpha = (1 - cut) * sweepA;
      ctx.strokeStyle = "rgba(0,0,0,0.98)";
      ctx.lineWidth = a.width;
      ctx.shadowColor = "rgba(0,0,0,0.95)";
      ctx.shadowBlur = 22;
      ctx.beginPath();
      ctx.moveTo(root.x, root.y);
      ctx.bezierCurveTo(
        lerp(root.x, tip.x, 0.3),
        Math.min(root.y, tip.y) - 120 + Math.sin(a.seed) * 18,
        lerp(root.x, tip.x, 0.7),
        tip.y - 22,
        tip.x,
        tip.y,
      );
      ctx.stroke();

      if (state.telegraph) {
        ctx.globalCompositeOperation = "lighter";
        ctx.strokeStyle = `rgba(255,219,163,${0.25 + tele * 0.45})`;
        ctx.lineWidth = 2.4 + tele * 2.2;
        ctx.shadowColor = "rgba(255,211,144,0.92)";
        ctx.shadowBlur = 18;
        ctx.beginPath();
        ctx.moveTo(root.x, root.y);
        ctx.bezierCurveTo(
          lerp(root.x, tip.x, 0.3),
          Math.min(root.y, tip.y) - 120,
          lerp(root.x, tip.x, 0.72),
          tip.y - 22,
          tip.x,
          tip.y,
        );
        ctx.stroke();
      }

      if (state.sweep) {
        ctx.globalCompositeOperation = "lighter";
        drawRadial(tip.x, tip.y, 0, 46, "rgba(255,214,150,0.28)", "rgba(255,183,80,0)");
      }
      ctx.restore();
    }
  }

  function drawLightFlows() {
    if (!game.flows.length) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const f of game.flows) {
      const t = clamp01(f.age / f.life);
      const a = (1 - t) * f.power;
      ctx.strokeStyle = `rgba(255,230,184,${0.22 * a})`;
      ctx.lineWidth = 2 + f.power * 4 * (1 - t);
      ctx.shadowColor = "rgba(255,217,154,0.95)";
      ctx.shadowBlur = 24;
      ctx.beginPath();
      ctx.moveTo(f.x, f.y);
      ctx.bezierCurveTo(
        lerp(f.x, f.tx, 0.33),
        f.y - 48 + Math.sin(f.seed) * 18,
        lerp(f.x, f.tx, 0.66),
        f.ty + 38 + Math.cos(f.seed) * 12,
        lerp(f.x, f.tx, easeOutCubic(t)),
        lerp(f.y, f.ty, easeOutCubic(t)),
      );
      ctx.stroke();
      const px = lerp(f.x, f.tx, easeOutCubic(t));
      const py = lerp(f.y, f.ty, easeOutCubic(t));
      drawRadial(px, py, 0, 22 + f.power * 12, `rgba(255,244,214,${0.34 * a})`, "rgba(255,198,92,0)");
    }
    ctx.restore();
  }

  function drawAimGuide() {
    if (game.mode !== "play" || !pointer.hasAim || game.time - pointer.aimUpdatedAt > 18) return;
    const target = getStrikeTarget();
    const face = target.x >= game.player.x ? 1 : -1;
    const hand = {
      x: game.player.x + FIGURE.handX * face,
      y: WORLD.ground - FIGURE.handY + Math.sin(game.player.bob) * 3,
    };
    const aim = norm(target.x - hand.x, target.y - hand.y);
    const endX = hand.x + aim.x * CONFIG.player.strikeRange;
    const endY = hand.y + aim.y * CONFIG.player.strikeRange;
    const pulse = 0.55 + Math.sin(game.time * 8.2) * 0.45;

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    ctx.strokeStyle = `rgba(255,236,201,${0.11 + pulse * 0.05})`;
    ctx.lineWidth = 1.15;
    ctx.setLineDash([8, 13]);
    ctx.lineDashOffset = -game.time * 22;
    ctx.beginPath();
    ctx.moveTo(hand.x, hand.y);
    ctx.lineTo(endX, endY);
    ctx.stroke();
    ctx.setLineDash([]);
    drawRadial(target.x, target.y, 0, 24 + pulse * 10, `rgba(255,232,185,${0.10 + pulse * 0.06})`, "rgba(255,200,102,0)");
    ctx.strokeStyle = `rgba(255,236,202,${0.20 + pulse * 0.12})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(target.x, target.y, 10 + pulse * 2, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  function drawSlashes() {
    if (!game.slashes.length) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const s of game.slashes) {
      const t = clamp01(s.age / s.life);
      const a = (1 - t) * s.power;
      const widen = 1 + t * 0.55;
      ctx.strokeStyle = `rgba(255,244,214,${0.78 * a})`;
      ctx.lineWidth = 7 * widen;
      ctx.lineCap = "round";
      ctx.shadowColor = "rgba(255,221,158,0.98)";
      ctx.shadowBlur = 24;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.quadraticCurveTo(
        (s.x1 + s.x2) / 2 + -s.dir.y * 34 * (1 - t),
        (s.y1 + s.y2) / 2 + s.dir.x * 34 * (1 - t),
        s.x2,
        s.y2,
      );
      ctx.stroke();

      ctx.strokeStyle = `rgba(255,191,92,${0.28 * a})`;
      ctx.lineWidth = 20 * widen;
      ctx.beginPath();
      ctx.moveTo(s.x1 - s.dir.x * 12, s.y1 - s.dir.y * 12);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPlayer() {
    const p = game.player;
    for (const ghost of game.ghosts) drawGhostFigure(ghost);
    drawFigure(p.x, WORLD.ground, {
      glow: p.glow,
      charge: 0,
      shield: p.invuln > 0 ? 0.9 : 0,
      gold: p.gold,
      grabbed: p.grabbed,
      wrest: isCoreExposed() ? game.greed.coreHold / CONFIG.greed.embraceHold : 0,
      backlash: p.backlash,
      face: p.face,
      strike: p.strikePose,
      dash: p.dashTimer / CONFIG.player.dashDuration,
      bob: Math.sin(p.bob) * 3,
    });
  }

  function drawFigure(x, footY, pose) {
    const headY = footY - FIGURE.headY + pose.bob;
    const bodyTop = footY - 63 + pose.bob;
    const warm = pose.gold;
    const glowA = 0.3 + pose.glow * 0.26;
    const headR = 18 + pose.glow * 3;
    const stretchX = 1 + pose.dash * 0.22;
    const stretchY = 1 - pose.dash * 0.08;

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    drawRadial(x, headY, 6, 120 + pose.glow * 94 + pose.strike * 40, `rgba(255,240,210,${glowA})`, "rgba(255,205,123,0)");
    if (pose.shield > 0.02) {
      ctx.strokeStyle = `rgba(255,236,203,${0.2 * pose.shield})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(x, headY + 31, 52 + pose.shield * 14, -0.9, TAU - 0.2);
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.translate(x, pose.bob);
    ctx.scale(stretchX, stretchY);
    if (pose.grabbed > 0 || pose.backlash > 0) ctx.rotate(Math.sin(game.time * 34) * 0.04 * Math.max(pose.grabbed, pose.backlash));

    const fill = ctx.createRadialGradient(-8, footY - 94, 4, 0, footY - 62, 64);
    fill.addColorStop(0, mixColor("#fff8e6", "#ffd478", warm));
    fill.addColorStop(0.58, mixColor("#ffe9ba", "#ffc75d", warm));
    fill.addColorStop(1, mixColor("#fff0ce", "#ffcc66", warm));
    ctx.fillStyle = fill;
    ctx.shadowColor = mixColor("rgba(255,235,196,0.95)", "rgba(255,203,80,0.95)", warm);
    ctx.shadowBlur = 22 + pose.glow * 24;

    ctx.beginPath();
    ctx.arc(0, footY - FIGURE.headY, headR, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,249,229,0.82)";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-12, bodyTop + 5);
    ctx.bezierCurveTo(-19, bodyTop + 28, -15, footY - 22, -7, footY - 12);
    ctx.lineTo(7, footY - 12);
    ctx.bezierCurveTo(15, footY - 22, 19, bodyTop + 28, 12, bodyTop + 5);
    ctx.bezierCurveTo(6, bodyTop - 2, -6, bodyTop - 2, -12, bodyTop + 5);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,247,226,0.72)";
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.strokeStyle = "rgba(255,241,211,0.92)";
    ctx.lineWidth = 4.4;
    ctx.lineCap = "round";
    const strikeReach = 24 + pose.strike * 38 + pose.wrest * 18;
    const elbowLift = pose.strike * 26 + pose.wrest * 10;
    ctx.beginPath();
    ctx.moveTo(13 * pose.face, footY - 56);
    ctx.quadraticCurveTo(28 * pose.face, footY - 68 - elbowLift, strikeReach * pose.face, footY - FIGURE.handY - pose.strike * 16 - pose.wrest * 4);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-12 * pose.face, footY - 54);
    ctx.quadraticCurveTo(-24 * pose.face, footY - 42, (-16 - pose.wrest * 8) * pose.face, footY - 29);
    ctx.stroke();

    ctx.lineWidth = 3.9;
    ctx.beginPath();
    ctx.moveTo(-7, footY - 12);
    ctx.lineTo(-12 - pose.dash * 10 * pose.face, footY + 1);
    ctx.moveTo(7, footY - 12);
    ctx.lineTo(12 - pose.dash * 10 * pose.face, footY + 1);
    ctx.stroke();

    ctx.shadowBlur = 4;
    ctx.fillStyle = "rgba(255,255,244,0.22)";
    ctx.beginPath();
    ctx.ellipse(-4, footY - FIGURE.headY - 2, 1.4, 2.7, 0, 0, TAU);
    ctx.ellipse(4, footY - FIGURE.headY - 2, 1.4, 2.7, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawGhostFigure(ghost) {
    const t = clamp01(ghost.age / ghost.life);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = (1 - t) * 0.28;
    drawRadial(ghost.x, ghost.y - FIGURE.headY, 0, 70 * (1 - t), "rgba(255,232,186,0.34)", "rgba(255,195,92,0)");
    ctx.fillStyle = "rgba(255,232,186,0.26)";
    ctx.beginPath();
    ctx.arc(ghost.x, ghost.y - FIGURE.headY, 16, 0, TAU);
    ctx.fill();
    ctx.fillRect(ghost.x - 7, ghost.y - 66, 14, 54);
    ctx.restore();
  }

  function drawFxOverlay() {
    const flash = game.fx.flash || 0;
    const warm = game.fx.warm || 0;
    if (flash <= 0.01 && warm <= 0.01) return;
    ctx.save();
    if (flash > 0.01) {
      ctx.fillStyle = `rgba(255,241,209,${flash * 0.16})`;
      ctx.fillRect(0, 0, WORLD.w, WORLD.h);
    }
    if (warm > 0.01) {
      const grad = ctx.createRadialGradient(game.player.x, WORLD.ground - 100, 0, game.player.x, WORLD.ground - 100, 520);
      grad.addColorStop(0, `rgba(255,206,92,${warm * 0.22})`);
      grad.addColorStop(1, "rgba(255,206,92,0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, WORLD.w, WORLD.h);
    }
    ctx.restore();
  }

  function onPointerDown(event) {
    event.preventDefault();
    audio.resume();
    if (pointer.id !== null) return;
    const p = toWorld(event.clientX, event.clientY);
    pointer.active = true;
    pointer.id = event.pointerId;
    pointer.downAt = game.time;
    pointer.x = p.x;
    pointer.y = p.y;
    pointer.startX = p.x;
    pointer.startY = p.y;
    pointer.lastX = p.x;
    pointer.lastY = p.y;
    pointer.dashed = false;
    game.player.targetX = p.x;
    canvas.setPointerCapture?.(event.pointerId);
  }

  function onPointerMove(event) {
    if (!pointer.active || pointer.id !== event.pointerId) return;
    event.preventDefault();
    const p = toWorld(event.clientX, event.clientY);
    pointer.x = p.x;
    pointer.y = p.y;
    game.player.targetX = p.x;

    const dx = p.x - pointer.startX;
    const dy = p.y - pointer.startY;
    const travel = Math.hypot(dx, dy);
    const elapsed = game.time - pointer.downAt;
    if (!pointer.dashed && elapsed < 0.46 && travel > 78 && Math.abs(dx) > Math.abs(dy) * 0.72) {
      pointer.dashed = tryDash(dx);
    }
    pointer.lastX = p.x;
    pointer.lastY = p.y;
  }

  function onPointerUp(event) {
    if (!pointer.active || pointer.id !== event.pointerId) return;
    event.preventDefault();
    rememberAim(event);
    const elapsed = game.time - pointer.downAt;
    const travel = Math.hypot(pointer.x - pointer.startX, pointer.y - pointer.startY);
    pointer.active = false;
    pointer.id = null;
    if (!pointer.dashed && elapsed < 0.28 && travel < 46) playerStrike();
  }

  function onMouseAim(event) {
    rememberAimFromClient(event.clientX, event.clientY);
  }

  function rememberAim(event) {
    return rememberAimFromClient(event.clientX, event.clientY);
  }

  function rememberAimFromClient(clientX, clientY) {
    const p = toWorld(clientX, clientY);
    pointer.aimX = p.x;
    pointer.aimY = p.y;
    pointer.aimUpdatedAt = game.time;
    pointer.hasAim = true;
    return p;
  }

  function onKeyDown(event) {
    const key = event.key.toLowerCase();
    if (["arrowleft", "arrowright", "a", "d", " ", "shift"].includes(key)) event.preventDefault();
    if (!keys.has(key)) audio.resume();
    keys.add(key);
    keys.add(event.key);
    if (key === "r") resetGame();
    if (key === " " || key === "j") playerStrike();
    if (key === "shift" || key === "k") {
      let dir = game.player.face;
      if (keys.has("arrowleft") || keys.has("a")) dir = -1;
      if (keys.has("arrowright") || keys.has("d")) dir = 1;
      tryDash(dir);
    }
  }

  function onKeyUp(event) {
    keys.delete(event.key.toLowerCase());
    keys.delete(event.key);
  }

  function updateParticles(dt) {
    for (let i = game.particles.length - 1; i >= 0; i -= 1) {
      const p = game.particles[i];
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - dt * 0.5;
      p.vy *= 1 - dt * 0.5;
      if (p.age > p.life) game.particles.splice(i, 1);
    }
    for (let i = game.shockwaves.length - 1; i >= 0; i -= 1) {
      const wave = game.shockwaves[i];
      wave.age += dt;
      if (wave.age > wave.life) game.shockwaves.splice(i, 1);
    }
    for (let i = game.slashes.length - 1; i >= 0; i -= 1) {
      const slash = game.slashes[i];
      slash.age += dt;
      if (slash.age > slash.life) game.slashes.splice(i, 1);
    }
    for (let i = game.flows.length - 1; i >= 0; i -= 1) {
      const flow = game.flows[i];
      flow.age += dt;
      if (flow.age > flow.life) game.flows.splice(i, 1);
    }
    for (let i = game.ghosts.length - 1; i >= 0; i -= 1) {
      const ghost = game.ghosts[i];
      ghost.age += dt;
      if (ghost.age > ghost.life) game.ghosts.splice(i, 1);
    }
  }

  function spawnSlash(blade, dir) {
    game.slashes.push({ ...blade, dir, age: 0, life: 0.18, power: 1 });
    const mx = (blade.x1 + blade.x2) / 2;
    const my = (blade.y1 + blade.y2) / 2;
    for (let i = 0; i < 7; i += 1) {
      spawnParticle(mx + (rng() - 0.5) * 42, my + (rng() - 0.5) * 42, "rgba(255,235,197,1)", 2 + rng() * 5, 0.28 + rng() * 0.2, dir.x * (80 + rng() * 160), dir.y * (80 + rng() * 160));
    }
  }

  function spawnFlow(x, y, tx, ty, power) {
    game.flows.push({ x, y, tx, ty, power, age: 0, life: 0.58, seed: rng() * TAU });
  }

  function spawnGhost() {
    game.ghosts.push({ x: game.player.x, y: WORLD.ground, age: 0, life: 0.34 });
  }

  function hitStop(duration) {
    game.fx.hitStop = Math.max(game.fx.hitStop, duration);
  }

  function punchFx(shake, flash, warm) {
    game.fx.shake = Math.max(game.fx.shake, shake);
    game.fx.flash = Math.max(game.fx.flash, flash);
    game.fx.warm = Math.max(game.fx.warm, warm);
    if (!gsap) return;
    gsap.killTweensOf(game.fx);
    gsap.to(game.fx, { shake: 0, duration: 0.38, ease: "power3.out" });
    gsap.to(game.fx, { flash: 0, duration: 0.28, ease: "power2.out" });
    gsap.to(game.fx, { warm: 0, duration: 1.2, ease: "sine.out" });
  }

  function vibrate(pattern) {
    if (navigator.vibrate) navigator.vibrate(pattern);
  }

  function greedPhase() {
    const g = game.greed;
    const tu = g.breath === "tu";
    const exposed = isCoreExposed();
    const phaseT = tu ? 1 - clamp01(g.breathTimer / CONFIG.greed.breathTu) : 1 - clamp01(g.breathTimer / CONFIG.greed.breathNa);
    const value = exposed ? 0.65 : tu ? 0.74 + Math.sin(phaseT * Math.PI) * 0.26 : -0.62 + Math.sin(game.time * 2.8) * 0.16;
    return { value, open: tu || exposed, closed: g.breath === "na" && !exposed };
  }

  function greedRadius() {
    const g = game.greed;
    const exposed = isCoreExposed();
    const pulse = Math.sin(game.time * 3.1) * (exposed ? 2 : 5.5) + g.staggerFlash * Math.sin(game.time * 60) * 4;
    return (exposed ? 68 : 54 + g.bloat * 70) + pulse;
  }

  function greedReach() {
    return 132 + game.greed.bloat * 230 + (game.greed.breath === "na" ? 34 : 0);
  }

  function isCoreExposed() {
    return game.greed.bloat <= CONFIG.greed.exposeAt;
  }

  function greedLeftEdge() {
    const exposed = isCoreExposed();
    return game.greed.x - greedRadius() * (exposed ? 0.52 : 0.84) - (exposed ? 8 : 18);
  }

  function pointSegmentDistance(px, py, ax, ay, bx, by) {
    const vx = bx - ax;
    const vy = by - ay;
    const wx = px - ax;
    const wy = py - ay;
    const c1 = vx * wx + vy * wy;
    if (c1 <= 0) return dist(px, py, ax, ay);
    const c2 = vx * vx + vy * vy;
    if (c2 <= c1) return dist(px, py, bx, by);
    const t = c1 / c2;
    return dist(px, py, ax + vx * t, ay + vy * t);
  }

  function segmentDistance(ax, ay, bx, by, cx, cy, dx, dy) {
    if (segmentsIntersect(ax, ay, bx, by, cx, cy, dx, dy)) return 0;
    return Math.min(
      pointSegmentDistance(ax, ay, cx, cy, dx, dy),
      pointSegmentDistance(bx, by, cx, cy, dx, dy),
      pointSegmentDistance(cx, cy, ax, ay, bx, by),
      pointSegmentDistance(dx, dy, ax, ay, bx, by),
    );
  }

  function segmentsIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
    const o1 = orient(ax, ay, bx, by, cx, cy);
    const o2 = orient(ax, ay, bx, by, dx, dy);
    const o3 = orient(cx, cy, dx, dy, ax, ay);
    const o4 = orient(cx, cy, dx, dy, bx, by);
    return o1 * o2 < 0 && o3 * o4 < 0;
  }

  function orient(ax, ay, bx, by, cx, cy) {
    return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  }
})();
