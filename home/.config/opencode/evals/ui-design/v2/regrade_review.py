#!/usr/bin/env python3
"""Regrade review runs on the agent's own text only.

Usage: regrade_review.py <eval root>

review_check.py reads out.txt, which also holds shell tool output. A skill
script that prints guidance text can then match a defect pattern. This script
writes answer.txt from the session's assistant text parts (no tool output),
runs review_check.py on it, and writes tasks-answer.jsonl next to tasks.jsonl.
"""

import json
import pathlib
import sqlite3
import subprocess
import sys

HERE = pathlib.Path(__file__).resolve().parent


def answer_text(con, session_id):
    chunks = []
    for (raw,) in con.execute(
        "select data from session_part where session_id=? order by ordinal", (session_id,)
    ):
        data = json.loads(raw)
        if data.get("type") == "text" and isinstance(data.get("text"), str):
            chunks.append(data["text"])
    return "\n\n".join(chunks)


def main():
    root = pathlib.Path(sys.argv[1]).expanduser()
    stamp = (root / "tasks-run_id").read_text().strip()
    con = sqlite3.connect(f"file:{root / 'opencode.db'}?mode=ro", uri=True)
    sessions = {
        title[len(f"eval-{stamp}-"):]: sid
        for sid, title in con.execute("select id, title from session_v2 where title like ?", (f"eval-{stamp}-%",))
    }
    rows = [json.loads(line) for line in (root / "tasks.jsonl").read_text().splitlines() if line.strip()]
    out_rows = []
    for row in rows:
        tasks = json.loads((HERE / "tasks.json").read_text())
        for extra in ("heldout-tasks.json", "calib-tasks.json", "pim-tasks.json", "review-tasks.json"):
            tasks.update(json.loads((HERE / extra).read_text()))
        if tasks[row["task"]]["checker"] != "review":
            out_rows.append(row)
            continue
        run_base = root / "runs" / stamp / row["run"]
        answer = run_base / "answer.txt"
        answer.write_text(answer_text(con, sessions[row["run"]]))
        proc = subprocess.run(
            [sys.executable, str(HERE / "checks/review_check.py"), row["task"], str(run_base / "repo"), str(answer)],
            text=True,
            capture_output=True,
        )
        new = dict(row)
        new["check_out_txt"] = row["check"]
        new["check"] = json.loads(proc.stdout.strip().splitlines()[-1])
        out_rows.append(new)
        old = (row["check"].get("checks") or row["check"])
        cur = (new["check"].get("checks") or new["check"])
        changed = [
            f["id"]
            for f, g in zip(old.get("findings", []), cur.get("findings", []))
            if f.get("found") != g.get("found") or f.get("evidenced") != g.get("evidenced")
        ]
        print(f"{row['run']:<22} recall {old.get('recall')}->{cur.get('recall')} ok {old.get('ok')}->{cur.get('ok')} changed={changed}")
    (root / "tasks-answer.jsonl").write_text("".join(json.dumps(r) + "\n" for r in out_rows))


if __name__ == "__main__":
    main()
