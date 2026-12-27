#!/usr/bin/env python3
import json
import os
import shutil
import subprocess
import sys
import time
from datetime import datetime

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.expanduser(os.environ.get("EVAL_ROOT", "~/.cache/opencode-webfetch-eval"))
MODEL = os.environ.get("EVAL_MODEL", "opencode-go/deepseek-v4.1-flash")
TRIALS = int(os.environ.get("EVAL_TRIALS", "3"))
TIMEOUT = int(os.environ.get("EVAL_TIMEOUT", "240"))
CONDITION = os.environ.get("EVAL_CONDITION", "")
TASKS = json.load(open(os.path.join(HERE, "tasks.json")))


def make_pdf(path):
    content = (
        "BT /F1 18 Tf 72 720 Td (Eval Invoice EVAL-PDF-7419) Tj ET "
        "BT /F1 14 Tf 72 690 Td (Total amount due: 428.50 USD) Tj ET"
    )
    objects = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
        "/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        f"<< /Length {len(content)} >>\nstream\n{content}\nendstream",
    ]
    out = "%PDF-1.4\n"
    offsets = []
    for number, body in enumerate(objects, 1):
        offsets.append(len(out))
        out += f"{number} 0 obj\n{body}\nendobj\n"
    xref = len(out)
    out += f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n"
    for offset in offsets:
        out += f"{offset:010d} 00000 n \n"
    out += (
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\n"
        f"startxref\n{xref}\n%%EOF\n"
    )
    with open(path, "w") as handle:
        handle.write(out)


def setup_repo(directory):
    os.makedirs(directory, exist_ok=True)
    open(os.path.join(directory, "README.md"), "w").write("# webfetch eval fixture\n")
    make_pdf(os.path.join(directory, "fixture.pdf"))
    plugin_dir = os.path.join(directory, ".opencode", "plugins")
    os.makedirs(plugin_dir, exist_ok=True)
    shutil.copy(
        os.path.join(HERE, "condition-probe.js"),
        os.path.join(plugin_dir, "condition-probe.js"),
    )
    subprocess.run(["git", "init", "-q"], cwd=directory, check=True)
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


def run_one(stamp, condition, task, trial):
    name = f"{condition}-{task['id']}"
    base = os.path.join(ROOT, "runs", stamp, f"{name}-{trial}")
    directory = os.path.join(base, "repo")
    shutil.rmtree(base, ignore_errors=True)
    setup_repo(directory)
    proof_path = os.path.join(directory, ".opencode", "webfetch-condition.json")
    out_path = os.path.join(base, "out.txt")
    title = f"eval-{stamp}-{condition}-{task['id']}-{trial}"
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
                stdout=out,
                stderr=subprocess.STDOUT,
                timeout=TIMEOUT,
            )
            rc = result.returncode
    except subprocess.TimeoutExpired:
        rc = 124
    secs = int(round(time.time() - start))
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
    if condition not in ("builtin", "tool"):
        sys.exit("set EVAL_CONDITION=builtin or tool")
    os.makedirs(ROOT, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    tasks = TASKS
    if os.environ.get("EVAL_TASKS"):
        wanted = set(os.environ["EVAL_TASKS"].split(","))
        tasks = [task for task in TASKS if task["id"] in wanted]
    for trial in range(1, TRIALS + 1):
        for task in tasks:
            run_one(stamp, condition, task, trial)
    print(f"results in {ROOT}/results.jsonl")
    subprocess.run([sys.executable, os.path.join(HERE, "summarise.py"), ROOT])


if __name__ == "__main__":
    main()
