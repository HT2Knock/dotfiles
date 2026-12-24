#!/usr/bin/env python3
"""Prove the checks fail on before trees and pass on fixed trees or strong answers."""

import json
import os
import pathlib
import shutil
import subprocess
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import deps  # noqa: E402
import run as runner  # noqa: E402

ROOT = pathlib.Path.home() / ".cache/opencode-ui-design-eval/v2/sensitivity"
FIX_TASKS = ["C2", "C3", "C4", "C5", "C7", "C9", "C12"]
REVIEW_TASKS = ["C6", "C11"]


def make_tree(task, commit, label):
    base = ROOT / f"{task}-{label}"
    if base.exists():
        shutil.rmtree(base)
    fixture = base / "repo"
    base.mkdir(parents=True, exist_ok=True)
    runner.make_fixture(runner.TASKS[task]["repo"], commit, fixture)
    seed = runner.TASKS[task].get("seed")
    if seed:
        subprocess.run([sys.executable, str(HERE / seed), str(fixture)], check=True)
        subprocess.run(["git", "add", "-A"], cwd=fixture, check=True)
        runner.commit_fixture(fixture, "seed")
    return base, fixture


def check_tree(task, base, fixture, out_txt):
    result = runner.run_check(task, runner.TASKS[task], fixture, out_txt, base)
    (base / "check.json").write_text(json.dumps(result, indent=2) + "\n")
    return result


def ok_of(result):
    return ((result or {}).get("checks") or {}).get("ok")


def main():
    ROOT.mkdir(parents=True, exist_ok=True)
    report = {"fix_tasks": {}, "review_tasks": {}, "all_ok": True}
    for task in FIX_TASKS + REVIEW_TASKS:
        meta = runner.TASKS[task]
        deps.ensure(meta["repo"], meta["before"])
        if meta.get("fix"):
            deps.ensure(meta["repo"], meta["fix"])
    for task in FIX_TASKS:
        meta = runner.TASKS[task]
        before_base, before_fixture = make_tree(task, meta["before"], "before")
        before = check_tree(task, before_base, before_fixture, before_base / "out.txt")
        fix_base, fix_fixture = make_tree(task, meta["fix"], "fix")
        fix = check_tree(task, fix_base, fix_fixture, fix_base / "out.txt")
        before_failed = ok_of(before) is False and not before.get("error")
        fix_passed = ok_of(fix) is True
        good = before_failed and fix_passed
        report["fix_tasks"][task] = {
            "before_ok": ok_of(before),
            "before_error": before.get("error"),
            "fix_ok": ok_of(fix),
            "fix_error": fix.get("error"),
            "sensitive": good,
        }
        report["all_ok"] = report["all_ok"] and good
        print(
            f"{task}: before_ok={ok_of(before)} fix_ok={ok_of(fix)} "
            f"before_error={bool(before.get('error'))} fix_error={bool(fix.get('error'))} sensitive={good}",
            flush=True,
        )
        if not good:
            print("  before:", json.dumps(before)[:1000])
            print("  fix:", json.dumps(fix)[:1000])
            report["all_ok"] = False

    for task in REVIEW_TASKS:
        meta = runner.TASKS[task]
        before_base, before_fixture = make_tree(task, meta["before"], "before")
        weak = check_tree(task, before_base, before_fixture, HERE / "checks/review_weak.txt")
        strong = check_tree(task, before_base, before_fixture, HERE / f"checks/review_strong_{task}.txt")
        weak_ok = ok_of(weak) is False and (weak.get("checks") or {}).get("recall", 99) <= 1
        strong_ok = (
            ok_of(strong) is True
            and (strong.get("checks") or {}).get("recall") == 5
            and (strong.get("checks") or {}).get("evidenced") == 5
        )
        good = weak_ok and strong_ok
        report["review_tasks"][task] = {
            "weak_ok": ok_of(weak),
            "weak_recall": (weak.get("checks") or {}).get("recall"),
            "weak_evidenced": (weak.get("checks") or {}).get("evidenced"),
            "strong_ok": ok_of(strong),
            "strong_recall": (strong.get("checks") or {}).get("recall"),
            "strong_evidenced": (strong.get("checks") or {}).get("evidenced"),
            "sensitive": good,
        }
        report["all_ok"] = report["all_ok"] and good
        print(
            f"{task}: weak recall={report['review_tasks'][task]['weak_recall']} "
            f"strong recall={report['review_tasks'][task]['strong_recall']} "
            f"strong evidenced={report['review_tasks'][task]['strong_evidenced']} sensitive={good}",
            flush=True,
        )
        if not good:
            print("  weak:", json.dumps(weak)[:1000])
            print("  strong:", json.dumps(strong)[:1000])
            report["all_ok"] = False

    (ROOT / "report.json").write_text(json.dumps(report, indent=2) + "\n")
    print(f"all_ok={report['all_ok']} report={ROOT / 'report.json'}")
    sys.exit(0 if report["all_ok"] else 1)


if __name__ == "__main__":
    main()
