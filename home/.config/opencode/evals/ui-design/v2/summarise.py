#!/usr/bin/env python3
"""Summarise ui-design v2 runs from the isolated eval session store."""

import json
import os
import pathlib
import re
import sqlite3
import statistics
import sys

ROOT = pathlib.Path(os.path.expanduser(sys.argv[1] if len(sys.argv) > 1 else "~/.cache/opencode-ui-design-eval/v2/calibrate"))
DB = ROOT / "opencode.db"
SKILLS = ["ui-design", "checklist-design", "web-design-guidelines", "modern-web-guidance", "impeccable", "ui-ux-pro-max"]
REF_RE = re.compile(
    r"skills/(ui-design|checklist-design|web-design-guidelines|modern-web-guidance|impeccable|ui-ux-pro-max)/([A-Za-z0-9_./-]+\.(?:md|ts|tsx|js|json|csv|py))"
)


def read_jsonl(path):
    rows = []
    if path.exists():
        for line in path.read_text().splitlines():
            if line.strip():
                rows.append(json.loads(line))
    return rows


def read_proof(path):
    proofs = {}
    if path.exists():
        for line in path.read_text().splitlines():
            if not line.strip():
                continue
            entry = json.loads(line)
            proofs.setdefault(entry.get("sessionID"), entry)
    return proofs


def load_meta():
    stamp_file = ROOT / "tasks-run_id"
    if not stamp_file.exists():
        return None
    stamp = stamp_file.read_text().strip()
    meta_path = ROOT / f"meta-{stamp}.json"
    if meta_path.exists():
        meta = json.loads(meta_path.read_text())
    else:
        meta = {}
    meta["stamp"] = stamp
    return meta


def get_trace(con, session_id):
    info = {
        "calls": 0,
        "nested_calls": 0,
        "skill_loads": {skill: 0 for skill in SKILLS},
        "refs": set(),
        "screenshots_read": 0,
    }

    def inspect(name, tool_input):
        if name == "skill" and isinstance(tool_input, dict):
            skill = tool_input.get("id")
            if skill in info["skill_loads"]:
                info["skill_loads"][skill] += 1
        if name == "read" and isinstance(tool_input, dict):
            path = str(tool_input.get("path", "")).replace("\\", "/")
            for match in REF_RE.finditer(path):
                info["refs"].add(f"{match.group(1)}/{match.group(2)}")
            if path.endswith((".png", ".jpg", ".jpeg", ".webp")):
                info["screenshots_read"] += 1
        if name in ("shell", "bash") and isinstance(tool_input, dict):
            command = str(tool_input.get("command", "")).replace("\\", "/")
            for match in REF_RE.finditer(command):
                info["refs"].add(f"{match.group(1)}/{match.group(2)}")

    rows = con.execute(
        "select data from session_part where session_id=? order by ordinal", (session_id,)
    ).fetchall()
    for (data_text,) in rows:
        try:
            data = json.loads(data_text)
        except Exception:
            continue
        if data.get("type") != "tool":
            continue
        name = data.get("name", "")
        state = data.get("state") or {}
        tool_input = state.get("input") if isinstance(state, dict) else None
        info["calls"] += 1
        inspect(name, tool_input)
        metadata = state.get("metadata") if isinstance(state, dict) else None
        if isinstance(metadata, dict):
            for call in metadata.get("toolCalls") or []:
                nested_name = call.get("tool", "")
                nested_input = call.get("input") if isinstance(call.get("input"), dict) else {}
                info["nested_calls"] += 1
                inspect(nested_name, nested_input)
    info["refs"] = sorted(info["refs"])
    return info


def tokens_of(session):
    uncached_input = session["tokens_input"] or 0
    output = (session["tokens_output"] or 0) + (session["tokens_reasoning"] or 0)
    cache_read = session["tokens_cache_read"] or 0
    cache_write = session["tokens_cache_write"] or 0
    non_cached = uncached_input + output + cache_write
    return {
        "uncached_input": uncached_input,
        "output": output,
        "cache_write": cache_write,
        "non_cached": non_cached,
        "cache_read": cache_read,
        "total": non_cached + cache_read,
    }


def compact_check(task, check):
    if not check:
        return None
    if check.get("error"):
        return {"error": check["error"][:300]}
    checks = check.get("checks") if isinstance(check.get("checks"), dict) else check
    if "typecheck_ok" in checks and "counts" in checks:
        return {
            "ok": checks.get("ok"),
            "typecheck_ok": checks.get("typecheck_ok"),
            "total": checks.get("total"),
            "counts": checks.get("counts"),
        }
    if "recall" in checks:
        return {
            "ok": checks.get("ok"),
            "recall": checks.get("recall"),
            "evidenced": checks.get("evidenced"),
            "total": checks.get("total"),
            "read_only_ok": checks.get("read_only_ok"),
            "findings": [
                {"id": f.get("id"), "found": f.get("found"), "evidenced": f.get("evidenced")}
                for f in checks.get("findings", [])
            ],
        }
    failed = []
    for key, value in checks.items():
        if key in ("ok", "consoleErrors", "screenshot", "measurements", "tests", "field", "server_alert"):
            continue
        if value is False:
            failed.append(key)
    out = {"ok": checks.get("ok"), "failed": failed}
    if task == "C4":
        for view in ("phone390", "phone320"):
            if isinstance(checks.get(view), dict):
                v = checks[view]
                out[view] = {
                    "form_height": round((v.get("form_box") or {}).get("height") or 0),
                    "record_y": round((v.get("record_box") or {}).get("y") or 0),
                    "compact": v.get("compact"),
                    "record_visible": v.get("record_visible"),
                    "filters_usable": v.get("filters_usable"),
                    "tap_ok": v.get("tap_ok"),
                    "overflow_ok": v.get("overflow_ok"),
                }
    if task == "C5":
        out["min_ratio"] = checks.get("min_ratio")
    if task == "C3":
        out["field_ok"] = checks.get("field_association_ok")
        out["server_ok"] = checks.get("server_error_ok")
        out["server_alert"] = checks.get("server_alert")
    if task == "C2":
        for key in ("alert_visible", "status_focused", "alert_focused", "link_visible", "reopen_input_focused", "reopen_input_prefilled"):
            out[key] = checks.get(key)
    return out


def main():
    meta = load_meta()
    rows = read_jsonl(ROOT / "tasks.jsonl")
    if not meta or not rows or not DB.exists():
        print(f"no data in {ROOT}")
        return
    stamp = meta["stamp"]
    expected_skills = meta.get("expected_skills", {})
    proofs = read_proof(ROOT / f"proof-{stamp}.jsonl")
    con = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
    con.row_factory = sqlite3.Row
    prefix = f"eval-{stamp}-"
    sessions = {}
    for row in con.execute(
        """select id, title, tokens_input, tokens_output, tokens_reasoning,
                  tokens_cache_read, tokens_cache_write, time_created
           from session_v2 where title like ? order by time_created""",
        (prefix + "%",),
    ):
        sessions[row["title"][len(prefix):]] = row

    task_order = [t for t in meta.get("tasks", []) if any(r["task"] == t for r in rows)]
    arms = meta.get("arms", ["none"])
    print(f"== ui-design v2 tasks (stamp={stamp}, root={ROOT}) ==")
    print(f"model={meta.get('model')} arms={arms} expected_skills={expected_skills}")

    proof_warnings = []
    insights = {}
    for task in task_order:
        print(f"\n-- {task} --")
        for arm in arms:
            group = sorted(
                [r for r in rows if r.get("task") == task and r.get("arm") == arm],
                key=lambda r: r["trial"],
            )
            if not group:
                continue
            print(f"  arm={arm}")
            for row in group:
                name = f"{task}-{arm}-{row['trial']}"
                session = sessions.get(name)
                proof = proofs.get(session["id"]) if session else None
                tokens = tokens_of(session) if session else None
                trace = get_trace(con, session["id"]) if session else None
                expected = sorted(expected_skills.get(arm, []))
                found = sorted((proof or {}).get("ui_skills_found", []))
                removed = set((proof or {}).get("session_tools_removed", []))
                left = (proof or {}).get("session_tools_left", [])
                proof_ok = bool(
                    proof
                    and found == expected
                    and not left
                    and {"opencode_session_search", "opencode_session_read"} <= removed
                )
                if not proof_ok:
                    proof_warnings.append(name)
                loaded = 0
                if trace:
                    loaded = sum(trace["skill_loads"].get(s, 0) for s in found)
                item = {
                    "trial": row["trial"],
                    "rc": row.get("rc"),
                    "secs": row.get("secs"),
                    "tokens": tokens,
                    "loaded": loaded,
                    "skill_loads": trace["skill_loads"] if trace else None,
                    "refs": trace["refs"] if trace else None,
                    "screenshots_read": trace["screenshots_read"] if trace else None,
                    "calls": trace["calls"] if trace else None,
                    "proof_ok": proof_ok,
                    "proof": {
                        "skills": found,
                        "removed": sorted(removed),
                        "left": left,
                        "pointer_stripped": (proof or {}).get("pointer_stripped"),
                    }
                    if proof
                    else None,
                    "check": compact_check(task, row.get("check")),
                }
                print("    " + json.dumps(item, default=str))
                insights[(task, arm, row["trial"])] = {
                    "row": row,
                    "tokens": tokens,
                    "trace": trace,
                    "loaded": loaded,
                    "proof_ok": proof_ok,
                    "expected": expected,
                }

    print("\n== per-arm task table ==")
    print("task arm pass trials loaded median_non_cached median_total median_cache_read median_secs")
    noise_pairs = []
    outcome_disagree = 0
    outcome_pairs = 0
    for task in task_order:
        for arm in arms:
            items = [
                insights[(task, arm, r["trial"])]
                for r in rows
                if r.get("task") == task and r.get("arm") == arm and (task, arm, r["trial"]) in insights
            ]
            if not items:
                continue
            passes = sum(
                1
                for item in items
                if (((item["row"].get("check") or {}).get("checks") or item["row"].get("check")) or {}).get("ok")
            )
            loaded = sum(1 for item in items if item["loaded"] > 0)
            non_cached = [item["tokens"]["non_cached"] for item in items if item["tokens"]]
            totals = [item["tokens"]["total"] for item in items if item["tokens"]]
            cache_reads = [item["tokens"]["cache_read"] for item in items if item["tokens"]]
            secs = [item["row"].get("secs") or 0 for item in items]
            med = lambda values: int(statistics.median(values)) if values else 0
            print(
                f"{task} {arm} {passes}/{len(items)} {loaded}/{len(items)} "
                f"{med(non_cached)} {med(totals)} {med(cache_reads)} {med(secs)}"
            )
            for i in range(len(items)):
                for j in range(i + 1, len(items)):
                    a, b = items[i], items[j]
                    if a["tokens"] and b["tokens"]:
                        for key in ("non_cached", "total"):
                            va, vb = a["tokens"][key], b["tokens"][key]
                            denom = max(1, (va + vb) / 2)
                            noise_pairs.append((key, abs(va - vb) / denom))
                    sa, sb = a["row"].get("secs") or 0, b["row"].get("secs") or 0
                    denom = max(1, (sa + sb) / 2)
                    noise_pairs.append(("secs", abs(sa - sb) / denom))
                    oka = (((a["row"].get("check") or {}).get("checks") or a["row"].get("check")) or {}).get("ok")
                    okb = (((b["row"].get("check") or {}).get("checks") or b["row"].get("check")) or {}).get("ok")
                    outcome_pairs += 1
                    if bool(oka) != bool(okb):
                        outcome_disagree += 1

    print("\n== A/A noise floor (same task, same arm, repeated trials) ==")
    for key in ("non_cached", "total", "secs"):
        values = [v for k, v in noise_pairs if k == key]
        if values:
            print(
                f"{key}: pairs={len(values)} median_abs_delta={statistics.median(values):.1%} "
                f"max={max(values):.1%}"
            )
    print(f"outcome disagreement: {outcome_disagree}/{outcome_pairs} pairs")

    print("\n== condition proof ==")
    print(f"proof_warnings={len(proof_warnings)} {proof_warnings}")


if __name__ == "__main__":
    main()
