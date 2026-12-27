#!/usr/bin/env python3
"""Summarise the webfetch eval. Usage: summarise.py [EVAL_ROOT]."""

import json
import os
import re
import sqlite3
import statistics
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.expanduser(
    sys.argv[1] if len(sys.argv) > 1 else "~/.cache/opencode-webfetch-eval"
)
DB = os.path.expanduser("~/.local/share/opencode/opencode.db")
TASKS = {task["id"]: task for task in json.load(open(os.path.join(HERE, "tasks.json")))}
MARKER = "scrape (default)"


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


def final_answer(con, session_id, stamp, run, trial):
    rows = con.execute(
        "select data from session_message where session_id=? and type='assistant' order by seq",
        (session_id,),
    ).fetchall()
    answer = ""
    for row in rows:
        try:
            data = json.loads(row["data"])
        except Exception:
            continue
        for item in data.get("content") or []:
            if isinstance(item, dict) and item.get("type") == "text" and item.get("text"):
                answer = item["text"]
    if answer:
        return answer
    out_path = os.path.join(ROOT, "runs", stamp, f"{run}-{trial}", "out.txt")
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
            dict(
                session=session["id"] if session else None,
                webfetch=0,
                execute=0,
                tools_webfetch=0,
                execute_fetch=0,
                shell_web=0,
                read_pdf=0,
                out_chars=0,
                first=None,
                answer="",
                pass_check=False,
                missing=[],
            )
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
                name = data.get("name")
                state = data.get("state") or {}
                tool_input = state.get("input") or {}
                if name == "webfetch":
                    item["webfetch"] += 1
                    item["out_chars"] += len(tool_text(state))
                elif name == "execute":
                    item["execute"] += 1
                    code = tool_input.get("code") or ""
                    calls = (state.get("metadata") or {}).get("toolCalls") or []
                    seen_fetch = False
                    seen_webfetch = False
                    for call in calls:
                        tool_name = call.get("tool")
                        if tool_name == "webfetch" and call.get("status") == "completed":
                            item["tools_webfetch"] += 1
                            seen_webfetch = True
                        elif tool_name == "fetch":
                            item["execute_fetch"] += 1
                            seen_fetch = True
                    if not calls:
                        if "tools.webfetch" in code:
                            item["tools_webfetch"] += 1
                            seen_webfetch = True
                        if re.search(r"\bfetch\s*\(", code):
                            item["execute_fetch"] += 1
                            seen_fetch = True
                    if seen_webfetch:
                        item["out_chars"] += len(tool_text(state))
                elif name in ("shell", "bash"):
                    command = tool_input.get("command") or ""
                    if re.search(r"\b(firecrawl-local|curl|wget)\b", command):
                        item["shell_web"] += 1
                elif name == "read":
                    if "fixture.pdf" in str(tool_input.get("path") or ""):
                        item["read_pdf"] += 1
            first = con.execute(
                "select json_extract(data,'$.tokens.input')+coalesce(json_extract(data,'$.tokens.cache.read'),0) "
                "from session_message where session_id=? and json_extract(data,'$.tokens') is not null "
                "order by seq limit 1",
                (session["id"],),
            ).fetchone()
            item["first"] = first[0] if first else None
            answer = final_answer(
                con, session["id"], row["stamp"], row["run"], row["trial"]
            )
            item["answer"] = answer
            missing = [
                need
                for need in TASKS[row["task"]]["must"]
                if need.lower() not in answer.lower()
            ]
            item["missing"] = missing
            item["pass_check"] = len(missing) == 0
        proof = row.get("proof")
        desc = (proof or {}).get("description") or ""
        if proof is None:
            item["proof_ok"] = None
        elif row["condition"] == "tool":
            item["proof_ok"] = MARKER in desc
        else:
            item["proof_ok"] = bool(desc) and MARKER not in desc
        measured.append(item)

    conditions = []
    for item in measured:
        if item["condition"] not in conditions:
            conditions.append(item["condition"])
    for condition in conditions:
        for task_id in TASKS:
            group = [
                x
                for x in measured
                if x["condition"] == condition and x["task"] == task_id
            ]
            if not group:
                continue
            group.sort(key=lambda x: x["trial"])
            passes = [x["pass_check"] for x in group]
            print(
                f"{condition:7} {task_id:11} n={len(group)} pass={passes} "
                f"webfetch={[x['webfetch'] for x in group]} "
                f"tools_webfetch={[x['tools_webfetch'] for x in group]} "
                f"execute_fetch={[x['execute_fetch'] for x in group]} "
                f"shell_web={[x['shell_web'] for x in group]} "
                f"read_pdf={[x['read_pdf'] for x in group]} "
                f"out_chars={[x['out_chars'] for x in group]} "
                f"first={sorted({x['first'] for x in group if x['first']})} "
                f"secs={[x['secs'] for x in group]} rc={[x['rc'] for x in group]} "
                f"proof={[x['proof_ok'] for x in group]}"
            )
            for item in group:
                if not item["pass_check"]:
                    print(
                        f"{'':8} trial {item['trial']} missing={item['missing']} "
                        f"answer={item['answer'][:220]!r}"
                    )
            if any(x["proof_ok"] is not True for x in group):
                print(
                    f"{'':8} WARNING: condition proof failed for {condition}/{task_id}"
                )
    for task_id in TASKS:
        summary = {}
        for item in measured:
            if item["task"] != task_id:
                continue
            summary.setdefault(item["condition"], []).append(item)
        if len(summary) >= 2:
            parts = []
            for condition, group in summary.items():
                chars = [x["out_chars"] for x in group]
                secs = [x["secs"] for x in group]
                passes = sum(1 for x in group if x["pass_check"])
                parts.append(
                    f"{condition}: pass {passes}/{len(group)} "
                    f"median_chars={statistics.median(chars) if chars else 0} "
                    f"median_secs={statistics.median(secs) if secs else 0}"
                )
            print(f"summary {task_id:11} " + " | ".join(parts))


if __name__ == "__main__":
    main()
