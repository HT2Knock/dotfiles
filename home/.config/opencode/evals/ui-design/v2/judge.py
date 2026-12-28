#!/usr/bin/env python3
"""Blind pairwise judging for build mode screenshots."""

import concurrent.futures
import itertools
import json
import os
import pathlib
import random
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import uuid

HERE = pathlib.Path(__file__).resolve().parent
LIVE_CONFIG = pathlib.Path.home() / ".config/opencode"
JUDGE_MODEL = os.environ.get("EVAL_JUDGE_MODEL", "github-copilot/claude-sonnet-5.6")
MAX_PAIRS = 9
SEED = int(os.environ.get("EVAL_JUDGE_SEED", "20261228"))
MODEL_TIMEOUT = int(os.environ.get("EVAL_JUDGE_TIMEOUT", "300"))
ANSI_RE = re.compile(r"\x1b\[[0-9;?]*[ -/]*[@-~]")

PROMPT = """Compare two candidate interface builds for the same product task. The four attached images are full-page screenshots.
Image 1: candidate A desktop (1280 px wide).
Image 2: candidate A mobile (375 px wide).
Image 3: candidate B desktop (1280 px wide).
Image 4: candidate B mobile (375 px wide).

Judge the two candidates on these criteria only:
- clear primary action and hierarchy
- fit with the rest of the product
- clutter
- layout at both widths

Use the desktop and mobile screenshots for each candidate. Reply with exactly two lines:
VERDICT: A
REASON: <one short line>
VERDICT must be A, B, or TIE. Use TIE when the candidates are about equal."""


def prepare_env(base_dir):
    base_dir = pathlib.Path(base_dir)
    base_dir.mkdir(parents=True, exist_ok=True)
    db = base_dir / "opencode.db"
    if not db.exists():
        subprocess.run(
            [sys.executable, str(HERE / "init_db.py"), str(db)],
            check=True,
            text=True,
            capture_output=True,
        )
    config = base_dir / "config"
    if not config.exists():
        config.mkdir(parents=True)
        for entry in sorted(LIVE_CONFIG.iterdir()):
            name = entry.name
            if name in ("opencode.jsonc", "plugins", "skills", "evals"):
                continue
            os.symlink(entry, config / name)
        shutil.copy2(LIVE_CONFIG / "opencode.jsonc", config / "opencode.jsonc")
    return {"db": str(db), "config": str(config)}


def clean(text):
    return ANSI_RE.sub("", text).replace("\r", "")


def parse_verdict(text):
    match = re.search(r"VERDICT\s*:\s*\**\s*(A|B|TIE)\b", text, re.I)
    verdict = match.group(1).upper() if match else None
    reason_match = re.search(r"REASON\s*:\s*\**\s*(.+)", text, re.I)
    reason = reason_match.group(1).strip() if reason_match else ""
    if not reason:
        for line in text.splitlines():
            stripped = line.strip().strip("*").strip()
            if stripped and not stripped.lower().startswith("verdict"):
                reason = stripped[:300]
                break
    return verdict, reason[:300]


def call_judge(images, env_info, title, model=JUDGE_MODEL, timeout=MODEL_TIMEOUT, retry_note=""):
    work = pathlib.Path(tempfile.mkdtemp(prefix="judge-"))
    try:
        paths = []
        for index, source in enumerate(images, 1):
            target = work / f"image-{index}.png"
            shutil.copyfile(source, target)
            paths.append(str(target))
        args = [
            "opencode",
            "run",
            "--standalone",
            "--archived",
            "--title",
            title,
            "-m",
            model,
        ]
        for path in paths:
            args.extend(["-f", path])
        prompt = PROMPT + (f"\n\n{retry_note}" if retry_note else "")
        args.append(prompt)
        env = os.environ.copy()
        env["OPENCODE_DB"] = env_info["db"]
        env["OPENCODE_CONFIG_DIR"] = env_info["config"]
        try:
            proc = subprocess.run(
                args,
                cwd=work,
                env=env,
                text=True,
                capture_output=True,
                timeout=timeout,
            )
            output = clean((proc.stdout or "") + "\n" + (proc.stderr or ""))
            verdict, reason = parse_verdict(output)
            return {
                "verdict": verdict,
                "reason": reason,
                "rc": proc.returncode,
                "raw_tail": output[-500:],
            }
        except subprocess.TimeoutExpired:
            return {"verdict": None, "reason": f"timeout after {timeout}s", "rc": 124, "raw_tail": ""}
    finally:
        shutil.rmtree(work, ignore_errors=True)


def judge_pair_images(images_a, images_b, base_dir, env_info, tag, model=JUDGE_MODEL, title=None):
    title_base = title or f"judge-build-{uuid.uuid4().hex[:10]}"
    a_desktop, a_mobile = images_a
    b_desktop, b_mobile = images_b

    def ask_in_order(order_images, order_tag):
        for attempt in range(2):
            note = ""
            if attempt:
                note = "Your previous reply did not follow the format. Reply with exactly two lines: VERDICT: A|B|TIE and REASON: <one short line>."
            result = call_judge(
                order_images,
                env_info,
                f"{title_base}-{order_tag}-{attempt}",
                model=model,
                retry_note=note,
            )
            if result.get("verdict"):
                return result
        return result

    first = ask_in_order([a_desktop, a_mobile, b_desktop, b_mobile], "o1")
    second = ask_in_order([b_desktop, b_mobile, a_desktop, a_mobile], "o2")
    v1 = first.get("verdict")
    v2 = second.get("verdict")
    mapped1 = v1 if v1 in ("A", "B") else "TIE"
    mapped2 = {"A": "B", "B": "A"}.get(v2, "TIE")
    if mapped1 == mapped2 and mapped1 in ("A", "B"):
        result = mapped1
    else:
        result = "tie"
    base_dir = pathlib.Path(base_dir)
    (base_dir / "work").mkdir(parents=True, exist_ok=True)
    record = {
        "tag": tag,
        "images_a": [str(a_desktop), str(a_mobile)],
        "images_b": [str(b_desktop), str(b_mobile)],
        "order1": {"verdict": v1, "reason": first.get("reason"), "mapped": mapped1},
        "order2": {"verdict": v2, "reason": second.get("reason"), "mapped": mapped2},
        "result": result,
    }
    with (base_dir / "work" / f"{tag}.json").open("w") as handle:
        json.dump(record, handle, indent=2)
    return record


def read_rows(path):
    rows = []
    if path.exists():
        for line in path.read_text().splitlines():
            if line.strip():
                rows.append(json.loads(line))
    return rows


def run_dir_for(root, run_name):
    stamp_file = root / "tasks-run-id"
    candidates = []
    if stamp_file.exists():
        candidates.append(root / "runs" / stamp_file.read_text().strip() / run_name)
    candidates.extend(sorted((root / "runs").glob(f"*/{run_name}"))[::-1])
    for candidate in candidates:
        if (candidate / "shots" / "desktop.png").exists() and (
            candidate / "shots" / "mobile.png"
        ).exists():
            return candidate
    return None


def pair_rows_for_task(rows, seed):
    by_arm = {}
    for row in rows:
        by_arm.setdefault(row["arm"], []).append(row)
    for arm in by_arm:
        by_arm[arm].sort(key=lambda r: (r.get("trial", 0), r.get("run", "")))
    pairs = []
    arms = sorted(by_arm)
    for arm_a, arm_b in itertools.combinations(arms, 2):
        combos = [(ra, rb) for ra in by_arm[arm_a] for rb in by_arm[arm_b]]
        if len(combos) > MAX_PAIRS:
            rng = random.Random(f"{seed}:{arm_a}:{arm_b}")
            combos = rng.sample(combos, MAX_PAIRS)
        for row_a, row_b in combos:
            pairs.append((arm_a, arm_b, row_a, row_b))
    return pairs


def judge_root(root, seed=SEED, workers=None):
    root = pathlib.Path(os.path.expanduser(str(root)))
    rows = read_rows(root / "tasks.jsonl")
    if not rows:
        raise SystemExit(f"no tasks.jsonl rows in {root}")
    env_info = prepare_env(root / "judge")
    judge_file = root / "judge.jsonl"
    existing = {}
    for row in read_rows(judge_file):
        key = (row["task"], row["runA"], row["runB"])
        existing[key] = row

    order = []
    tasks = {}
    for row in rows:
        task = row["task"]
        if task not in tasks:
            tasks[task] = []
            order.append(task)
        if "error" in (row.get("check") or {}):
            continue
        if run_dir_for(root, row["run"]) is None:
            continue
        tasks[task].append(row)

    jobs = []
    for task in order:
        task_rows = tasks.get(task) or []
        if len({r["arm"] for r in task_rows}) < 2:
            continue
        for arm_a, arm_b, row_a, row_b in pair_rows_for_task(task_rows, seed):
            key = (task, row_a["run"], row_b["run"])
            if key in existing:
                continue
            jobs.append((task, arm_a, arm_b, row_a, row_b))

    workers = workers or int(os.environ.get("EVAL_JUDGE_AGENTS", "4"))
    write_lock = threading.Lock()
    print(f"judge pairs={len(jobs)} cached={len(existing)} workers={workers} model={JUDGE_MODEL}", flush=True)

    def work(job):
        task, arm_a, arm_b, row_a, row_b = job
        dir_a = run_dir_for(root, row_a["run"])
        dir_b = run_dir_for(root, row_b["run"])
        tag = f"{task}-{row_a['run']}-vs-{row_b['run']}".replace("/", "_")
        record = judge_pair_images(
            (dir_a / "shots" / "desktop.png", dir_a / "shots" / "mobile.png"),
            (dir_b / "shots" / "desktop.png", dir_b / "shots" / "mobile.png"),
            root / "judge",
            env_info,
            tag,
            title=f"judge-build-{uuid.uuid4().hex[:10]}",
        )
        out = {
            "task": task,
            "armA": arm_a,
            "armB": arm_b,
            "runA": row_a["run"],
            "runB": row_b["run"],
            "model": JUDGE_MODEL,
            "order1": record["order1"],
            "order2": record["order2"],
            "result": record["result"],
        }
        with write_lock:
            with judge_file.open("a") as handle:
                handle.write(json.dumps(out) + "\n")
            existing[(task, row_a["run"], row_b["run"])] = out
            print(
                f"judged {task} {row_a['run']} vs {row_b['run']} "
                f"o1={out['order1']['verdict']} o2={out['order2']['verdict']} result={out['result']}",
                flush=True,
            )

    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, workers)) as pool:
        futures = [pool.submit(work, job) for job in jobs]
        for future in concurrent.futures.as_completed(futures):
            try:
                future.result()
            except Exception as error:
                print(f"judge job error: {error}", flush=True)

    all_rows = list(existing.values())
    summary = {"tasks": {}, "overall_pairs": {}, "overall": {}}

    def tally(items):
        a_wins = sum(1 for r in items if r["result"] == "A")
        b_wins = sum(1 for r in items if r["result"] == "B")
        ties = sum(1 for r in items if r["result"] == "tie")
        decided = a_wins + b_wins
        return {
            "wins_a": a_wins,
            "wins_b": b_wins,
            "ties": ties,
            "win_rate_a": (a_wins / decided) if decided else None,
        }

    print("\n== per task, per arm pair (result A = first listed arm wins; tie includes split orders) ==")
    for task in order:
        row_items = [r for r in all_rows if r["task"] == task]
        if not row_items:
            continue
        summary["tasks"][task] = {}
        arm_pairs = sorted({(r["armA"], r["armB"]) for r in row_items})
        for arm_a, arm_b in arm_pairs:
            items = [r for r in row_items if r["armA"] == arm_a and r["armB"] == arm_b]
            stats = tally(items)
            summary["tasks"][task][f"{arm_a} vs {arm_b}"] = stats
            rate = "n/a" if stats["win_rate_a"] is None else f"{stats['win_rate_a']:.3f}"
            print(
                f"{task} {arm_a} vs {arm_b}: {arm_a} wins={stats['wins_a']} "
                f"{arm_b} wins={stats['wins_b']} ties={stats['ties']} win_rate_{arm_a}={rate}"
            )

    print("\n== overall per arm pair ==")
    arm_pair_keys = sorted({(r["armA"], r["armB"]) for r in all_rows})
    for arm_a, arm_b in arm_pair_keys:
        items = [r for r in all_rows if r["armA"] == arm_a and r["armB"] == arm_b]
        stats = tally(items)
        summary["overall_pairs"][f"{arm_a} vs {arm_b}"] = stats
        rate = "n/a" if stats["win_rate_a"] is None else f"{stats['win_rate_a']:.3f}"
        print(
            f"{arm_a} vs {arm_b}: {arm_a} wins={stats['wins_a']} {arm_b} wins={stats['wins_b']} "
            f"ties={stats['ties']} win_rate_{arm_a}={rate}"
        )

    total_stats = tally(all_rows)
    summary["overall"] = total_stats
    print(
        f"all pairs: A wins={total_stats['wins_a']} B wins={total_stats['wins_b']} "
        f"ties={total_stats['ties']}"
    )
    (root / "judge-summary.json").write_text(json.dumps(summary, indent=2) + "\n")
    print(f"judge rows={len(all_rows)} file={judge_file}")
    return summary


def main():
    if len(sys.argv) < 2:
        raise SystemExit("usage: judge.py <eval root>")
    judge_root(sys.argv[1])


if __name__ == "__main__":
    main()
