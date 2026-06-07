param(
  [int]$Port = 4173
)

$ErrorActionPreference = "Stop"
$RootDir = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $RootDir

Write-Host "Running Windows post-run checks..."

if (!(Test-Path -LiteralPath "index.html")) {
  Write-Host "No game page yet. Add index.html after the production plan is confirmed."
  exit 0
}

$nodeCandidates = @()
if ($env:CHECK_NODE) {
  $nodeCandidates += $env:CHECK_NODE
}
$node = Get-Command node -ErrorAction SilentlyContinue
if ($node) {
  $nodeCandidates += $node.Source
}
$codexNode = Join-Path $env:USERPROFILE ".cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
if (Test-Path -LiteralPath $codexNode) {
  $nodeCandidates += $codexNode
}
$nodeChecked = $false
foreach ($nodePath in ($nodeCandidates | Select-Object -Unique)) {
  try {
    & $nodePath --check "src\main.js" | Out-Null
    Write-Host "Node syntax check passed: $nodePath"
    $nodeChecked = $true
    break
  } catch {
    continue
  }
}
if (!$nodeChecked) {
  Write-Warning "node --check is not executable in this environment; using Edge runtime validation instead."
}

$imageFiles = Get-ChildItem -Recurse -File |
  Where-Object { $_.Extension -match '^\.(png|jpg|jpeg|webp|gif|avif)$' }
if ($imageFiles) {
  Write-Error ("Asset check failed: raster image files are not allowed in this build.`n" + ($imageFiles.FullName -join "`n"))
}

$scanFiles = @()
$scanFiles += Get-Item -LiteralPath "index.html"
foreach ($dir in @("src", "assets")) {
  if (Test-Path -LiteralPath $dir) {
    $scanFiles += Get-ChildItem -LiteralPath $dir -Recurse -File
  }
}
$externalPattern = 'https?://|//cdn|unpkg|jsdelivr|googleapis|gstatic'
$externalHits = $scanFiles | Select-String -Pattern $externalPattern -ErrorAction SilentlyContinue
if ($externalHits) {
  Write-Error ("Network check failed: external resource reference found.`n" + ($externalHits | Out-String))
}

$python = Get-Command python -ErrorAction SilentlyContinue
if (!$python) {
  Write-Error "Python is required to start the local preview server on this Windows setup."
}

$url = "http://127.0.0.1:$Port"
$serverPid = $null
try {
  Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 2 | Out-Null
} catch {
  $server = Start-Process -FilePath $python.Source -ArgumentList @("-m", "http.server", "$Port", "--bind", "127.0.0.1") -WorkingDirectory $RootDir -WindowStyle Hidden -PassThru
  $serverPid = $server.Id
  Start-Sleep -Seconds 1
  Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 4 | Out-Null
}

$edgeCandidates = @(
  "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
  "C:\Program Files\Microsoft\Edge\Application\msedge.exe",
  "C:\Program Files\Google\Chrome\Application\chrome.exe"
)
$edge = $edgeCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (!$edge) {
  Write-Warning "No Edge/Chrome executable found; skipped browser runtime validation."
} else {
  $env:CHECK_EDGE = $edge
  $env:CHECK_URL = $url
  $runtimeCheck = @'
import json
import os
import socket
import struct
import subprocess
import tempfile
import time
import urllib.parse
import urllib.request
import base64

edge = os.environ["CHECK_EDGE"]
url = os.environ["CHECK_URL"]
port = 9400 + (os.getpid() % 200)
user_data = tempfile.mkdtemp(prefix="greed-edge-check-")
proc = subprocess.Popen([
    edge,
    "--headless=new",
    "--disable-gpu",
    f"--remote-debugging-port={port}",
    f"--user-data-dir={user_data}",
    "--window-size=1280,720",
    "about:blank",
], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

def get_json(path):
    with urllib.request.urlopen(f"http://127.0.0.1:{port}{path}", timeout=2) as res:
        return json.loads(res.read().decode("utf-8"))

class CDP:
    def __init__(self, ws_url):
        parsed = urllib.parse.urlparse(ws_url)
        self.sock = socket.create_connection((parsed.hostname, parsed.port), timeout=5)
        self.sock.settimeout(20)
        key = base64.b64encode(os.urandom(16)).decode("ascii")
        req = (
            f"GET {parsed.path} HTTP/1.1\r\n"
            f"Host: {parsed.hostname}:{parsed.port}\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\n"
            "Sec-WebSocket-Version: 13\r\n\r\n"
        )
        self.sock.sendall(req.encode("ascii"))
        if b"101" not in self.sock.recv(4096).split(b"\r\n", 1)[0]:
            raise RuntimeError("WebSocket handshake failed")
        self.next_id = 0

    def send_obj(self, obj):
        data = json.dumps(obj, separators=(",", ":")).encode("utf-8")
        mask = os.urandom(4)
        header = bytearray([0x81])
        n = len(data)
        if n < 126:
            header.append(0x80 | n)
        elif n < 65536:
            header.extend([0x80 | 126])
            header.extend(struct.pack("!H", n))
        else:
            header.extend([0x80 | 127])
            header.extend(struct.pack("!Q", n))
        self.sock.sendall(header + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(data)))

    def recv_obj(self):
        def read_exact(n):
            out = b""
            while len(out) < n:
                chunk = self.sock.recv(n - len(out))
                if not chunk:
                    raise RuntimeError("socket closed")
                out += chunk
            return out
        b1, b2 = read_exact(2)
        length = b2 & 0x7f
        if length == 126:
            length = struct.unpack("!H", read_exact(2))[0]
        elif length == 127:
            length = struct.unpack("!Q", read_exact(8))[0]
        mask = read_exact(4) if b2 & 0x80 else b""
        payload = read_exact(length)
        if mask:
            payload = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
        if (b1 & 0x0f) != 1:
            return self.recv_obj()
        return json.loads(payload.decode("utf-8"))

    def call(self, method, params=None):
        self.next_id += 1
        cid = self.next_id
        msg = {"id": cid, "method": method}
        if params is not None:
            msg["params"] = params
        self.send_obj(msg)
        while True:
            obj = self.recv_obj()
            if obj.get("id") == cid:
                if "error" in obj:
                    raise RuntimeError(f"{method}: {obj['error']}")
                return obj.get("result", {})

try:
    for _ in range(80):
        try:
            get_json("/json/version")
            break
        except Exception:
            time.sleep(0.1)
    else:
        raise RuntimeError("Edge remote debugging did not start")
    target_url = "/json/new?" + urllib.parse.quote(url, safe=":/")
    try:
        page = get_json(target_url)
    except urllib.error.HTTPError:
        req = urllib.request.Request(f"http://127.0.0.1:{port}{target_url}", method="PUT")
        with urllib.request.urlopen(req, timeout=2) as res:
            page = json.loads(res.read().decode("utf-8"))
    cdp = CDP(page["webSocketDebuggerUrl"])
    cdp.call("Page.enable")
    cdp.call("Runtime.enable")
    time.sleep(0.8)
    result = cdp.call("Runtime.evaluate", {
        "expression": "window.__greedDebug && (window.__greedDebug.forcePlay(), window.__greedDebug.snapshot())",
        "returnByValue": True,
    })
    snapshot = result.get("result", {}).get("value")
    required = ["mode", "playerGlow", "greedBloat", "coreExposed", "coreHold", "phaseOpen", "phaseClosed", "grabbed"]
    if not isinstance(snapshot, dict) or any(k not in snapshot for k in required):
        raise RuntimeError(f"debug snapshot missing required fields: {snapshot!r}")
    print("Edge runtime validation passed:", json.dumps(snapshot, ensure_ascii=False))
finally:
    try:
        proc.terminate()
        proc.wait(timeout=3)
    except Exception:
        proc.kill()
'@
  $runtimeCheck | & $python.Source -
}

Write-Host "Objective checks passed."
Write-Host "Preview opened: $url"
if ($serverPid) {
  Write-Host "Preview server is running with PID $serverPid."
}
