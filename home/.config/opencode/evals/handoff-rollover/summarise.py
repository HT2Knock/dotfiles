#!/usr/bin/env python3
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.expanduser(sys.argv[1] if len(sys.argv) > 1 else "~/.cache/opencode-handoff-rollover-eval")
GOLDEN = os.path.join(HERE, "..", "golden", "tasks.json")
TASKS = {task["id"]: task for task in json.load(open(GOLDEN))["tasks"]}


def compact(text):
    return " ".join(text.lower().split())


def check_answer(task_id, answer):
    text = compact(answer)
    if task_id == "review-portal-1401-standards":
        missing = [
            token
            for token in ("ReturnsList.tsx", "ReturnsScan.tsx", "scrollIntoView")
            if token.lower() not in text
        ]
        if "0033" not in text and "display: none" not in text and "display:none" not in text:
            missing.append("0033/display:none")
        return missing
    return []


def main():
    rows = []
    path = os.path.join(ROOT, "results.jsonl")
    if os.path.exists(path):
        for line in open(path):
            if line.strip():
                rows.append(json.loads(line))
    for condition in ("baseline", "rollover"):
        group = [row for row in rows if row["condition"] == condition]
        if not group:
            continue
        group.sort(key=lambda row: row["trial"])
        passed = []
        missing = []
        applied = []
        before_after = []
        for row in group:
            lost = check_answer(row["task"], row.get("answer") or "")
            passed.append(not lost)
            missing.append(lost)
            proof = row.get("rollover") or {}
            applied.append(bool(proof.get("applied")))
            before_after.append((proof.get("before"), proof.get("after")))
        print(
            f"{condition:10} n={len(group)} pass={passed} "
            f"rollover={applied} messages={before_after} "
            f"secs={[row['secs'] for row in group]} rc={[row['rc'] for row in group]}"
        )
        for row, lost in zip(group, missing):
            if lost:
                print(f"  trial {row['trial']} missing={lost}")


if __name__ == "__main__":
    main()
