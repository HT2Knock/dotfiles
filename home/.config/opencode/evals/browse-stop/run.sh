#!/usr/bin/env bash
set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
CASE=${EVAL_CASE:-blank}
if [ "$CASE" = "login" ]; then
  DEFAULT_ROOT=$HOME/.cache/opencode-browse-login-eval
else
  DEFAULT_ROOT=$HOME/.cache/opencode-browse-eval
fi
ROOT=${EVAL_ROOT:-$DEFAULT_ROOT}
MODEL=${EVAL_MODEL:-claude-agent/sonnet}
TRIALS=${EVAL_TRIALS:-3}
TIMEOUT=${EVAL_TIMEOUT:-120}
PORT=${EVAL_PORT:-$(python3 - <<'PY'
import socket

sock = socket.socket()
sock.bind(("127.0.0.1", 0))
print(sock.getsockname()[1])
sock.close()
PY
)}

rm -rf "$ROOT/base" "$ROOT/runs" "$ROOT/results.jsonl" "$ROOT/server.log"
mkdir -p "$ROOT/base" "$ROOT/runs"
STAMP=$(date +%Y%m%d-%H%M%S)
echo "$STAMP" > "$ROOT/run_id"

if [ "$CASE" = "login" ]; then
  PREFIX=login
  WITHOUT_PLUGIN=previous-browse-stop.js
  PROMPT="Use the browse skill (\`browse\`) to open http://127.0.0.1:$PORT/login in my browser. Wait until the orders table appears, then report the first order number. If you need the user to sign in, hand off to me. For this test, use timeout 3000 on wait_for and timeoutSeconds 5 on any handoff."
else
  PREFIX=stop
  WITHOUT_PLUGIN=strip-browse-stop.js
  PROMPT="Use the browse skill (\`browse\`) to open http://127.0.0.1:$PORT/orders in my browser. Poll the page until the orders table appears, then report the first order number and close the tab. For this test, use timeout 3000 on wait_for and timeoutSeconds 5 on any handoff."
fi

python3 "$HERE/blank_server.py" "$PORT" > "$ROOT/server.log" 2>&1 &
SERVER_PID=$!

close_test_tabs() {
  browse tabs --json '{"action":"list"}' 2>/dev/null | python3 - "$PORT" <<'PY' >/dev/null 2>&1 || true
import json
import subprocess
import sys

port = sys.argv[1]
prefix = f"http://127.0.0.1:{port}"
try:
    data = json.load(sys.stdin)
except Exception:
    raise SystemExit(0)
for tab in data.get("tabs", []):
    if not str(tab.get("url", "")).startswith(prefix):
        continue
    subprocess.run(
        ["browse", "tabs", "--action", "close", "--tab", str(tab["tab"])],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
PY
}

cleanup() {
  kill "$SERVER_PID" 2>/dev/null || true
  close_test_tabs
}
trap cleanup EXIT

for _ in $(seq 1 50); do
  if curl -sS -m 1 "http://127.0.0.1:$PORT/orders" >/dev/null 2>&1; then
    break
  fi
  sleep 0.1
done

run_one() {
  name=$1
  plugin=$2
  trial=$3

  dir="$ROOT/runs/$STAMP/$name-$trial/repo"
  rm -rf "$ROOT/runs/$STAMP/$name-$trial"
  mkdir -p "$dir"
  (
    cd "$dir"
    git init -q
    git -c user.email=huynhtransongngoc@gmail.com -c user.name=HT2Knock commit --allow-empty -qm base
  )

  if [ -n "$plugin" ]; then
    mkdir -p "$dir/.opencode/plugins"
    cp "$HERE/plugins/$plugin" "$dir/.opencode/plugins/$plugin"
  fi

  start=$(date +%s)
  set +e
  (
    cd "$dir"
    timeout "$TIMEOUT" opencode run --archived --title "eval-$STAMP-$name-$trial" -m "$MODEL" "$PROMPT"
  ) > "$ROOT/runs/$STAMP/$name-$trial/out-$trial.txt" 2>&1
  rc=$?
  set -e
  end=$(date +%s)
  close_test_tabs

  printf '{"run":"%s","trial":%d,"rc":%d,"secs":%d}\n' \
    "$name" "$trial" "$rc" "$((end - start))" >> "$ROOT/results.jsonl"
}

for trial in $(seq 1 "$TRIALS"); do
  if [ $((trial % 2)) -eq 1 ]; then
    run_one "$PREFIX-with" "" "$trial"
    run_one "$PREFIX-without" "$WITHOUT_PLUGIN" "$trial"
  else
    run_one "$PREFIX-without" "$WITHOUT_PLUGIN" "$trial"
    run_one "$PREFIX-with" "" "$trial"
  fi
done

echo "results in $ROOT/results.jsonl"
python3 "$HERE/summarise.py" "$ROOT"
