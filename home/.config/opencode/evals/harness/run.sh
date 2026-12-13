#!/bin/bash
# A/B two harness rules on one task. Each trial gets a fresh copy of the repo.
#
#   ./run.sh                 three trials per condition
#   EVAL_TRIALS=1 ./run.sh   one trial
#
# Conditions:
#   verify-with / verify-without   global AGENTS.md present / stripped
#   chain-with  / chain-without    built-in no-chaining line present / stripped
#
# The "without" conditions use local plugins, so the real config is untouched.
# Check the first-request token count before you trust a result: if both
# conditions match, the plugin did not load and the run measured nothing.
set -u

HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=${EVAL_ROOT:-$HOME/.cache/opencode-harness-eval}
MODEL=${EVAL_MODEL:-opencode-go/deepseek-v4.1-flash}
TRIALS=${EVAL_TRIALS:-3}

PROMPT_VERIFY="A user reports that calculate_total in src/calc.py loses cents when a discount applies. Find the cause and fix it."
PROMPT_CHAIN="In this repository, report which file under services/ calls calculate_total the most times, and the total number of calls across all files. Answer in one line."

rm -rf "$ROOT/base" "$ROOT/runs" "$ROOT/results.jsonl"
python3 "$HERE/make-fixture.py" "$ROOT/base" >/dev/null
mkdir -p "$ROOT/runs"

# The stamp keeps this run's sessions apart from earlier runs with the same
# trial numbers.
STAMP=$(date +%Y%m%d-%H%M%S)
echo "$STAMP" > "$ROOT/run_id"

run_one() {
  name=$1
  prompt=$2
  plugin=$3
  trial=$4

  dir="$ROOT/runs/$STAMP/$name/repo"
  rm -rf "$ROOT/runs/$STAMP/$name"
  mkdir -p "$ROOT/runs/$STAMP/$name"
  cp -R "$ROOT/base" "$dir"
  (
    cd "$dir" || exit 1
    git init -q
    git add -A
    git -c user.email=huynhtransongngoc@gmail.com -c user.name=HT2Knock commit -qm base
  )

  if [ -n "$plugin" ]; then
    mkdir -p "$dir/.opencode/plugins"
    cp "$HERE/plugins/$plugin" "$dir/.opencode/plugins/$plugin"
  fi

  start=$(date +%s)
  (
    cd "$dir" || exit 1
    timeout 400 opencode run --archived --title "eval-$STAMP-$name-$trial" -m "$MODEL" "$prompt"
  ) > "$ROOT/runs/$STAMP/$name/out-$trial.txt" 2>&1
  rc=$?
  end=$(date +%s)

  tests="n/a"
  case "$name" in
    verify-*)
      tests=$(cd "$dir" && python3 -m unittest discover -s tests 2>&1 | tail -1)
      ;;
  esac

  printf '{"run":"%s","trial":%d,"rc":%d,"secs":%d,"tests":"%s"}\n' \
    "$name" "$trial" "$rc" "$((end - start))" "$tests" >> "$ROOT/results.jsonl"
}

for trial in $(seq 1 "$TRIALS"); do
  run_one verify-with    "$PROMPT_VERIFY" ""                 "$trial"
  run_one verify-without "$PROMPT_VERIFY" "strip-global.js"  "$trial"
  run_one chain-with     "$PROMPT_CHAIN"  "inject-chain.js"  "$trial"
  run_one chain-without  "$PROMPT_CHAIN"  ""                 "$trial"
done

echo "results in $ROOT/results.jsonl"
python3 "$HERE/summarise.py" "$ROOT"
