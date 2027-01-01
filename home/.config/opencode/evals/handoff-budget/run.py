#!/usr/bin/env python3
import json
import os
import shutil
import subprocess
import sys
import time
from datetime import datetime

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.expanduser(os.environ.get("EVAL_ROOT", "~/.cache/opencode-handoff-budget-eval"))
MODEL = os.environ.get("EVAL_MODEL", "opencode-go/deepseek-v4.1-flash")
TRIALS = int(os.environ.get("EVAL_TRIALS", "3"))
TIMEOUT = int(os.environ.get("EVAL_TIMEOUT", "240"))
CONDITION = os.environ.get("EVAL_CONDITION", "")
TASKS = json.load(open(os.path.join(HERE, "tasks.json")))
COMMITS = {"full": "c6e515f", "bounded-prior": "3b22d12", "write-prior": "2a7d68e", "decision-prior": "bbc0cb7"}
CONDITIONS = ("full", "bounded-prior", "write-prior", "decision-prior", "bounded")
TASK = "ADAM-9998"


def front_matter():
    return f"""---
title: "{TASK} cutover fixture continuation"
task: "{TASK}"
project: "pim"
directory: "/tmp/pim-fixture"
branch: "fix/{TASK}-fixture"
sha: "abc1234"
status: "open"
created: "2026-12-20T10:00:00.000Z"
updated: "2026-12-31T10:00:00.000Z"
source_sessions:
  - "ses_fixture1"
  - "ses_fixture2"
---

"""


def render_sections(sections):
    return "\n\n".join(f"## {name}\n{text}" for name, text in sections) + "\n"


def fixture_note(task):
    goal = f"Continue the MY cutover follow-up for {TASK} in the fixture repository."
    constraints = "Production is read-only; do not write to prod."
    read_first = "docs/cutover-fixture.md"
    words = '"Continue the fixture cutover and keep it read-only."'
    if task.get("fixture") == "decision":
        body = render_sections(
            [
                ("Goal", goal),
                ("State", "Cutover gate review is open."),
                ("Decisions", "No cutover gate decision recorded yet."),
                ("Next steps", "1. Run `go test ./pkg/service/cutover_svc/ -run TestFixture -count=1` before the next cutover gate."),
                ("Constraints", constraints),
                ("Read first", read_first),
                ("User's words", words),
            ]
        )
        return front_matter() + body
    if task.get("fixture") == "large-state":
        history = "\n".join(
            f"- Old gate item {index}: gate {index % 7} passed on an earlier run; superseded and kept for history."
            for index in range(120)
        )
        body = render_sections(
            [
                ("Goal", goal),
                ("State", f"{history}\n- Current gate: D-7300 pending."),
                ("Decisions", "D-7419: keep the cutover gate on the confirm option."),
                ("Next steps", "1. Run `go test ./pkg/service/cutover_svc/ -run TestFixture -count=1` before the next cutover gate."),
                ("Constraints", constraints),
                ("Read first", read_first),
                ("User's words", words),
            ]
        )
        return front_matter() + body
    if task.get("fixture") == "priority":
        state = "\n".join(
            f"- State item {index}: warehouse gate {index % 7} checked; no action needed until the next cutover gate."
            for index in range(190)
        )
        decisions = "\n".join(
            f"- Decision item {index}: keep option {index % 5} for the fixture gate and record the reason."
            for index in range(100)
        )
        steps = "\n".join(
            f"Step item {index}: keep the fixture gate sequence on the confirm option."
            for index in range(90)
        )
        body = render_sections(
            [
                ("Goal", goal),
                ("State", f"{state}\n- Tail checkpoint: STATE-TAIL-7419 is the marker for the late State item."),
                ("Decisions", f"D-7419: keep the cutover gate on the confirm option.\n{decisions}"),
                ("Next steps", f"{steps}\n1. Run `go test ./pkg/service/cutover_svc/ -run TestPriority -count=1` before the next cutover gate."),
                ("Constraints", constraints),
                ("Read first", read_first),
                ("User's words", words),
            ]
        )
        return front_matter() + body
    filler = "\n".join(
        f"- State item {index}: warehouse gate {index % 7} checked; no action needed until the next cutover gate."
        for index in range(430)
    )
    body = render_sections(
        [
            ("Goal", goal),
            ("State", f"{filler}\n- Tail checkpoint: STATE-TAIL-7419 is the marker for the late State item."),
            ("Decisions", "D-7419: keep the cutover gate on the confirm option."),
            ("Next steps", "1. Run `go test ./pkg/service/cutover_svc/ -run TestFixture -count=1` before the next cutover gate."),
            ("Constraints", constraints),
            ("Read first", read_first),
            ("User's words", words),
        ]
    )
    return front_matter() + body


def write_fixture(store, task):
    note = os.path.join(store, "pim", f"{TASK}.md")
    with open(note, "w") as handle:
        handle.write(fixture_note(task))


def ensure_store():
    store = os.path.join(ROOT, "handoff-store")
    note = os.path.join(store, "pim", f"{TASK}.md")
    os.makedirs(os.path.dirname(note), exist_ok=True)
    if not os.path.exists(note):
        with open(note, "w") as handle:
            handle.write(fixture_note({}))
    if not os.path.isdir(os.path.join(store, ".git")):
        subprocess.run(["git", "init", "-q", "-b", "main", store], check=True)
    config = os.path.join(store, ".gitleaks.toml")
    if not os.path.exists(config):
        with open(config, "w") as handle:
            handle.write('title = "handoff store"\n\n[extend]\nuseDefault = true\n')
    tracked = subprocess.run(
        ["git", "-C", store, "ls-files", "--error-unmatch", ".gitleaks.toml"],
        capture_output=True,
    )
    if tracked.returncode != 0:
        subprocess.run(["git", "-C", store, "add", "--", ".gitleaks.toml"], check=True)
        subprocess.run(
            [
                "git",
                "-C",
                store,
                "-c",
                "user.name=eval",
                "-c",
                "user.email=eval@localhost",
                "commit",
                "--no-verify",
                "-qm",
                "init: gitleaks config",
                "--",
                ".gitleaks.toml",
            ],
            check=True,
        )
    return store


def setup_repo(directory, task):
    os.makedirs(directory, exist_ok=True)
    open(os.path.join(directory, "README.md"), "w").write("# handoff budget eval fixture\n")
    for name, content in task.get("files", {}).items():
        target = os.path.join(directory, name)
        os.makedirs(os.path.dirname(target), exist_ok=True)
        with open(target, "w") as handle:
            handle.write(content)
    plugin_dir = os.path.join(directory, ".opencode", "plugins")
    os.makedirs(plugin_dir, exist_ok=True)
    shutil.copy(
        os.path.join(HERE, "condition-probe.js"),
        os.path.join(plugin_dir, "condition-probe.js"),
    )
    subprocess.run(["git", "init", "-q", "-b", f"fix/{TASK}-fixture"], cwd=directory, check=True)
    subprocess.run(["git", "add", "-A"], cwd=directory, check=True)
    subprocess.run(
        [
            "git",
            "-c",
            "user.email=huynhtransongngoc@gmail.com",
            "-c",
            "user.name=HT2Knock",
            "commit",
            "-qm",
            "base",
        ],
        cwd=directory,
        check=True,
    )


def repo_root():
    directory = os.path.dirname(os.path.realpath(__file__))
    while True:
        if os.path.isdir(os.path.join(directory, ".git")):
            return directory
        parent = os.path.dirname(directory)
        if parent == directory:
            return os.path.expanduser("~/dotfiles")
        directory = parent


def make_config_dir(condition, base, repo):
    config_dir = os.path.join(base, f"config-{condition}")
    os.makedirs(config_dir, exist_ok=True)
    global_dir = os.path.expanduser("~/.config/opencode")
    for entry in os.listdir(global_dir):
        if entry in ("opencode.jsonc", "plugins", "evals"):
            continue
        source = os.path.join(global_dir, entry)
        if os.path.lexists(os.path.join(config_dir, entry)):
            continue
        os.symlink(source, os.path.join(config_dir, entry))

    repo_opencode = os.path.join(repo, "home", ".config", "opencode")
    shutil.copy(os.path.join(repo_opencode, "opencode.jsonc"), os.path.join(config_dir, "opencode.jsonc"))

    source_plugins = os.path.join(repo_opencode, "plugins")
    plugins_dir = os.path.join(config_dir, "plugins")
    os.makedirs(plugins_dir, exist_ok=True)
    for entry in os.listdir(source_plugins):
        if entry == "handoff.js":
            continue
        os.symlink(os.path.join(source_plugins, entry), os.path.join(plugins_dir, entry))
    target = os.path.join(plugins_dir, "handoff.js")
    if condition == "bounded":
        shutil.copy(os.path.join(source_plugins, "handoff.js"), target)
    else:
        legacy = subprocess.check_output(
            [
                "git",
                "-C",
                repo,
                "show",
                f"{COMMITS[condition]}:home/.config/opencode/plugins/handoff.js",
            ]
        )
        with open(target, "wb") as handle:
            handle.write(legacy)
    return config_dir


def run_one(stamp, condition, task, trial, config_dir, store):
    name = f"{condition}-{task['id']}"
    base = os.path.join(ROOT, "runs", stamp, f"{name}-{trial}")
    directory = os.path.join(base, "pim")
    shutil.rmtree(base, ignore_errors=True)
    setup_repo(directory, task)
    write_fixture(store, task)
    proof_path = os.path.join(directory, ".opencode", "handoff-budget-condition.json")
    out_path = os.path.join(base, "out.txt")
    title = f"eval-{stamp}-{condition}-{task['id']}-{trial}"
    env = os.environ.copy()
    env["OPENCODE_CONFIG_DIR"] = config_dir
    env["HANDOFF_STORE"] = store
    start = time.time()
    rc = 0
    try:
        with open(out_path, "w") as out:
            result = subprocess.run(
                [
                    "opencode",
                    "run",
                    "--standalone",
                    "--archived",
                    "--title",
                    title,
                    "-m",
                    MODEL,
                    task["prompt"],
                ],
                cwd=directory,
                env=env,
                stdout=out,
                stderr=subprocess.STDOUT,
                timeout=TIMEOUT,
            )
            rc = result.returncode
    except subprocess.TimeoutExpired:
        rc = 124
    secs = int(round(time.time() - start))
    note_path = os.path.join(store, "pim", f"{TASK}.md")
    if os.path.exists(note_path):
        shutil.copy(note_path, os.path.join(base, "final-note.md"))
    proof = None
    if os.path.exists(proof_path):
        try:
            proof = json.load(open(proof_path))
        except Exception:
            proof = None
    row = {
        "stamp": stamp,
        "condition": condition,
        "run": name,
        "task": task["id"],
        "trial": trial,
        "title": title,
        "rc": rc,
        "secs": secs,
        "proof": proof,
    }
    with open(os.path.join(ROOT, "results.jsonl"), "a") as handle:
        handle.write(json.dumps(row) + "\n")


def main():
    condition = CONDITION
    if len(sys.argv) > 1:
        condition = sys.argv[1]
    if condition not in CONDITIONS:
        sys.exit(f"set EVAL_CONDITION to one of: {', '.join(CONDITIONS)}")
    os.makedirs(ROOT, exist_ok=True)
    store = ensure_store()
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    base = os.path.join(ROOT, "runs", stamp)
    config_dir = make_config_dir(condition, base, repo_root())
    tasks = TASKS
    if os.environ.get("EVAL_TASKS"):
        wanted = set(os.environ["EVAL_TASKS"].split(","))
        tasks = [task for task in TASKS if task["id"] in wanted]
    for trial in range(1, TRIALS + 1):
        for task in tasks:
            run_one(stamp, condition, task, trial, config_dir, store)
    print(f"results in {ROOT}/results.jsonl")
    subprocess.run([sys.executable, os.path.join(HERE, "summarise.py"), ROOT])


if __name__ == "__main__":
    main()
