#!/usr/bin/env bash
set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=${EVAL_ROOT:-$HOME/.cache/opencode-ui-design-eval}
MODEL=${EVAL_MODEL:-opencode-go/deepseek-v4.1-flash}
SUITE=${1:-all}
ROUTING_TRIALS=${EVAL_ROUTING_TRIALS:-1}
TRIALS=${EVAL_TRIALS:-3}
PROBE_TIMEOUT=${EVAL_PROBE_TIMEOUT:-60}
TASK_TIMEOUT=${EVAL_TASK_TIMEOUT:-600}
CHECK_TIMEOUT=${EVAL_CHECK_TIMEOUT:-300}
TASKS=${EVAL_TASKS:-B1,B2,R1,A1,C1,P1}
ROUTE_IDS=${EVAL_ROUTE_IDS:-}
CONDITIONS=${EVAL_CONDITIONS:-with,without}
PROMPT_SUFFIX=${EVAL_PROMPT_SUFFIX:-}
CONFIG_DIR="$ROOT/config-dir"

mkdir -p "$ROOT/runs"

make_config_dir() {
  local dest=$1
  local src="$HOME/.config/opencode"
  local entry base
  rm -rf "$dest"
  mkdir -p "$dest/plugins"
  for entry in "$src"/* "$src"/.[!.]*; do
    [ -e "$entry" ] || [ -L "$entry" ] || continue
    base=$(basename "$entry")
    case "$base" in
      plugins) continue ;;
    esac
    ln -s "$entry" "$dest/$base"
  done
  for entry in "$src/plugins"/*; do
    [ -e "$entry" ] || [ -L "$entry" ] || continue
    ln -s "$entry" "$dest/plugins/$(basename "$entry")"
  done
  cp "$HERE/plugins/ui-design-condition.js" "$dest/plugins/"
}

append_row() {
  local file=$1
  local row=$2
  python3 -c 'import sys; open(sys.argv[1],"a").write(sys.argv[2]+"\n")' "$file" "$row"
}

cleanup_fixture_procs() {
  local dir=$1
  python3 - "$dir" <<'PY'
import os
import signal
import subprocess
import sys

target = os.path.realpath(sys.argv[1])
for line in subprocess.check_output(["ps", "-axo", "pid=,command="], text=True).splitlines():
    pid_text, _, command = line.strip().partition(" ")
    if not pid_text.isdigit() or int(pid_text) == os.getpid():
        continue
    if target in command:
        try:
            os.kill(int(pid_text), signal.SIGTERM)
        except ProcessLookupError:
            pass
PY
}

build_row() {
  local check_path=$1
  local suite=$2
  local run_name=$3
  local task=$4
  local condition=$5
  local trial=$6
  local rc=$7
  local secs=$8
  python3 - "$check_path" "$suite" "$run_name" "$task" "$condition" "$trial" "$rc" "$secs" <<'PY'
import json
import os
import sys

check_path, suite, run_name, task, condition, trial, rc, secs = sys.argv[1:]
check = None
if os.path.exists(check_path):
    try:
        with open(check_path) as handle:
            check = json.load(handle)
    except Exception as error:
        check = {"error": str(error)}
row = {
    "suite": suite,
    "run": run_name,
    "task": task,
    "condition": condition,
    "trial": int(trial),
    "rc": int(rc),
    "secs": int(secs),
    "check": check,
}
print(json.dumps(row))
PY
}

run_routing() {
  rm -f "$ROOT/routing.jsonl" "$ROOT/routing-run_id"
  local stamp
  stamp=$(date +%Y%m%d-%H%M%S)
  echo "$stamp" > "$ROOT/routing-run_id"
  local proof="$ROOT/routing-proof-$stamp.jsonl"
  : > "$proof"

  make_config_dir "$CONFIG_DIR"
  local base="$ROOT/routing-base"
  rm -rf "$base"
  mkdir -p "$base"
  (
    cd "$base"
    git init -q
    git add -A
    git -c user.email=huynhtransongngoc@gmail.com -c user.name=HT2Knock commit -qm base --allow-empty
  )

  local tsv="$ROOT/routing-prompts-$stamp.tsv"
  python3 - "$HERE/routing.json" > "$tsv" <<'PY'
import json
import sys

for item in json.load(open(sys.argv[1])):
    print(f"{item['id']}\t{item['group']}\t{item['prompt']}")
PY

  while IFS=$'\t' read -r id group prompt; do
    if [ -n "$ROUTE_IDS" ]; then
      case ",$ROUTE_IDS," in
        *",$id,"*) ;;
        *) continue ;;
      esac
    fi
    for trial in $(seq 1 "$ROUTING_TRIALS"); do
      local run_name="route-$id"
      local dir="$ROOT/runs/$stamp/$run_name-$trial/repo"
      local out="$ROOT/runs/$stamp/$run_name-$trial/out.txt"
      rm -rf "$ROOT/runs/$stamp/$run_name-$trial"
      mkdir -p "$dir"
      cp -R "$base/." "$dir/"

      local start end rc
      start=$(date +%s)
      set +e
      (
        cd "$dir"
        OPENCODE_CONFIG_DIR="$CONFIG_DIR" \
        UI_DESIGN_CONDITION=with UI_DESIGN_PROOF_LOG="$proof" \
          timeout "$PROBE_TIMEOUT" opencode run --standalone --archived \
          --title "eval-$stamp-$run_name-$trial" -m "$MODEL" "$prompt"
      ) > "$out" 2>&1
      rc=$?
      set -e
      end=$(date +%s)

      local row
      row=$(python3 - "$id" "$group" "$trial" "$rc" "$((end - start))" <<'PY'
import json
import sys

id_, group, trial, rc, secs = sys.argv[1:]
print(json.dumps({
    "suite": "routing",
    "run": f"route-{id_}",
    "id": id_,
    "group": group,
    "trial": int(trial),
    "rc": int(rc),
    "secs": int(secs),
}))
PY
)
      append_row "$ROOT/routing.jsonl" "$row"
      echo "routing $id $group trial=$trial rc=$rc secs=$((end - start))"
    done
  done < "$tsv"
}

run_task_one() {
  local stamp=$1
  local proof=$2
  local tid=$3
  local condition=$4
  local trial=$5
  local prompt
  prompt=$(cat "$HERE/tasks/$tid/prompt.txt")
  if [ -n "$PROMPT_SUFFIX" ]; then
    prompt="$prompt"$'\n'"$PROMPT_SUFFIX"
  fi
  local run_name="$tid-$condition"
  local base="$ROOT/runs/$stamp/$tid-$condition-$trial"
  local dir="$base/repo"
  local out="$base/out.txt"
  rm -rf "$base"
  mkdir -p "$dir"
  python3 "$HERE/make-fixture.py" "$dir"
  if [ -f "$HERE/tasks/$tid/seed.py" ]; then
    python3 "$HERE/tasks/$tid/seed.py" "$dir"
  fi
  (
    cd "$dir"
    git init -q
    git add -A
    git -c user.email=huynhtransongngoc@gmail.com -c user.name=HT2Knock commit -qm base
  )

  local start end rc
  start=$(date +%s)
  set +e
  (
    cd "$dir"
    OPENCODE_CONFIG_DIR="$CONFIG_DIR" \
    UI_DESIGN_CONDITION="$condition" UI_DESIGN_PROOF_LOG="$proof" \
      timeout "$TASK_TIMEOUT" opencode run --standalone --archived \
      --title "eval-$stamp-$tid-$condition-$trial" -m "$MODEL" "$prompt"
  ) > "$out" 2>&1
  rc=$?
  set -e
  end=$(date +%s)

  cleanup_fixture_procs "$dir"
  rm -rf "$dir/.next"
  local check_path="$base/check.json"
  if [ -f "$HERE/tasks/$tid/check.py" ]; then
    set +e
    python3 "$HERE/tasks/$tid/check.py" "$dir" "$out" > "$check_path" 2> "$base/check.stderr"
    check_rc=$?
    set -e
    if [ "$check_rc" -ne 0 ] || [ ! -s "$check_path" ]; then
      python3 - "$check_path" "$base/check.stderr" <<'PY'
import json
import sys

with open(sys.argv[2], errors="replace") as handle:
    error = handle.read()[-500:]
with open(sys.argv[1], "w") as handle:
    json.dump({"error": f"check failed: {error}"}, handle)
PY
    fi
  else
    cp "$HERE/tasks/check.mjs" "$dir/eval-check.mjs"
    set +e
    (
      cd "$dir"
      timeout "$CHECK_TIMEOUT" node eval-check.mjs "$tid" "$base"
    ) > "$base/check.stdout" 2> "$base/check.stderr"
    check_rc=$?
    set -e
    if [ ! -s "$check_path" ]; then
      python3 - "$check_path" "$base/check.stderr" "$check_rc" <<'PY'
import json
import sys

with open(sys.argv[2], errors="replace") as handle:
    error = handle.read()[-500:]
with open(sys.argv[1], "w") as handle:
    json.dump({"error": f"check failed rc={sys.argv[3]}: {error}"}, handle)
PY
    fi
  fi

  local row
  row=$(build_row "$check_path" "tasks" "$run_name" "$tid" "$condition" "$trial" "$rc" "$((end - start))")
  append_row "$ROOT/tasks.jsonl" "$row"
  echo "task $tid $condition trial=$trial rc=$rc secs=$((end - start))"
}

run_tasks() {
  local stamp proof
  if [ "${EVAL_APPEND:-0}" = "1" ] && [ -f "$ROOT/tasks-run_id" ]; then
    stamp=$(cat "$ROOT/tasks-run_id")
    proof="$ROOT/tasks-proof-$stamp.jsonl"
    touch "$proof"
  else
    rm -f "$ROOT/tasks.jsonl" "$ROOT/tasks-run_id"
    stamp=$(date +%Y%m%d-%H%M%S)
    echo "$stamp" > "$ROOT/tasks-run_id"
    proof="$ROOT/tasks-proof-$stamp.jsonl"
    : > "$proof"
  fi

  local -a trial_list
  if [ -n "${EVAL_TRIAL_LIST:-}" ]; then
    IFS=',' read -r -a trial_list <<< "$EVAL_TRIAL_LIST"
  else
    trial_list=()
    for trial_number in $(seq 1 "$TRIALS"); do
      trial_list+=("$trial_number")
    done
  fi

  make_config_dir "$CONFIG_DIR"
  local -a condition_list
  IFS=',' read -r -a condition_list <<< "$CONDITIONS"

  local tid trial condition
  IFS=',' read -r -a task_list <<< "$TASKS"
  for tid in "${task_list[@]}"; do
    for trial in "${trial_list[@]}"; do
      if [ ${#condition_list[@]} -eq 2 ] && [ $((trial % 2)) -eq 0 ]; then
        run_task_one "$stamp" "$proof" "$tid" "${condition_list[1]}" "$trial"
        run_task_one "$stamp" "$proof" "$tid" "${condition_list[0]}" "$trial"
      else
        for condition in "${condition_list[@]}"; do
          run_task_one "$stamp" "$proof" "$tid" "$condition" "$trial"
        done
      fi
    done
  done
}

case "$SUITE" in
  routing) run_routing ;;
  tasks) run_tasks ;;
  all)
    run_routing
    run_tasks
    ;;
  *)
    echo "usage: $0 [routing|tasks|all]" >&2
    exit 2
    ;;
esac

python3 "$HERE/summarise.py" "$ROOT"
