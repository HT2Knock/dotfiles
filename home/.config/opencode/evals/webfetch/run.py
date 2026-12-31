#!/usr/bin/env python3
import json
import os
import re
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
LEGACY_COMMIT = "c7dc881"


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


def make_large_page(path):
    paragraphs = [
        f"<p>Paragraph {index}: filler content about orders, invoices, and warehouse status.</p>"
        for index in range(3000)
    ]
    with open(path, "w") as handle:
        handle.write(
            "<html><head><title>Large Eval Page</title></head><body><main>"
            "<h1>Large Eval Page</h1>"
            + "".join(paragraphs)
            + "<p>Tail marker NEEDLE-8613 is the hidden code.</p>"
            "</main></body></html>"
        )


def setup_repo(directory):
    os.makedirs(directory, exist_ok=True)
    open(os.path.join(directory, "README.md"), "w").write("# webfetch eval fixture\n")
    make_pdf(os.path.join(directory, "fixture.pdf"))
    make_large_page(os.path.join(directory, "large-page.html"))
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


def repo_root():
    directory = os.path.dirname(os.path.realpath(__file__))
    while True:
        if os.path.isdir(os.path.join(directory, ".git")):
            return directory
        parent = os.path.dirname(directory)
        if parent == directory:
            return os.path.expanduser("~/dotfiles")
        directory = parent


def condition_config(text, condition):
    text = re.sub(
        r'^\s*\{\s*"action":\s*"webfetch".*\},?\s*\n?',
        "",
        text,
        flags=re.MULTILINE,
    )
    if condition == "legacy":
        match = re.search(r'"permissions"\s*:\s*\[', text)
        if not match:
            raise RuntimeError("opencode.jsonc has no permissions array")
        deny = '\n    { "action": "webfetch", "resource": "*", "effect": "deny" },'
        text = text[: match.end()] + deny + text[match.end() :]
    return text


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
    config = open(os.path.join(repo_opencode, "opencode.jsonc")).read()
    with open(os.path.join(config_dir, "opencode.jsonc"), "w") as handle:
        handle.write(condition_config(config, condition))

    source_plugins = os.path.join(repo_opencode, "plugins")
    plugins_dir = os.path.join(config_dir, "plugins")
    os.makedirs(plugins_dir, exist_ok=True)
    for entry in os.listdir(source_plugins):
        if entry == "webfetch.js":
            continue
        os.symlink(os.path.join(source_plugins, entry), os.path.join(plugins_dir, entry))
    target = os.path.join(plugins_dir, "webfetch.js")
    if condition == "direct":
        shutil.copy(os.path.join(source_plugins, "webfetch.js"), target)
    else:
        legacy = subprocess.check_output(
            [
                "git",
                "-C",
                repo,
                "show",
                f"{LEGACY_COMMIT}:home/.config/opencode/plugins/webfetch.js",
            ]
        )
        with open(target, "wb") as handle:
            handle.write(legacy)
    return config_dir


def run_one(stamp, condition, task, trial, config_dir):
    name = f"{condition}-{task['id']}"
    base = os.path.join(ROOT, "runs", stamp, f"{name}-{trial}")
    directory = os.path.join(base, "repo")
    shutil.rmtree(base, ignore_errors=True)
    setup_repo(directory)
    proof_path = os.path.join(directory, ".opencode", "webfetch-condition.json")
    out_path = os.path.join(base, "out.txt")
    title = f"eval-{stamp}-{condition}-{task['id']}-{trial}"
    env = os.environ.copy()
    env["OPENCODE_CONFIG_DIR"] = config_dir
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
    if condition not in ("legacy", "direct"):
        sys.exit("set EVAL_CONDITION=legacy or direct")
    os.makedirs(ROOT, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    base = os.path.join(ROOT, "runs", stamp)
    config_dir = make_config_dir(condition, base, repo_root())
    tasks = TASKS
    if os.environ.get("EVAL_TASKS"):
        wanted = set(os.environ["EVAL_TASKS"].split(","))
        tasks = [task for task in TASKS if task["id"] in wanted]
    for trial in range(1, TRIALS + 1):
        for task in tasks:
            run_one(stamp, condition, task, trial, config_dir)
    print(f"results in {ROOT}/results.jsonl")
    subprocess.run([sys.executable, os.path.join(HERE, "summarise.py"), ROOT])


if __name__ == "__main__":
    main()
