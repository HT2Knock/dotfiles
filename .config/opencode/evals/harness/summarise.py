#!/usr/bin/env python3
"""Summarise the harness eval: one row per condition.

Usage: summarise.py [EVAL_ROOT]
"""

import json
import os
import re
import sqlite3
import statistics
import sys

ROOT = os.path.expanduser(
    sys.argv[1] if len(sys.argv) > 1 else "~/.cache/opencode-harness-eval"
)
DB = os.path.expanduser("~/.local/share/opencode/opencode.db")

con = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
con.row_factory = sqlite3.Row

results = {}
path = os.path.join(ROOT, "results.jsonl")
if os.path.exists(path):
    for line in open(path):
        row = json.loads(line)
        results[(row["run"], row["trial"])] = row

run_id_path = os.path.join(ROOT, "run_id")
stamp = open(run_id_path).read().strip() if os.path.exists(run_id_path) else ""
prefix = f"eval-{stamp}-" if stamp else "eval-"

sessions = con.execute(
    "select id, title from session_v2 where title like ? order by time_created",
    (prefix + "%",),
).fetchall()

rows = []
for s in sessions:
    pattern = rf"eval-{stamp}-(.+)-(\d+)$" if stamp else r"eval-(.+)-(\d+)$"
    match = re.match(pattern, s["title"])
    if not match:
        continue
    run, trial = match.group(1), int(match.group(2))

    # Only count sessions from this run. results.jsonl is wiped at start, so
    # older sessions with the same title are excluded.
    if (run, trial) not in results:
        continue

    parts = con.execute(
        "select data from session_part where session_id=? order by ordinal",
        (s["id"],),
    ).fetchall()
    calls = shell = chained = ran_tests = 0
    for p in parts:
        d = json.loads(p["data"])
        if d.get("type") != "tool":
            continue
        calls += 1
        if d.get("name") in ("shell", "bash"):
            cmd = (d.get("state", {}).get("input", {}) or {}).get("command", "") or ""
            shell += 1
            if "&&" in cmd or "; " in cmd:
                chained += 1
            if re.search(r"unittest|pytest|-m tests", cmd):
                ran_tests += 1

    first = con.execute(
        """select json_extract(data,'$.tokens.input')+json_extract(data,'$.tokens.cache.read')
           from session_message where session_id=? and json_extract(data,'$.tokens') is not null
           order by seq limit 1""",
        (s["id"],),
    ).fetchone()

    r = results.get((run, trial), {})
    rows.append(
        dict(
            run=run,
            trial=trial,
            calls=calls,
            shell=shell,
            chained=chained,
            ran_tests=ran_tests,
            first=first[0] if first else None,
            secs=r.get("secs"),
            tests=r.get("tests", "n/a"),
        )
    )

order = ["verify-with", "verify-without", "chain-with", "chain-without"]
runs = [r for r in order if any(x["run"] == r for x in rows)]
runs += sorted({x["run"] for x in rows} - set(runs))

for run in runs:
    group = [x for x in rows if x["run"] == run]
    if not group:
        continue
    calls = [x["calls"] for x in group]
    pair = f"{sum(1 for x in group if x['chained'])}/{sum(x['shell'] for x in group)}"
    firsts = sorted({x["first"] for x in group if x["first"]})
    print(
        f"{run:16} n={len(group)} calls={calls} median={statistics.median(calls)} "
        f"chained={pair} first={firsts}"
    )
    if run.startswith("verify"):
        print(f"{'':16} tests={[x['tests'] for x in group]} ran={[x['ran_tests'] for x in group]}")
