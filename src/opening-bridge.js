(() => {
  "use strict";

  const params = new URLSearchParams(window.location.search);
  const skipOpening = params.get("opening") === "0" || params.has("skipOpening");
  const body = document.body;
  const frame = document.getElementById("opening-frame");
  const OPENING_DURATION = 19.2;
  let completed = false;
  let pollTimer = 0;
  let fallbackTimer = 0;

  function startGame() {
    window.__greedDebug?.startFromOpening?.();
  }

  function removeOpeningLayer() {
    frame?.remove();
    body.classList.remove("opening-running", "opening-leaving");
    body.classList.add("opening-complete");
  }

  function finishOpening() {
    if (completed) return;
    completed = true;
    window.clearInterval(pollTimer);
    window.clearTimeout(fallbackTimer);
    startGame();
    body.classList.remove("opening-running");
    body.classList.add("opening-leaving");
    window.setTimeout(removeOpeningLayer, 980);
  }

  function getOpeningTime() {
    try {
      const value = frame?.contentDocument?.body?.dataset?.rendered;
      return Number(value || 0);
    } catch (_error) {
      return 0;
    }
  }

  if (skipOpening || !frame) {
    startGame();
    removeOpeningLayer();
    return;
  }

  pollTimer = window.setInterval(() => {
    if (getOpeningTime() >= OPENING_DURATION - 0.08) finishOpening();
  }, 80);

  fallbackTimer = window.setTimeout(finishOpening, (OPENING_DURATION + 0.45) * 1000);

  window.addEventListener("message", (event) => {
    if (event.data && event.data.type === "shadow-opening-complete") finishOpening();
  });

  window.__openingBridge = {
    finish: finishOpening,
  };
})();
