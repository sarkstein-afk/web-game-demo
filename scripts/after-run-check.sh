#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${PORT:-4173}"
URL="http://127.0.0.1:${PORT}"
PID_FILE="/tmp/web-game-demo-server-${PORT}.pid"
LOG_FILE="/tmp/web-game-demo-server-${PORT}.log"

cd "$ROOT_DIR"

echo "Running post-run checks..."

if [ ! -f "index.html" ]; then
  echo "No game page yet. Add index.html after the production plan is confirmed."
  exit 0
fi

if [ -f "src/main.js" ] && command -v node >/dev/null 2>&1; then
  node --check src/main.js >/dev/null
fi

if find . -type f \( -iname '*.png' -o -iname '*.jpg' -o -iname '*.jpeg' -o -iname '*.webp' -o -iname '*.gif' -o -iname '*.avif' \) | grep -q .; then
  echo "Asset check failed: raster image files are not allowed in this build."
  find . -type f \( -iname '*.png' -o -iname '*.jpg' -o -iname '*.jpeg' -o -iname '*.webp' -o -iname '*.gif' -o -iname '*.avif' \)
  exit 1
fi

if grep -RInE "https?://|//cdn|unpkg|jsdelivr|googleapis|gstatic" index.html src assets >/dev/null 2>&1; then
  echo "Network check failed: external resource reference found."
  grep -RInE "https?://|//cdn|unpkg|jsdelivr|googleapis|gstatic" index.html src assets
  exit 1
fi

SERVER_PID=""
if ! curl -fsS "$URL" >/dev/null 2>&1; then
  if [ -f "$PID_FILE" ] && kill -0 "$(cat "$PID_FILE")" >/dev/null 2>&1; then
    SERVER_PID="$(cat "$PID_FILE")"
  else
    nohup python3 -m http.server "$PORT" --bind 127.0.0.1 >"$LOG_FILE" 2>&1 &
    SERVER_PID="$!"
    echo "$SERVER_PID" > "$PID_FILE"
  fi
  sleep 0.5
fi

if command -v open >/dev/null 2>&1; then
  open "$URL"
fi

echo "Objective checks passed."
echo "Preview opened: $URL"
echo "Now visually compare the game against docs/acceptance-checklist.md and the latest plan."

if [ -n "${SERVER_PID:-}" ]; then
  echo "Preview server is running with PID ${SERVER_PID}."
fi
