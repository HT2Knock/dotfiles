#!/usr/bin/env python3
"""Join review findings with the skill guidance each run saw.

Usage: pointer.py <eval root>

For every review run and hidden defect, "exposed" means that a tool result
from the skill (the skill body, a read of a skill file, or output of a skill
script) contained text that matches the defect's check pattern in
coverage.py. "found" comes from the review check. The 2x2 per arm separates
a pointer or coverage gap (not exposed) from a use gap (exposed, not found).
"""

import json
import pathlib
import re
import sqlite3
import sys
from collections import defaultdict

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from coverage import CHECKS  # noqa: E402

FINDING_CHECK = {
    "bulk_bar_covers_pager": "C6.1",
    "status_code_breaks_mid_word": "C6.2",
    "muted_text_contrast": "C6.3",
    "badge_clipped": "C6.4",
    "picker_validation_behind_dialog": "C6.5",
    "error_state_dimmed": "C11.1",
    "duplicate_live_region": "C11.2",
    "export_dialog_overflow": "C11.3",
    "missing_overscroll_contain": "C11.4",
    "identifiers_translate_no": "C11.5",
}
PATTERNS = {cid: re.compile(pattern, re.I) for cid, _, _, pattern in CHECKS}
SKILL_MARK = re.compile(r"/skills/[A-Za-z0-9_-]+/|search\.py|scripts/impeccable")


def text_of(state):
    parts = []
    for item in state.get("content") or []:
        if isinstance(item, dict) and isinstance(item.get("text"), str):
            parts.append(item["text"])
    output = state.get("output")
    if isinstance(output, str):
        parts.append(output)
    return "\n".join(parts)


def skill_text(con, session_id):
    chunks = []
    for (raw,) in con.execute(
        "select data from session_part where session_id=? order by ordinal", (session_id,)
    ):
        try:
            data = json.loads(raw)
        except Exception:
            continue
        if data.get("type") != "tool":
            continue
        state = data.get("state") or {}
        tool_input = json.dumps(state.get("input") or {})
        if data.get("name") == "skill" or SKILL_MARK.search(tool_input):
            chunks.append(text_of(state))
    return "\n".join(chunks)


def main():
    root = pathlib.Path(sys.argv[1]).expanduser()
    stamp = (root / "tasks-run_id").read_text().strip()
    rows_file = root / "tasks-answer.jsonl"
    if not rows_file.exists():
        rows_file = root / "tasks.jsonl"
    print(f"rows: {rows_file.name}")
    rows = [json.loads(line) for line in rows_file.read_text().splitlines() if line.strip()]
    con = sqlite3.connect(f"file:{root / 'opencode.db'}?mode=ro", uri=True)
    sessions = {
        title[len(f"eval-{stamp}-"):]: sid
        for sid, title in con.execute("select id, title from session_v2 where title like ?", (f"eval-{stamp}-%",))
    }
    cells = defaultdict(lambda: defaultdict(lambda: {"exposed_found": 0, "exposed_missed": 0, "unexposed_found": 0, "unexposed_missed": 0}))
    per_run = []
    for row in rows:
        findings = ((row.get("check") or {}).get("checks") or row.get("check") or {}).get("findings")
        if not findings:
            continue
        sid = sessions.get(row["run"])
        seen = skill_text(con, sid) if sid else ""
        record = {"run": row["run"], "arm": row["arm"], "skill_chars": len(seen), "defects": {}}
        for finding in findings:
            cid = FINDING_CHECK.get(finding["id"])
            if not cid:
                continue
            exposed = bool(seen) and bool(PATTERNS[cid].search(seen))
            found = bool(finding.get("found"))
            key = ("exposed" if exposed else "unexposed") + ("_found" if found else "_missed")
            cells[row["arm"]][cid][key] += 1
            record["defects"][cid] = {"exposed": exposed, "found": found}
        per_run.append(record)

    arms = sorted(cells, key=lambda a: ["none", "ui-design", "old", "impeccable", "uipro"].index(a) if a in ["none", "ui-design", "old", "impeccable", "uipro"] else 99)
    print("cell = found/runs | exposed runs: found/exposed")
    header = f"{'defect':<8}" + "".join(f"{arm:>22}" for arm in arms)
    print(header)
    totals = {arm: defaultdict(int) for arm in arms}
    for cid in FINDING_CHECK.values():
        line = f"{cid:<8}"
        for arm in arms:
            c = cells[arm][cid]
            runs = sum(c.values())
            found = c["exposed_found"] + c["unexposed_found"]
            exposed = c["exposed_found"] + c["exposed_missed"]
            for k, v in c.items():
                totals[arm][k] += v
            cell = f"{found}/{runs} | {c['exposed_found']}/{exposed}" if runs else "-"
            line += f"{cell:>22}"
        print(line)
    print()
    print(f"{'arm':<12}{'found':>8}{'exposed':>9}{'use: found|exposed':>20}{'found|unexposed':>17}")
    for arm in arms:
        t = totals[arm]
        runs = sum(t.values())
        exposed = t["exposed_found"] + t["exposed_missed"]
        unexposed = t["unexposed_found"] + t["unexposed_missed"]
        print(
            f"{arm:<12}{t['exposed_found'] + t['unexposed_found']:>4}/{runs:<3}{exposed:>5}/{runs:<3}"
            f"{t['exposed_found']:>12}/{exposed:<7}{t['unexposed_found']:>10}/{unexposed}"
        )
    (root / "pointer.json").write_text(json.dumps(per_run, indent=2) + "\n")


if __name__ == "__main__":
    main()
