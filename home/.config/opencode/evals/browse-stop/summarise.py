#!/usr/bin/env python3
"""Summarise the browse stop-rule eval. Usage: summarise.py [EVAL_ROOT]."""

import json
import os
import re
import sqlite3
import statistics
import sys

ROOT = os.path.expanduser(
    sys.argv[1] if len(sys.argv) > 1 else "~/.cache/opencode-browse-eval"
)
DB = os.path.expanduser("~/.local/share/opencode/opencode.db")
RULE_MARKER = "5. **Stop waiting on a blank or login page.**"
LOGIN_MARKER = "call `handoff` at once and do not call"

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
    wait_for = wait_err = handoff = snapshots = 0
    rule = login_rule = None
    for part in parts:
        data = json.loads(part["data"])
        if data.get("type") != "tool":
            continue
        state = data.get("state") or {}
        if data.get("name") == "skill":
            if (state.get("input") or {}).get("id") != "browse":
                continue
            text = ""
            for item in state.get("content") or []:
                if isinstance(item, dict):
                    text += item.get("text", "")
            rule = RULE_MARKER in text
            login_rule = LOGIN_MARKER in text
        metadata = state.get("metadata") or {}
        for call in metadata.get("toolCalls") or []:
            name = call.get("tool")
            if name == "browse.wait_for":
                wait_for += 1
                if call.get("status") == "error":
                    wait_err += 1
            elif name == "browse.handoff":
                handoff += 1
            elif name == "browse.snapshot":
                snapshots += 1

    r = results[(run, trial)]
    rows.append(
        dict(
            run=run,
            trial=trial,
            wait_for=wait_for,
            wait_err=wait_err,
            handoff=handoff,
            snapshots=snapshots,
            rule=rule,
            login_rule=login_rule,
            secs=r.get("secs"),
            rc=r.get("rc"),
        )
    )

order = ["stop-with", "stop-without", "login-with", "login-without"]
runs = [r for r in order if any(x["run"] == r for x in rows)]
runs += sorted({x["run"] for x in rows} - set(runs))

for run in runs:
    group = sorted([x for x in rows if x["run"] == run], key=lambda x: x["trial"])
    if not group:
        continue
    waits = [x["wait_for"] for x in group]
    handoffs = [x["handoff"] for x in group]
    rules = [x["rule"] for x in group]
    login_rules = [x["login_rule"] for x in group]
    print(
        f"{run:14} n={len(group)} wait_for={waits} median={statistics.median(waits)} "
        f"handoff={handoffs} snapshots={[x['snapshots'] for x in group]} "
        f"rule={rules} login_rule={login_rules} secs={[x['secs'] for x in group]} "
        f"rc={[x['rc'] for x in group]}"
    )
    expected_rule = not run.endswith("-without")
    if run.startswith("stop-") and any(x is not expected_rule for x in rules):
        print(
            f"{'':14} WARNING: condition not proven; expected rule={expected_rule} in every run"
        )
    if run.startswith("login-") and any(x is not expected_rule for x in login_rules):
        print(
            f"{'':14} WARNING: condition not proven; expected login_rule={expected_rule} in every run"
        )
