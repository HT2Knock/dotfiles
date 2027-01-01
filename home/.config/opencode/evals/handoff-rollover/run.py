#!/usr/bin/env python3
import json
import os
import shutil
import signal
import sqlite3
import subprocess
import sys
import time
from datetime import datetime

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.expanduser(os.environ.get("EVAL_ROOT", "~/.cache/opencode-handoff-rollover-eval"))
MODEL = os.environ.get("EVAL_MODEL", "opencode-go/deepseek-v4.1-flash")
TRIALS = int(os.environ.get("EVAL_TRIALS", "1"))
TIMEOUT = int(os.environ.get("EVAL_TIMEOUT", "600"))
THRESHOLD = int(os.environ.get("ROLLOVER_AT_MESSAGES", "16"))
KEEP = int(os.environ.get("ROLLOVER_KEEP_MESSAGES", "6"))
GOLDEN = os.path.join(HERE, "..", "golden", "tasks.json")
TASKS = json.load(open(GOLDEN))["tasks"]
DB = os.path.expanduser("~/.local/share/opencode/opencode.db")


def selected_tasks():
    wanted = os.environ.get("EVAL_TASKS", "review-portal-1401-standards")
    ids = set(wanted.split(","))
    return [task for task in TASKS if task["id"] in ids]


def add_worktree(task, directory):
    repo = task["workspace"]
    branch = f"eval-rollover-{task['id']}-ADAM-9999"
    subprocess.run(
        ["git", "-C", repo, "worktree", "add", "-q", "-b", branch, directory, task["target"]],
        check=True,
    )
    return repo, branch


def remove_worktree(repo, directory, branch):
    subprocess.run(["git", "-C", repo, "worktree", "remove", "--force", directory], capture_output=True)
    subprocess.run(["git", "-C", repo, "branch", "-D", branch], capture_output=True)


def final_answer(title):
    con = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
    row = con.execute(
        "select id from session_v2 where title=? order by time_created limit 1",
        (title,),
    ).fetchone()
    if not row:
        return ""
    answer = ""
    for part in con.execute(
        "select data from session_part where session_id=? order by ordinal",
        (row[0],),
    ):
        try:
            data = json.loads(part[0])
        except Exception:
            continue
        if data.get("type") == "text" and data.get("text"):
            answer = data["text"]
    return answer


def run_one(stamp, condition, task, trial):
    name = f"{condition}-{task['id']}"
    base = os.path.join(ROOT, "runs", stamp, f"{name}-{trial}")
    shutil.rmtree(base, ignore_errors=True)
    directory = os.path.join(base, "repo")
    os.makedirs(base, exist_ok=True)
    repo, branch = add_worktree(task, directory)
    store = os.path.join(base, "handoff-store")
    os.makedirs(store, exist_ok=True)
    proof_path = os.path.join(base, "rollover-proof.json")
    project = os.path.basename(task["workspace"].rstrip("/"))
    note_path = os.path.join(store, project, "ADAM-9999.md")
    if condition == "rollover":
        plugins = os.path.join(directory, ".opencode", "plugins")
        os.makedirs(plugins, exist_ok=True)
        shutil.copy(os.path.join(HERE, "rollover.js"), os.path.join(plugins, "rollover.js"))
    prompt = task["prompt"].replace(task["workspace"], directory)
    title = f"eval-{stamp}-{condition}-{task['id']}-{trial}"
    out_path = os.path.join(base, "out.txt")
    env = os.environ.copy()
    env["HANDOFF_STORE"] = store
    if condition == "rollover":
        env["ROLLOVER_NOTE"] = note_path
        env["ROLLOVER_PROOF"] = proof_path
        env["ROLLOVER_AT_MESSAGES"] = str(THRESHOLD)
        env["ROLLOVER_KEEP_MESSAGES"] = str(KEEP)
    start = time.time()
    rc = 0
    with open(out_path, "w") as out:
        process = subprocess.Popen(
            [
                "opencode",
                "run",
                "--standalone",
                "--archived",
                "--title",
                title,
                "-m",
                MODEL,
                prompt,
            ],
            cwd=directory,
            env=env,
            stdout=out,
            stderr=subprocess.STDOUT,
            start_new_session=True,
        )
        try:
            rc = process.wait(timeout=TIMEOUT)
        except subprocess.TimeoutExpired:
            os.killpg(process.pid, signal.SIGKILL)
            process.wait()
            rc = 124
    secs = int(round(time.time() - start))
    remove_worktree(repo, directory, branch)
    proof = None
    if os.path.exists(proof_path):
        try:
            proof = json.load(open(proof_path))
        except Exception:
            proof = None
    answer = final_answer(title)
    row = {
        "stamp": stamp,
        "condition": condition,
        "run": name,
        "task": task["id"],
        "trial": trial,
        "title": title,
        "rc": rc,
        "secs": secs,
        "rollover": proof,
        "answer": answer,
    }
    with open(os.path.join(ROOT, "results.jsonl"), "a") as handle:
        handle.write(json.dumps(row) + "\n")


def main():
    os.makedirs(ROOT, exist_ok=True)
    tasks = selected_tasks()
    if not tasks:
        sys.exit("EVAL_TASKS matched no golden tasks")
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    for trial in range(1, TRIALS + 1):
        for task in tasks:
            for condition in ("baseline", "rollover"):
                run_one(stamp, condition, task, trial)
    print(f"results in {ROOT}/results.jsonl")
    subprocess.run([sys.executable, os.path.join(HERE, "summarise.py"), ROOT])


if __name__ == "__main__":
    main()
