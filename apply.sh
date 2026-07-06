#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
URL="${1:-}"

if [ -z "$URL" ]; then
  read -r -p "Paste job URL: " URL
fi

# Start server if not already running
if ! curl -sf "http://localhost:9876/" > /dev/null 2>&1; then
  echo "Starting pipeline server..."
  node "$ROOT/scripts/serve.mjs" &
  SERVER_PID=$!
  sleep 2
fi

# Queue the job
echo "Queuing: $URL"
ENCODED=$(node -e "console.log(encodeURIComponent(process.argv[1]))" "$URL")
curl -s "http://localhost:9876/apply?url=$ENCODED" -o /dev/null

echo "Done. Open dashboard: http://localhost:9876/"
(command -v xdg-open && xdg-open "http://localhost:9876/") > /dev/null 2>&1 || true
