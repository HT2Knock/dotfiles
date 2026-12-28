#!/usr/bin/env python3
"""Run paired ui-design evaluation tasks with isolated config and session store."""

import fcntl
import json
import os
import pathlib
import re
import shutil
import signal
import subprocess
import sys
import threading
import time
from datetime import datetime

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import deps  # noqa: E402

BASE_ROOT = pathlib.Path.home() / ".cache/opencode-ui-design-eval/v2"
LIVE_CONFIG = pathlib.Path.home() / ".config/opencode"
OLD_SKILLS_REF = os.environ.get("EVAL_OLD_SKILLS_REF", "5ab711d^")
OLD_SKILLS_REPO = pathlib.Path.home() / "src/agent-skills"
MODEL = os.environ.get("EVAL_MODEL", "opencode-go/deepseek-v4.1-flash")
EXTERNAL = BASE_ROOT / "external"
UI_SKILLS = [
    "ui-design",
    "checklist-design",
    "web-design-guidelines",
    "modern-web-guidance",
    "impeccable",
    "ui-ux-pro-max",
]
ARM_SKILLS = {
    "none": [],
    "ui-design": ["ui-design"],
    "old": ["checklist-design", "web-design-guidelines", "modern-web-guidance"],
    "impeccable": ["impeccable"],
    "uipro": ["ui-ux-pro-max"],
    "walk": ["ui-design"],
    "scan": ["ui-design"],
    "props": ["ui-design"],
    "prev": ["ui-design"],
}
EXPECTED_SKILLS = ARM_SKILLS
VARIANTS = BASE_ROOT / "variants"
VARIANT_ARMS = {"walk", "scan", "props", "prev"}
PREVIEW = os.environ.get("EVAL_PREVIEW") == "1"
PREVIEW_TIMEOUT = 300
PREVIEW_SCRIPTS = {"partner-portal": "preview.mjs", "pim-ui": "pim_preview.mjs"}
EXTERNAL_SOURCES = {
    "impeccable": EXTERNAL / "impeccable/.opencode/skills/impeccable",
    "ui-ux-pro-max": EXTERNAL / "ui-ux-pro-max-skill/.claude/skills/ui-ux-pro-max",
}
FORCE = os.environ.get("EVAL_FORCE") == "1"


def force_suffix(arm):
    skills = ARM_SKILLS[arm]
    if not FORCE or not skills:
        return ""
    if len(skills) == 1:
        return f"\n\nUse the {skills[0]} skill."
    names = ", ".join(skills[:-1]) + f", and {skills[-1]}"
    return f"\n\nUse the {names} skills."

TASKS = json.loads((HERE / "tasks.json").read_text())
TASKS.update(json.loads((HERE / "heldout-tasks.json").read_text()))
TASKS.update(json.loads((HERE / "calib-tasks.json").read_text()))
TASKS.update(json.loads((HERE / "pim-tasks.json").read_text()))
TASKS.update(json.loads((HERE / "review-tasks.json").read_text()))
TASKS.update(json.loads((HERE / "build-tasks.json").read_text()))
NODE_CHECKERS = {
    "portal": "portal_check.mjs",
    "heldout": "heldout_check.mjs",
    "calib": "calib_check.mjs",
    "pim": "pim_check.mjs",
}
PRINT_LOCK = threading.Lock()
WRITE_LOCK = threading.Lock()
CHECK_LOCK_PATH = None


def log(message):
    with PRINT_LOCK:
        print(message, flush=True)


def run_cmd(args, cwd=None, env=None, timeout=None, stdout=subprocess.PIPE, stderr=subprocess.PIPE):
    return subprocess.run(
        args,
        cwd=cwd,
        env=env,
        timeout=timeout,
        stdout=stdout,
        stderr=stderr,
        text=True,
    )


def extract_old_skills(root):
    target = root / "old-skills"
    marker = target / ".ready"
    if marker.exists():
        return target
    if target.exists():
        shutil.rmtree(target)
    target.mkdir(parents=True, exist_ok=True)
    archive = subprocess.run(
        [
            "git",
            "-C",
            str(OLD_SKILLS_REPO),
            "archive",
            OLD_SKILLS_REF,
            "skills/checklist-design",
            "skills/web-design-guidelines",
            "skills/modern-web-guidance",
        ],
        check=True,
        stdout=subprocess.PIPE,
    )
    subprocess.run(["tar", "-x", "-C", str(target)], input=archive.stdout, check=True)
    marker.write_text("ok\n")
    return target


def parse_jsonc(text):
    out = []
    i = 0
    in_string = False
    escaped = False
    while i < len(text):
        ch = text[i]
        if in_string:
            out.append(ch)
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == '"':
                in_string = False
            i += 1
            continue
        if ch == '"':
            in_string = True
            out.append(ch)
            i += 1
            continue
        if ch == "/" and i + 1 < len(text) and text[i + 1] == "/":
            while i < len(text) and text[i] != "\n":
                i += 1
            continue
        if ch == "/" and i + 1 < len(text) and text[i + 1] == "*":
            end = text.find("*/", i + 2)
            i = len(text) if end == -1 else end + 2
            continue
        out.append(ch)
        i += 1
    cleaned = re.sub(r",(\s*[}\]])", r"\1", "".join(out))
    return json.loads(cleaned)


def make_arm_config(root, arm):
    dest = root / "config" / arm
    if dest.exists():
        shutil.rmtree(dest)
    (dest / "plugins").mkdir(parents=True)
    (dest / "skills").mkdir(parents=True)

    for entry in sorted(LIVE_CONFIG.iterdir()):
        name = entry.name
        if name in ("plugins", "skills", "evals", "opencode.jsonc"):
            continue
        os.symlink(entry, dest / name)

    config = parse_jsonc((LIVE_CONFIG / "opencode.jsonc").read_text())
    permissions = list(config.get("permissions") or [])
    allowed = ARM_SKILLS[arm]
    for skill in UI_SKILLS:
        if skill not in allowed:
            permissions.append({"action": "skill", "resource": skill, "effect": "deny"})
    config["permissions"] = permissions
    (dest / "opencode.jsonc").write_text(json.dumps(config, indent=2) + "\n")
    for entry in sorted((LIVE_CONFIG / "plugins").iterdir()):
        if entry.is_file() or entry.is_symlink():
            os.symlink(entry, dest / "plugins" / entry.name)
    shutil.copy2(HERE / "plugins/eval-condition.js", dest / "plugins/eval-condition.js")

    for entry in sorted((LIVE_CONFIG / "skills").iterdir()):
        if entry.name in UI_SKILLS:
            continue
        os.symlink(entry, dest / "skills" / entry.name)

    for skill in ARM_SKILLS[arm]:
        if arm in VARIANT_ARMS:
            source = VARIANTS / arm / skill
        elif arm == "old":
            source = root / "old-skills" / "skills" / skill
        elif skill in EXTERNAL_SOURCES:
            source = EXTERNAL_SOURCES[skill]
        else:
            source = pathlib.Path.home() / "src/agent-skills/skills" / skill
        if not source.exists():
            raise RuntimeError(f"skill source missing: {source}")
        os.symlink(source, dest / "skills" / skill)
    return dest


def cleanup_fixture_procs(fixture):
    target = os.path.realpath(fixture)
    output = subprocess.run(["ps", "-axo", "pid=,command="], text=True, capture_output=True).stdout
    for line in output.splitlines():
        pid_text, _, command = line.strip().partition(" ")
        if not pid_text.isdigit() or int(pid_text) == os.getpid():
            continue
        if target in command:
            try:
                os.kill(int(pid_text), signal.SIGTERM)
            except ProcessLookupError:
                pass


def commit_fixture(target, message):
    subprocess.run(
        [
            "git",
            "-c",
            "user.email=huynhtransongngoc@gmail.com",
            "-c",
            "user.name=HT2Knock",
            "commit",
            "-qm",
            message,
        ],
        cwd=target,
        check=True,
    )


def make_fixture(repo_name, commit, target):
    subprocess.run(
        [sys.executable, str(HERE / "make_fixture.py"), repo_name, commit, str(target)],
        check=True,
    )
    subprocess.run(["git", "init", "-q"], cwd=target, check=True)
    subprocess.run(["git", "add", "-A"], cwd=target, check=True)
    commit_fixture(target, "base")


def start_preview(task_id, fixture, run_base):
    ready = run_base / "preview.json"
    ready.unlink(missing_ok=True)
    log_handle = open(run_base / "preview.log", "w")
    script = PREVIEW_SCRIPTS[TASKS[task_id]["repo"]]
    proc = subprocess.Popen(
        ["node", str(HERE / "checks" / script), task_id, str(ready)],
        cwd=fixture,
        stdout=log_handle,
        stderr=subprocess.STDOUT,
        start_new_session=True,
    )
    deadline = time.time() + PREVIEW_TIMEOUT
    while time.time() < deadline:
        if ready.exists() and ready.read_text().strip():
            info = json.loads(ready.read_text())
            if "error" in info:
                stop_preview(proc, info)
                raise RuntimeError(f"preview failed: {info['error'][:300]}")
            return proc, info
        if proc.poll() is not None:
            raise RuntimeError(f"preview exited rc={proc.returncode}")
        time.sleep(0.5)
    stop_preview(proc, None)
    raise RuntimeError("preview did not become ready")


def stop_preview(proc, info):
    if proc.poll() is None:
        try:
            os.killpg(proc.pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
        try:
            proc.wait(timeout=15)
        except subprocess.TimeoutExpired:
            os.killpg(proc.pid, signal.SIGKILL)
            proc.wait()
    if info and "port" in info:
        ports = " ".join(f"-i tcp:{info[key]}" for key in ("port", "stubPort") if key in info)
        subprocess.run(
            ["sh", "-c", f"lsof -t -sTCP:LISTEN {ports} | xargs kill 2>/dev/null || true"],
            check=False,
        )


def task_prompt(task_id, arm, preview_info):
    if preview_info:
        text = (HERE / "prompts/preview" / f"{task_id}.txt").read_text().strip()
        text = text.replace("{URL}", preview_info["base"])
        text = text.replace("{SESSION}", preview_info.get("storageState", ""))
    else:
        text = (HERE / "prompts" / f"{task_id}.txt").read_text().strip()
    return text + force_suffix(arm)


def run_agent(prompt, title, fixture, run_base, config_dir, proof_log, arm, timeout):
    env = os.environ.copy()
    env["OPENCODE_CONFIG_DIR"] = str(config_dir)
    env["OPENCODE_DB"] = str(RUN_CONTEXT["db"])
    env["EVAL_ARM"] = arm
    env["EVAL_PROOF_LOG"] = str(proof_log)
    start = time.time()
    out_path = run_base / "out.txt"
    with open(out_path, "w") as out:
        proc = subprocess.Popen(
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
            cwd=fixture,
            env=env,
            stdout=out,
            stderr=subprocess.STDOUT,
            start_new_session=True,
        )
        try:
            rc = proc.wait(timeout=timeout)
        except subprocess.TimeoutExpired:
            try:
                os.killpg(proc.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            proc.wait()
            rc = 124
    return rc, round(time.time() - start)


def run_check(task_id, meta, fixture, out_txt, run_base):
    checker = meta["checker"]
    arg = meta.get("check_arg", task_id)
    env = os.environ.copy()
    result = None
    if checker in NODE_CHECKERS:
        script = fixture / f"__eval_{checker}_check.mjs"
        shutil.copy2(HERE / "checks" / NODE_CHECKERS[checker], script)
        try:
            proc = subprocess.run(
                ["node", script.name, arg, str(out_txt), str(run_base)],
                cwd=fixture,
                env=env,
                text=True,
                capture_output=True,
                timeout=int(os.environ.get("EVAL_CHECK_TIMEOUT", "360")),
            )
            lines = [line for line in proc.stdout.splitlines() if line.strip()]
            if lines:
                result = json.loads(lines[-1])
            else:
                result = {
                    "task": task_id,
                    "error": f"portal check returned no output rc={proc.returncode}: {proc.stderr[-500:]}",
                }
        except Exception as error:
            result = {"task": task_id, "error": f"portal check failed: {error}"}
        finally:
            try:
                script.unlink()
            except FileNotFoundError:
                pass
    elif checker == "jest":
        proc = subprocess.run(
            [
                sys.executable,
                str(HERE / "checks/jest_check.py"),
                arg,
                str(fixture),
                str(out_txt),
                str(run_base),
            ],
            env=env,
            text=True,
            capture_output=True,
            timeout=int(os.environ.get("EVAL_CHECK_TIMEOUT", "360")),
        )
        lines = [line for line in proc.stdout.splitlines() if line.strip()]
        if lines:
            try:
                result = json.loads(lines[-1])
            except Exception:
                result = {"task": task_id, "error": f"bad jest check json: {lines[-1][:300]}"}
        else:
            result = {
                "task": task_id,
                "error": f"jest check returned no output rc={proc.returncode}: {proc.stderr[-500:]}",
            }
    elif checker == "review":
        proc = subprocess.run(
            [
                sys.executable,
                str(HERE / "checks/review_check.py"),
                arg,
                str(fixture),
                str(out_txt),
            ],
            env=env,
            text=True,
            capture_output=True,
            timeout=120,
        )
        lines = [line for line in proc.stdout.splitlines() if line.strip()]
        if lines:
            try:
                result = json.loads(lines[-1])
            except Exception:
                result = {"task": task_id, "error": f"bad review check json: {lines[-1][:300]}"}
        else:
            result = {
                "task": task_id,
                "error": f"review check returned no output rc={proc.returncode}: {proc.stderr[-500:]}",
            }
    elif checker == "build":
        proc = subprocess.run(
            [
                sys.executable,
                str(HERE / "checks/build_check.py"),
                arg,
                str(fixture),
                str(run_base),
            ],
            env=env,
            text=True,
            capture_output=True,
            timeout=int(os.environ.get("EVAL_CHECK_TIMEOUT", "360")),
        )
        lines = [line for line in proc.stdout.splitlines() if line.strip()]
        if lines:
            try:
                result = json.loads(lines[-1])
            except Exception:
                result = {"task": task_id, "error": f"bad build check json: {lines[-1][:300]}"}
        else:
            result = {
                "task": task_id,
                "error": f"build check returned no output rc={proc.returncode}: {proc.stderr[-500:]}",
            }
    else:
        result = {"task": task_id, "error": f"unknown checker {checker}"}
    return result


def run_one(stamp, task_id, meta, arm, trial):
    run_name = f"{task_id}-{arm}-{trial}"
    run_base = RUN_CONTEXT["runs"] / stamp / f"{run_name}"
    fixture = run_base / "repo"
    run_base.mkdir(parents=True, exist_ok=True)
    preview_proc = None
    preview_info = None
    try:
        make_fixture(meta["repo"], meta["before"], fixture)
        seed = meta.get("seed")
        if seed:
            subprocess.run([sys.executable, str(HERE / seed), str(fixture)], check=True)
            subprocess.run(["git", "add", "-A"], cwd=fixture, check=True)
            commit_fixture(fixture, "seed")
        is_build = meta.get("checker") == "build"
        if is_build:
            base_sha = subprocess.run(
                ["git", "rev-parse", "HEAD"],
                cwd=fixture,
                text=True,
                capture_output=True,
                check=True,
            ).stdout.strip()
            (run_base / "base.sha").write_text(base_sha + "\n")
        if PREVIEW:
            if meta["repo"] not in PREVIEW_SCRIPTS:
                raise RuntimeError(f"no preview for repo {meta['repo']}")
            preview_proc, preview_info = start_preview(task_id, fixture, run_base)
        prompt = task_prompt(task_id, arm, preview_info)
        (run_base / "prompt.txt").write_text(prompt + "\n")
        config_dir = RUN_CONTEXT["configs"][arm]
        title = f"eval-{stamp}-{run_name}"
        try:
            rc, secs = run_agent(
                prompt,
                title,
                fixture,
                run_base,
                config_dir,
                RUN_CONTEXT["proof"],
                arm,
                int(os.environ.get("EVAL_TASK_TIMEOUT", "900")),
            )
        except BaseException:
            if preview_proc:
                stop_preview(preview_proc, preview_info)
                preview_proc = None
            raise
        if not is_build and preview_proc:
            stop_preview(preview_proc, preview_info)
            preview_proc = None
        out_txt = run_base / "out.txt"

        def run_locked_check():
            with open(RUN_CONTEXT["lock_path"], "w") as lock:
                fcntl.flock(lock, fcntl.LOCK_EX)
                try:
                    log(f"check start {run_name} rc={rc} secs={secs}")
                    return run_check(task_id, meta, fixture, out_txt, run_base)
                finally:
                    fcntl.flock(lock, fcntl.LOCK_UN)

        if is_build:
            try:
                check = run_locked_check()
            finally:
                if preview_proc:
                    stop_preview(preview_proc, preview_info)
                    preview_proc = None
                cleanup_fixture_procs(fixture)
                shutil.rmtree(fixture / ".next", ignore_errors=True)
        else:
            cleanup_fixture_procs(fixture)
            shutil.rmtree(fixture / ".next", ignore_errors=True)
            check = run_locked_check()
        row = {
            "suite": "tasks",
            "run": run_name,
            "task": task_id,
            "arm": arm,
            "trial": trial,
            "rc": rc,
            "secs": secs,
            "check": check,
        }
        with WRITE_LOCK:
            with open(RUN_CONTEXT["rows"], "a") as handle:
                handle.write(json.dumps(row) + "\n")
        ok = (check or {}).get("checks", {}).get("ok", (check or {}).get("ok"))
        log(f"done {run_name} rc={rc} secs={secs} ok={ok}")
    except Exception as error:
        row = {
            "suite": "tasks",
            "run": run_name,
            "task": task_id,
            "arm": arm,
            "trial": trial,
            "rc": -1,
            "secs": 0,
            "check": {"task": task_id, "error": str(error)},
        }
        with WRITE_LOCK:
            with open(RUN_CONTEXT["rows"], "a") as handle:
                handle.write(json.dumps(row) + "\n")
        log(f"error {run_name}: {error}")


def run_tasks(root, arms, task_ids, trials):
    global CHECK_LOCK_PATH
    init = subprocess.run(
        [sys.executable, str(HERE / "init_db.py"), str(root / "opencode.db")],
        text=True,
        capture_output=True,
    )
    if init.returncode != 0:
        raise RuntimeError(f"init_db failed: {init.stderr}")
    log(init.stdout.strip())
    root.mkdir(parents=True, exist_ok=True)
    extract_old_skills(root)
    configs = {arm: make_arm_config(root, arm) for arm in arms}
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    proof = root / f"proof-{stamp}.jsonl"
    proof.touch()
    rows_path = root / "tasks.jsonl"
    rows_path.unlink(missing_ok=True)
    (root / "tasks-run_id").write_text(stamp + "\n")
    (root / f"meta-{stamp}.json").write_text(
        json.dumps(
            {
                "stamp": stamp,
                "model": MODEL,
                "arms": arms,
                "expected_skills": {arm: EXPECTED_SKILLS[arm] for arm in arms},
                "tasks": task_ids,
                "trials": trials,
                "old_skills_ref": OLD_SKILLS_REF,
                "force": FORCE,
                "preview": PREVIEW,
                "prompt_suffix": {arm: force_suffix(arm) for arm in arms},
            },
            indent=2,
        )
        + "\n"
    )
    lock_path = root / "check.lock"
    RUN_CONTEXT.update(
        {
            "db": root / "opencode.db",
            "runs": root / "runs",
            "proof": proof,
            "rows": rows_path,
            "configs": configs,
            "lock_path": lock_path,
        }
    )
    (root / "runs").mkdir(parents=True, exist_ok=True)

    prepared = set()
    for task_id in task_ids:
        key = (TASKS[task_id]["repo"], TASKS[task_id]["before"])
        if key in prepared:
            continue
        prepared.add(key)
        deps.ensure(*key)

    jobs = []
    for task_id in task_ids:
        for trial in range(1, trials + 1):
            ordered_arms = arms if trial % 2 == 1 else list(reversed(arms))
            for arm in ordered_arms:
                jobs.append((task_id, arm, trial))
    workers = int(os.environ.get("EVAL_AGENTS", "3"))
    log(f"run stamp={stamp} root={root} jobs={len(jobs)} parallel={workers} arms={arms}")

    queue = list(jobs)
    queue_lock = threading.Lock()

    def worker():
        while True:
            with queue_lock:
                if not queue:
                    return
                task_id, arm, trial = queue.pop(0)
            run_one(stamp, task_id, TASKS[task_id], arm, trial)

    threads = [threading.Thread(target=worker, daemon=True) for _ in range(max(1, workers))]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    subprocess.run([sys.executable, str(HERE / "summarise.py"), str(root)], check=False)


RUN_CONTEXT = {}


def main():
    command = sys.argv[1] if len(sys.argv) > 1 else "tasks"
    if command in ("calibrate", "value"):
        root = pathlib.Path(
            os.path.expanduser(
                os.environ.get("EVAL_ROOT", str(BASE_ROOT / command))
            )
        )
        arms_env = os.environ.get("EVAL_ARMS")
        if command == "calibrate":
            arms = [a.strip() for a in (arms_env or "none").split(",") if a.strip()]
        else:
            arms = [a.strip() for a in (arms_env or "none,ui-design,old").split(",") if a.strip()]
        task_env = os.environ.get("EVAL_TASKS", ",".join(TASKS))
        task_ids = [t.strip() for t in task_env.split(",") if t.strip()]
        trials = int(os.environ.get("EVAL_TRIALS", "3"))
        for arm in arms:
            if arm not in ARM_SKILLS:
                raise SystemExit(f"unknown arm {arm}")
        run_tasks(root, arms, task_ids, trials)
    elif command == "tasks":
        root = pathlib.Path(
            os.path.expanduser(os.environ.get("EVAL_ROOT", str(BASE_ROOT / "tasks")))
        )
        arms = [a.strip() for a in os.environ.get("EVAL_ARMS", "none").split(",") if a.strip()]
        task_env = os.environ.get("EVAL_TASKS", ",".join(TASKS))
        task_ids = [t.strip() for t in task_env.split(",") if t.strip()]
        trials = int(os.environ.get("EVAL_TRIALS", "3"))
        run_tasks(root, arms, task_ids, trials)
    elif command == "summary":
        root = os.environ.get("EVAL_ROOT")
        if not root and len(sys.argv) > 2:
            root = sys.argv[2]
        if not root:
            root = str(BASE_ROOT / "calibrate")
        subprocess.run([sys.executable, str(HERE / "summarise.py"), os.path.expanduser(root)], check=False)
    elif command == "sensitivity":
        subprocess.run([sys.executable, str(HERE / "sensitivity.py")], check=False)
    else:
        raise SystemExit(f"usage: {sys.argv[0]} [calibrate|value|tasks|summary|sensitivity]")


if __name__ == "__main__":
    main()
