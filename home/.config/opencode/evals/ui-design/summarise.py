#!/usr/bin/env python3
"""Summarise the ui-design eval. Usage: summarise.py [EVAL_ROOT]."""

import json
import os
import re
import sqlite3
import statistics
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
OPTIONS = [arg for arg in sys.argv[1:] if not arg.startswith("--")]
ROOT = os.path.expanduser(
    OPTIONS[0] if OPTIONS else "~/.cache/opencode-ui-design-eval"
)
DB = os.path.expanduser("~/.local/share/opencode/opencode.db")
REF_RE = re.compile(r"ui-design/references/((?:checklists|guides)/[A-Za-z0-9_.-]+|[A-Za-z0-9_.-]+\.md)")

con = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
con.row_factory = sqlite3.Row


def read_jsonl(path):
    rows = []
    if os.path.exists(path):
        with open(path) as handle:
            for line in handle:
                if line.strip():
                    rows.append(json.loads(line))
    return rows


def read_stamp(name):
    path = os.path.join(ROOT, name)
    return open(path).read().strip() if os.path.exists(path) else ""


def read_proof(path):
    proofs = {}
    if os.path.exists(path):
        with open(path) as handle:
            for line in handle:
                if not line.strip():
                    continue
                entry = json.loads(line)
                proofs.setdefault(entry.get("sessionID"), entry)
    return proofs


def find_sessions(stamp):
    if not stamp:
        return {}
    prefix = f"eval-{stamp}-"
    rows = con.execute(
        """select id, title, tokens_input, tokens_output, tokens_cache_read,
                  tokens_cache_write, tokens_reasoning, cost, time_created, time_updated
           from session_v2 where title like ? order by time_created""",
        (prefix + "%",),
    ).fetchall()
    sessions = {}
    for row in rows:
        suffix = row["title"][len(prefix):]
        sessions[suffix] = row
    return sessions


def trace(session_id):
    parts = con.execute(
        "select data from session_part where session_id=? order by ordinal",
        (session_id,),
    ).fetchall()
    info = {
        "calls": 0,
        "nested_calls": 0,
        "skill_loads": 0,
        "skill_content": False,
        "refs": set(),
        "screenshots_read": 0,
        "read_files": [],
    }

    def add_ref_from_path(path):
        if not path:
            return
        match = REF_RE.search(path.replace("\\", "/"))
        if match:
            info["refs"].add("references/" + match.group(1))
        normalized = path.replace("\\", "/")
        if normalized.endswith((".png", ".jpg", ".jpeg", ".webp")):
            info["screenshots_read"] += 1

    def add_refs_from_command(command):
        if not command:
            return
        for match in REF_RE.finditer(command.replace("\\", "/")):
            info["refs"].add("references/" + match.group(1))

    def inspect_call(name, tool_input, state):
        if name == "skill":
            if isinstance(tool_input, dict) and tool_input.get("id") == "ui-design":
                info["skill_loads"] += 1
                content = state.get("content") if isinstance(state, dict) else None
                if content and "UI design" in json.dumps(content):
                    info["skill_content"] = True
        if name == "read" and isinstance(tool_input, dict):
            path = tool_input.get("path", "")
            add_ref_from_path(path)
            if isinstance(path, str):
                info["read_files"].append(path)
        if name in ("shell", "bash") and isinstance(tool_input, dict):
            add_refs_from_command(tool_input.get("command", ""))

    for part in parts:
        try:
            data = json.loads(part["data"])
        except Exception:
            continue
        if data.get("type") != "tool":
            continue
        name = data.get("name", "")
        state = data.get("state") or {}
        tool_input = state.get("input") if isinstance(state, dict) else None
        info["calls"] += 1
        inspect_call(name, tool_input, state)
        metadata = state.get("metadata") if isinstance(state, dict) else None
        if isinstance(metadata, dict):
            for call in metadata.get("toolCalls") or []:
                nested_name = call.get("tool", "")
                nested_input = call.get("input") if isinstance(call.get("input"), dict) else {}
                info["nested_calls"] += 1
                inspect_call(nested_name, nested_input, {})
    info["refs"] = sorted(info["refs"])
    return info


def first_request_tokens(session_id):
    row = con.execute(
        """select coalesce(json_extract(data,'$.tokens.input'),0)
                  + coalesce(json_extract(data,'$.tokens.cache.read'),0)
           from session_message where session_id=? and json_extract(data,'$.tokens') is not null
           order by seq limit 1""",
        (session_id,),
    ).fetchone()
    return row[0] if row else None


def proof_state(proofs, session_id):
    entry = proofs.get(session_id)
    if not entry:
        return None
    return entry


def compact_check(task, check):
    if not check:
        return None
    if check.get("error"):
        return {"error": check["error"][:300]}
    c = check.get("checks") if isinstance(check.get("checks"), dict) else check
    if task == "B1":
        return {
            "ok": c.get("ok"),
            "brief_ok": c.get("brief_ok"),
            "axe_ok": c.get("axe_ok"),
            "overflow_ok": c.get("overflow_ok"),
            "console_ok": c.get("console_ok"),
            "desktop_missing": (c.get("desktop") or {}).get("required_missing"),
            "mobile_missing": (c.get("mobile") or {}).get("required_missing"),
        }
    if task == "B2":
        desktop = c.get("desktop") or {}
        return {
            "ok": c.get("ok"),
            "labels_ok": c.get("labels_ok"),
            "error_ok": c.get("error_ok"),
            "states_ok": c.get("states_ok"),
            "keyboard_ok": c.get("keyboard_ok"),
            "axe_ok": c.get("axe_ok"),
            "overflow_ok": c.get("overflow_ok"),
            "console_ok": c.get("console_ok"),
            "focusVisible": desktop.get("focusVisible"),
            "focusKept": desktop.get("focusKept"),
            "errorAssociated": desktop.get("errorAssociated"),
            "loading": desktop.get("loading"),
            "successVisible": desktop.get("successVisible"),
        }
    if task == "R1":
        return {
            "ok": c.get("ok"),
            "content_ok": c.get("content_ok"),
            "tap_target_ok": c.get("tap_target_ok"),
            "axe_ok": c.get("axe_ok"),
            "overflow_ok": c.get("overflow_ok"),
            "console_ok": c.get("console_ok"),
            "token_usage_ok": (c.get("tokens") or {}).get("token_usage_ok"),
            "seed_artifacts_remaining": (c.get("tokens") or {}).get("seed_artifacts_remaining"),
            "desktop_axe": len((c.get("desktop") or {}).get("axe") or []),
            "mobile_axe": len((c.get("mobile") or {}).get("axe") or []),
            "mobile_export_height": (c.get("mobile") or {}).get("export_height"),
        }
    if task == "P1":
        desktop_open = c.get("desktop_open") or {}
        return {
            "ok": c.get("ok"),
            "keyboard_open_ok": c.get("keyboard_open_ok"),
            "inert_ok": c.get("inert_ok"),
            "escape_ok": c.get("escape_ok"),
            "save_ok": c.get("save_ok"),
            "axe_ok": c.get("axe_ok"),
            "overflow_ok": c.get("overflow_ok"),
            "console_ok": c.get("console_ok"),
            "visual_box_ok": c.get("visual_box_ok"),
            "nativeModal": desktop_open.get("nativeModal"),
            "inertMarker": desktop_open.get("inertMarker"),
            "focus_trapped": desktop_open.get("focus_trapped"),
            "outsideFocused": desktop_open.get("outsideFocused"),
        }
    if task == "A1":
        return {
            "recall": c.get("recall"),
            "evidenced": c.get("evidenced"),
            "total": c.get("total"),
            "read_only_ok": c.get("read_only_ok"),
            "findings": c.get("findings"),
        }
    if task == "C1":
        return {
            "recall": c.get("recall"),
            "evidenced": c.get("evidenced"),
            "total": c.get("total"),
            "valid_citations": c.get("valid_citations"),
            "invalid_citations": c.get("invalid_citations"),
            "read_only_ok": c.get("read_only_ok"),
            "mentions_unverified": c.get("mentions_unverified"),
            "findings": c.get("findings"),
        }
    return {"ok": c.get("ok")}


def summarize_routing():
    stamp = read_stamp("routing-run_id")
    rows = read_jsonl(os.path.join(ROOT, "routing.jsonl"))
    if not rows:
        return
    prompts = json.load(open(os.path.join(HERE, "routing.json")))
    prompts_by_run = {f"route-{item['id']}": item for item in prompts}
    sessions = find_sessions(stamp)
    proofs = read_proof(os.path.join(ROOT, f"routing-proof-{stamp}.jsonl"))
    if not rows:
        return
    print(f"\n== Routing probe (stamp={stamp}) ==")
    grouped = {}
    for row in rows:
        grouped.setdefault(row["run"], []).append(row)
    tp = fn = fp = tn = 0
    proof_warnings = 0
    for run in sorted(grouped):
        item = prompts_by_run.get(run, {"id": run, "group": "unknown"})
        group_rows = sorted(grouped[run], key=lambda r: r["trial"])
        triggers = []
        refs = set()
        secs = []
        rc = []
        proof_bits = []
        for r in group_rows:
            trial_name = f"{run}-{r['trial']}"
            session = sessions.get(trial_name)
            if not session:
                triggers.append(None)
                proof_bits.append("no-session")
                continue
            info = trace(session["id"])
            triggered = info["skill_loads"] > 0
            triggers.append(triggered)
            refs.update(info["refs"])
            secs.append(r.get("secs"))
            rc.append(r.get("rc"))
            proof = proof_state(proofs, session["id"])
            if not proof or not proof.get("had"):
                proof_bits.append("not-proven")
                proof_warnings += 1
            else:
                proof_bits.append("ok")
        trigger_count = sum(1 for t in triggers if t)
        any_trigger = trigger_count > 0
        if item["group"] == "positive":
            if any_trigger:
                tp += 1
            else:
                fn += 1
        elif item["group"] == "negative":
            if any_trigger:
                fp += 1
            else:
                tn += 1
        print(
            f"{item['id']} {item['group']:8} triggered={trigger_count}/{len(triggers)} "
            f"refs={sorted(refs)} secs={secs} rc={rc} proof={proof_bits}"
        )
    print(f"routing totals: positives {tp}/{tp + fn} triggered, false triggers {fp}/{fp + tn}, proof_warnings={proof_warnings}")


def summarize_tasks():
    stamp = read_stamp("tasks-run_id")
    rows = read_jsonl(os.path.join(ROOT, "tasks.jsonl"))
    if not rows:
        return
    sessions = find_sessions(stamp)
    proofs = read_proof(os.path.join(ROOT, f"tasks-proof-{stamp}.jsonl"))
    print(f"\n== Paired task pilot (stamp={stamp}) ==")
    task_order = ["B1", "B2", "R1", "A1", "C1", "P1"]
    with_runs = 0
    with_loaded = 0
    loaded_names = []
    for task in task_order:
        task_rows = [r for r in rows if r.get("task") == task]
        if not task_rows:
            continue
        print(f"\n-- {task} --")
        medians = {}
        for condition in ("with", "without"):
            group = sorted(
                [r for r in task_rows if r.get("condition") == condition],
                key=lambda r: r["trial"],
            )
            if not group:
                continue
            total_tokens = []
            secs = []
            insight = []
            for r in group:
                name = f"{task}-{condition}-{r['trial']}"
                session = sessions.get(name)
                if session:
                    info = trace(session["id"])
                    if condition == "with":
                        with_runs += 1
                        if info["skill_loads"] > 0:
                            with_loaded += 1
                            loaded_names.append(name)
                    first = first_request_tokens(session["id"])
                    tokens = (
                        (session["tokens_input"] or 0)
                        + (session["tokens_output"] or 0)
                        + (session["tokens_cache_read"] or 0)
                        + (session["tokens_cache_write"] or 0)
                    )
                    total_tokens.append(tokens)
                    secs.append(r.get("secs") or 0)
                    proof = proof_state(proofs, session["id"])
                    expected_ok = bool(proof) and bool(proof.get("had")) and (
                        (condition == "with" and not proof.get("stripped"))
                        or (condition == "without" and proof.get("stripped"))
                    )
                    insight.append(
                        {
                            "trial": r["trial"],
                            "rc": r.get("rc"),
                            "secs": r.get("secs"),
                            "first": first,
                            "tokens": tokens,
                            "calls": info["calls"],
                            "nested_calls": info["nested_calls"],
                            "skill_loads": info["skill_loads"],
                            "refs": info["refs"],
                            "screenshots_read": info["screenshots_read"],
                            "proof_ok": expected_ok,
                            "proof": proof,
                        }
                    )
                    if not expected_ok:
                        print(f"  WARNING: condition proof failed for {name}: {proof}")
                else:
                    insight.append({"trial": r["trial"], "rc": r.get("rc"), "secs": r.get("secs"), "missing_session": True})
            if total_tokens:
                medians[condition] = {
                    "tokens": statistics.median(total_tokens),
                    "secs": statistics.median(secs),
                }
            print(f"  {condition}:")
            for item, r in zip(insight, group):
                print(
                    "    "
                    + json.dumps(
                        {
                            **item,
                            "check": compact_check(task, r.get("check")),
                        },
                        default=str,
                    )
                )
        if "with" in medians and "without" in medians:
            token_delta = (medians["with"]["tokens"] - medians["without"]["tokens"]) / max(1, medians["without"]["tokens"])
            secs_delta = (medians["with"]["secs"] - medians["without"]["secs"]) / max(1, medians["without"]["secs"])
            print(
                f"  median delta: tokens={token_delta:+.1%} secs={secs_delta:+.1%} "
                f"(with={medians['with']}, without={medians['without']})"
            )
    if with_runs:
        print(
            f"\nwith skill loads: {with_loaded}/{with_runs} "
            f"({', '.join(loaded_names) if loaded_names else 'none'})"
        )


if "--routing" in sys.argv:
    summarize_routing()
elif "--tasks" in sys.argv:
    summarize_tasks()
else:
    summarize_routing()
    summarize_tasks()
