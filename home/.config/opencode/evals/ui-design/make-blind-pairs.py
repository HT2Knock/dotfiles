#!/usr/bin/env python3
"""Build blind screenshot pairs from task results. Usage: make-blind-pairs.py [EVAL_ROOT]."""

import json
import os
import random
import shutil
import sys

ROOT = os.path.expanduser(sys.argv[1] if len(sys.argv) > 1 else "~/.cache/opencode-ui-design-eval")
OUT = os.path.join(ROOT, "blind", "current")
KEY = os.path.join(ROOT, "blind", "key.json")

rows = []
path = os.path.join(ROOT, "tasks.jsonl")
if os.path.exists(path):
    for line in open(path):
        if line.strip():
            rows.append(json.loads(line))

stamp = open(os.path.join(ROOT, "tasks-run_id")).read().strip() if os.path.exists(os.path.join(ROOT, "tasks-run_id")) else ""
if os.path.isdir(OUT):
    shutil.rmtree(OUT)
os.makedirs(OUT, exist_ok=True)
rng = random.Random(stamp or "ui-design")
key = {}

for task in ("B1", "B2", "R1"):
    for trial in sorted({r["trial"] for r in rows if r.get("task") == task}):
        pair = {}
        for condition in ("with", "without"):
            match = next(
                (
                    r
                    for r in rows
                    if r.get("task") == task and r.get("trial") == trial and r.get("condition") == condition
                ),
                None,
            )
            if not match:
                continue
            directory = os.path.join(
                ROOT,
                "runs",
                stamp,
                f"{task}-{condition}-{trial}",
            )
            files = {}
            for view in ("desktop", "mobile"):
                for pattern in (f"{task.lower()}-{view}.png", f"{task.lower()}-{view}-initial.png", f"{task.lower()}-{view}-closed.png"):
                    source = os.path.join(directory, pattern)
                    if os.path.exists(source):
                        files[view] = source
                        break
            pair[condition] = files
        if set(pair) != {"with", "without"}:
            continue
        order = ["with", "without"]
        rng.shuffle(order)
        pair_dir = os.path.join(OUT, f"{task}-t{trial}")
        os.makedirs(pair_dir, exist_ok=True)
        label_map = {}
        for label, condition in zip(("A", "B"), order):
            label_map[label] = condition
            for view, source in pair[condition].items():
                if source:
                    shutil.copy2(source, os.path.join(pair_dir, f"{label}-{view}.png"))
        with open(os.path.join(pair_dir, "questions.txt"), "w") as handle:
            handle.write(
                "Review this pair without knowing which condition made each page.\n"
                "Question 1: Which page better fits the task brief? (A, B, or tie)\n"
                "Question 2: Which page has the stronger visual craft? (A, B, or tie)\n"
                "Write the reason for each answer. Record a tie when neither is clearly better.\n"
            )
        key[f"{task}-t{trial}"] = label_map

with open(KEY, "w") as handle:
    json.dump(key, handle, indent=2)
print(f"blind pairs in {OUT}")
print(f"key in {KEY}")
