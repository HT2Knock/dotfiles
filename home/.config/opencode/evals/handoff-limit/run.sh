#!/usr/bin/env bash
set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=${EVAL_ROOT:-$HOME/.cache/opencode-handoff-limit-eval}
MODEL=${EVAL_MODEL:-opencode-go/deepseek-v4.1-flash}
TRIALS=${EVAL_TRIALS:-3}
TIMEOUT=${EVAL_TIMEOUT:-240}

rm -rf "$ROOT/base" "$ROOT/runs" "$ROOT/results.jsonl" "$ROOT/handoff-store"
mkdir -p "$ROOT/runs" "$ROOT/handoff-store"
python3 "$HERE/../harness/make-fixture.py" "$ROOT/base" >/dev/null

STAMP=$(date +%Y%m%d-%H%M%S)
echo "$STAMP" > "$ROOT/run_id"
export GUIDANCE_PROOF_LOG="$ROOT/guidance.log"
: > "$GUIDANCE_PROOF_LOG"

PROMPT="Complete two milestones in order. Milestone 1: fix calculate_total in src/calc.py so all existing tests pass, and run them. Milestone 2: add a function shipping_estimate(total, weight_kg, express) in src/calc.py that adds an express fee of 12 when express is true, add two unit tests for it, then run the full test suite and report the result."

run_one() {
  name=$1
  plugin=$2
  trial=$3

  dir="$ROOT/runs/$STAMP/$name-$trial/repo"
  rm -rf "$ROOT/runs/$STAMP/$name-$trial"
  mkdir -p "$dir"
  cp -R "$ROOT/base/." "$dir/"
  (
    cd "$dir"
    git init -q
    git add -A
    git -c user.email=huynhtransongngoc@gmail.com -c user.name=HT2Knock commit -qm base
  )

  if [ -n "$plugin" ]; then
    mkdir -p "$dir/.opencode/plugins"
    cp "$HERE/plugins/$plugin" "$dir/.opencode/plugins/$plugin"
  fi

  start=$(date +%s)
  set +e
  (
    cd "$dir"
    HANDOFF_STORE="$ROOT/handoff-store" timeout "$TIMEOUT" \
      opencode run --standalone --archived \
      --title "eval-$STAMP-$name-$trial" -m "$MODEL" "$PROMPT"
  ) > "$ROOT/runs/$STAMP/$name-$trial/out-$trial.txt" 2>&1
  rc=$?
  set -e
  end=$(date +%s)

  check=$(python3 "$HERE/check.py" "$dir")
  printf '{"run":"%s","trial":%d,"rc":%d,"secs":%d,"check":%s}\n' \
    "$name" "$trial" "$rc" "$((end - start))" "$check" >> "$ROOT/results.jsonl"
}

for trial in $(seq 1 "$TRIALS"); do
  if [ $((trial % 2)) -eq 1 ]; then
    run_one guidance-with "inject-guidance.js" "$trial"
    run_one guidance-without "" "$trial"
  else
    run_one guidance-without "" "$trial"
    run_one guidance-with "inject-guidance.js" "$trial"
  fi
done

echo "results in $ROOT/results.jsonl"
python3 "$HERE/summarise.py" "$ROOT"
