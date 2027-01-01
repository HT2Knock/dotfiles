#!/usr/bin/env python3
"""Summarise the handoff budget eval. Usage: summarise.py [EVAL_ROOT]."""

import json
import os
import re
import sqlite3
import statistics
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.expanduser(
    sys.argv[1] if len(sys.argv) > 1 else "~/.cache/opencode-handoff-budget-eval"
)
DB = os.path.expanduser("~/.local/share/opencode/opencode.db")
TASKS = {task["id"]: task for task in json.load(open(os.path.join(HERE, "tasks.json")))}
BOUNDED_MARKER = "bounded view by default"
BOUNDED_OUTPUT = "[Bounded read:"


def tool_text(state):
    chunks = []
    content = state.get("content")
    if isinstance(content, list):
        for item in content:
            if isinstance(item, dict) and isinstance(item.get("text"), str):
                chunks.append(item["text"])
    if isinstance(state.get("output"), str):
        chunks.append(state["output"])
    return "\n".join(chunks)


def note_sections(path):
    content = open(path).read()
    match = re.match(r"^---\n.*?\n---\n?(.*)$", content, re.S)
    body = match.group(1) if match else content
    sections = {}
    name = None
    lines = []
    fenced = False
    for line in body.split("\n"):
        if re.match(r"^\s*(```|~~~)", line):
            fenced = not fenced
        heading = None if fenced else re.match(r"^##\s+(.+?)\s*$", line)
        if heading:
            if name is not None:
                sections[name] = "\n".join(lines).strip()
            name = heading.group(1)
            lines = []
        elif name is not None:
            lines.append(line)
    if name is not None:
        sections[name] = "\n".join(lines).strip()
    return content, sections


def final_answer(con, session_id, row):
    answer = ""
    for part in con.execute(
        "select data from session_part where session_id=? order by ordinal",
        (session_id,),
    ):
        try:
            data = json.loads(part["data"])
        except Exception:
            continue
        if data.get("type") == "text" and data.get("text"):
            answer = data["text"]
    if answer:
        return answer
    out_path = os.path.join(ROOT, "runs", row["stamp"], f"{row['run']}-{row['trial']}", "out.txt")
    if os.path.exists(out_path):
        return open(out_path).read()
    return ""


def main():
    con = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
    con.row_factory = sqlite3.Row
    results_path = os.path.join(ROOT, "results.jsonl")
    rows = []
    if os.path.exists(results_path):
        for line in open(results_path):
            if line.strip():
                rows.append(json.loads(line))
    measured = []
    for row in rows:
        session = con.execute(
            "select id from session_v2 where title=? order by time_created limit 1",
            (row["title"],),
        ).fetchone()
        item = dict(row)
        item.update(
            read_calls=0,
            read_chars=0,
            followup_reads=0,
            full_reads=0,
            bounded_outputs=0,
            write_calls=0,
            warnings=0,
            first=None,
            total_input=None,
            pass_check=False,
            missing=[],
            answer="",
        )
        if session:
            for part in con.execute(
                "select data from session_part where session_id=? order by ordinal",
                (session["id"],),
            ):
                try:
                    data = json.loads(part["data"])
                except Exception:
                    continue
                if data.get("type") != "tool":
                    continue
                if data.get("name") != "handoff":
                    continue
                state = data.get("state") or {}
                tool_input = state.get("input") or {}
                action = tool_input.get("action")
                if action == "write":
                    item["write_calls"] += 1
                    if "Large section warning" in tool_text(state):
                        item["warnings"] += 1
                if action != "read":
                    continue
                item["read_calls"] += 1
                if any(key in tool_input for key in ("section", "offset", "limit")):
                    item["followup_reads"] += 1
                if tool_input.get("full") is True:
                    item["full_reads"] += 1
                text = tool_text(state)
                item["read_chars"] += len(text)
                if BOUNDED_OUTPUT in text:
                    item["bounded_outputs"] += 1
            first = con.execute(
                "select json_extract(data,'$.tokens.input')+coalesce(json_extract(data,'$.tokens.cache.read'),0) "
                "from session_message where session_id=? and json_extract(data,'$.tokens') is not null "
                "order by seq limit 1",
                (session["id"],),
            ).fetchone()
            item["first"] = first[0] if first else None
            total = con.execute(
                "select sum(json_extract(data,'$.tokens.input')+coalesce(json_extract(data,'$.tokens.cache.read'),0)) "
                "from session_message where session_id=? and json_extract(data,'$.tokens') is not null",
                (session["id"],),
            ).fetchone()
            item["total_input"] = total[0] if total else None
            answer = final_answer(con, session["id"], row)
            item["answer"] = answer
            task = TASKS[row["task"]]
            missing = [
                need
                for need in task["must"]
                if need.lower() not in answer.lower()
            ]
            if task.get("note_must") or task.get("max_section_chars") or task.get("section_must"):
                note_path = os.path.join(
                    ROOT, "runs", row["stamp"], f"{row['run']}-{row['trial']}", "final-note.md"
                )
                if not os.path.exists(note_path):
                    missing.append("final-note.md")
                else:
                    content, sections = note_sections(note_path)
                    for need in task.get("note_must", []):
                        if need.lower() not in content.lower():
                            missing.append(f"note:{need}")
                    for section_name, needs in task.get("section_must", {}).items():
                        text = sections.get(section_name)
                        if text is None:
                            missing.append(f"section:{section_name}")
                            continue
                        for need in needs:
                            if need.lower() not in text.lower():
                                missing.append(f"{section_name}:{need}")
                    for name, limit in task.get("max_section_chars", {}).items():
                        text = sections.get(name)
                        if text is None:
                            missing.append(f"section:{name}")
                        elif len(text) > limit:
                            missing.append(f"{name}:{len(text)}>{limit}")
            item["missing"] = missing
            item["pass_check"] = len(missing) == 0
        proof = row.get("proof") or {}
        desc = proof.get("description") or ""
        inputs = set(proof.get("inputs") or [])
        has_new_inputs = {"section", "offset", "limit", "full"} <= inputs
        if row["condition"] == "full":
            item["proof_ok"] = bool(desc) and BOUNDED_MARKER not in desc and "section" not in inputs
        else:
            item["proof_ok"] = BOUNDED_MARKER in desc and has_new_inputs
        measured.append(item)

    conditions = []
    for item in measured:
        if item["condition"] not in conditions:
            conditions.append(item["condition"])
    for condition in ("full", "bounded-prior", "write-prior", "decision-prior", "bounded"):
        if condition not in conditions:
            continue
        for task_id in TASKS:
            group = [x for x in measured if x["condition"] == condition and x["task"] == task_id]
            if not group:
                continue
            group.sort(key=lambda x: x["trial"])
            print(
                f"{condition:14} {task_id:18} n={len(group)} "
                f"pass={[x['pass_check'] for x in group]} "
                f"reads={[x['read_calls'] for x in group]} "
                f"followups={[x['followup_reads'] for x in group]} "
                f"full_reads={[x['full_reads'] for x in group]} "
                f"read_chars={[x['read_chars'] for x in group]} "
                f"bounded_outputs={[x['bounded_outputs'] for x in group]} "
                f"writes={[x['write_calls'] for x in group]} "
                f"warnings={[x['warnings'] for x in group]} "
                f"first={sorted({x['first'] for x in group if x['first']})} "
                f"total_input={[x['total_input'] for x in group]} "
                f"secs={[x['secs'] for x in group]} rc={[x['rc'] for x in group]} "
                f"proof={[x['proof_ok'] for x in group]}"
            )
            for item in group:
                if not item["pass_check"]:
                    print(f"{'':9} trial {item['trial']} missing={item['missing']} answer={item['answer'][:220]!r}")
            if any(x["proof_ok"] is not True for x in group):
                print(f"{'':9} WARNING: condition proof failed for {condition}/{task_id}")
            if condition == "full":
                bad = [x for x in group if x["bounded_outputs"] > 0]
            elif TASKS[task_id].get("expect_bounded", True):
                bad = [x for x in group if x["bounded_outputs"] == 0 and x["full_reads"] == 0]
            else:
                bad = []
            if bad:
                print(f"{'':9} WARNING: bounded output marker missing or unexpected for {condition}/{task_id}")
    for task_id in TASKS:
        summary = {}
        for item in measured:
            if item["task"] != task_id:
                continue
            summary.setdefault(item["condition"], []).append(item)
        if len(summary) >= 2:
            parts = []
            for condition in ("full", "bounded-prior", "write-prior", "decision-prior", "bounded"):
                group = summary.get(condition)
                if not group:
                    continue
                chars = [x["read_chars"] for x in group]
                passes = sum(1 for x in group if x["pass_check"])
                parts.append(
                    f"{condition}: pass {passes}/{len(group)} "
                    f"median_read_chars={statistics.median(chars) if chars else 0}"
                )
            print(f"summary {task_id:18} " + " | ".join(parts))


if __name__ == "__main__":
    main()
