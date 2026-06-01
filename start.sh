#!/usr/bin/env bash
# Start the Promising Report Studio dev server.
# Run from the repo root:  ./start.sh

set -euo pipefail

# Resolve the script's directory so this works regardless of cwd.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$SCRIPT_DIR/web"
PORT="${PORT:-3000}"

cd "$APP_DIR"

# First-run install if node_modules is missing.
if [ ! -d "node_modules" ]; then
  echo "→ Installing dependencies (first run)…"
  npm install
fi

# First-run Playwright chromium if the binary isn't downloaded yet.
# The scrape + export routes need it.
if [ ! -d "$HOME/Library/Caches/ms-playwright" ] && [ ! -d "$HOME/.cache/ms-playwright" ]; then
  echo "→ Installing Playwright Chromium (first run)…"
  npx playwright install chromium
fi

# Free the port if something else is squatting on it.
if lsof -ti:"$PORT" >/dev/null 2>&1; then
  echo "→ Port $PORT is in use — stopping the existing process…"
  lsof -ti:"$PORT" | xargs kill 2>/dev/null || true
  sleep 1
fi

echo "→ Starting Next.js dev server on http://localhost:$PORT"
echo "  (Ctrl+C to stop)"
exec npm run dev
