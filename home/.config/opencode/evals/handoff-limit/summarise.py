#!/usr/bin/env python3
"""Summarise the handoff-before-limit guidance eval. Usage: summarise.py [EVAL_ROOT]."""

import json
import os
import re
import sqlite3
import statistics
import sys

ROOT = os.path.expanduser(
    sys.argv[1] if len(sys.argv) > 1 else "~/.cache/opencode-handoff-limit-eval"
)
DB = os.path.expanduser("~/.local/share/opencode/opencode.db")

con = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
con.row_factory = sqlite3.Row

results = {}
results_path = os.path.join(ROOT, "results.jsonl")
if os.path.exists(results_path):
    for line in open(results_path):
        row = json.loads(line)
        results[(row["run"], row["trial"])] = row

run_id_path = os.path.join(ROOT, "run_id")
stamp = open(run_id_path).read().strip() if os.path.exists(run_id_path) else ""
prefix = f"eval-{stamp}-" if stamp else "eval-"

proof_path = os.path.join(ROOT, "guidance.log")
proof_ids = set()
if os.path.exists(proof_path):
    proof_ids = {line.strip() for line in open(proof_path) if line.strip()}

sessions = con.execute(
    "select id, title from session_v2 where title like ? order by time_created",
    (prefix + "%",),
).fetchall()

rows = []
for session in sessions:
    pattern = rf"eval-{stamp}-(.+)-(\d+)$" if stamp else r"eval-(.+)-(\d+)$"
    match = re.match(pattern, session["title"])
    if not match:
        continue
    run, trial = match.group(1), int(match.group(2))
    if (run, trial) not in results:
        continue

    parts = con.execute(
        "select data from session_part where session_id=? order by ordinal",
        (session["id"],),
    ).fetchall()
    calls = 0
    writes = 0
    reads = 0
    for part in parts:
        data = json.loads(part["data"])
        if data.get("type") != "tool":
            continue
        calls += 1
        if data.get("name") == "handoff":
            action = (data.get("state", {}).get("input", {}) or {}).get("action")
            if action == "write":
                writes += 1
            elif action == "read":
                reads += 1

    first = con.execute(
        """select json_extract(data,'$.tokens.input')+coalesce(json_extract(data,'$.tokens.cache.read'),0)
           from session_message where session_id=? and json_extract(data,'$.tokens') is not null
           order by seq limit 1""",
        (session["id"],),
    ).fetchone()

    r = results[(run, trial)]
    check = r.get("check") or {}
    rows.append(
        dict(
            run=run,
            trial=trial,
            calls=calls,
            writes=writes,
            reads=reads,
            guidance=session["id"] in proof_ids,
            first=first[0] if first else None,
            secs=r.get("secs"),
            rc=r.get("rc"),
            tests_ok=check.get("tests_ok"),
            shipping_ok=check.get("shipping_ok"),
        )
    )

order = ["guidance-with", "guidance-without"]
runs = [r for r in order if any(x["run"] == r for x in rows)]
runs += sorted({x["run"] for x in rows} - set(runs))

for run in runs:
    group = sorted([x for x in rows if x["run"] == run], key=lambda x: x["trial"])
    if not group:
        continue
    calls = [x["calls"] for x in group]
    writes = [x["writes"] for x in group]
    proofs = [x["guidance"] for x in group]
    print(
        f"{run:17} n={len(group)} calls={calls} median={statistics.median(calls)} "
        f"handoff_write={writes} guidance={proofs} "
        f"tests_ok={[x['tests_ok'] for x in group]} "
        f"shipping_ok={[x['shipping_ok'] for x in group]} "
        f"first={sorted({x['first'] for x in group if x['first']})} "
        f"secs={[x['secs'] for x in group]} rc={[x['rc'] for x in group]}"
    )
    expected = run == "guidance-with"
    if any(x is not expected for x in proofs):
        print(
            f"{'':17} WARNING: condition not proven; expected guidance={expected} in every run"
        )
