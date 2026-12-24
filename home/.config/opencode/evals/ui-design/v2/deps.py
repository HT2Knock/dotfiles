#!/usr/bin/env python3
"""Cache node_modules by repository and package-lock hash."""

import fcntl
import hashlib
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile

REPOS = {
    "partner-portal": "~/work/airrlabs/adam/partner-portal",
    "pim-ui": "~/work/airrlabs/adam/pim-ui",
}
BASE_CACHE = pathlib.Path.home() / ".cache/opencode-ui-design-eval/v2/deps"


def source_of(repo_name):
    env_key = "EVAL_SOURCE_" + repo_name.upper().replace("-", "_")
    return pathlib.Path(os.path.expanduser(os.environ.get(env_key, REPOS[repo_name])))


def cache_root():
    return pathlib.Path(os.path.expanduser(os.environ.get("EVAL_DEPS_CACHE", str(BASE_CACHE))))


def cache_dir_for(repo_name, commit):
    source = source_of(repo_name)
    lock = subprocess.run(
        ["git", "-C", str(source), "show", f"{commit}:package-lock.json"],
        check=True,
        stdout=subprocess.PIPE,
    ).stdout
    digest = hashlib.sha256(lock).hexdigest()[:12]
    return cache_root() / f"{repo_name}-{digest}"


def ensure(repo_name, commit):
    cache_root().mkdir(parents=True, exist_ok=True)
    lock_path = cache_root() / ".lock"
    with open(lock_path, "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        try:
            dest = cache_dir_for(repo_name, commit)
            if (dest / ".ready").exists():
                return dest
            source = source_of(repo_name)
            with tempfile.TemporaryDirectory(prefix="dep-", dir=str(cache_root())) as tmp:
                tmp_path = pathlib.Path(tmp)
                for name in ("package.json", "package-lock.json"):
                    content = subprocess.run(
                        ["git", "-C", str(source), "show", f"{commit}:{name}"],
                        check=True,
                        stdout=subprocess.PIPE,
                    ).stdout
                    (tmp_path / name).write_bytes(content)
                print(f"deps: installing {repo_name} {commit[:8]}", flush=True)
                subprocess.run(
                    ["npm", "ci", "--prefer-offline", "--no-audit", "--no-fund"],
                    cwd=tmp_path,
                    check=True,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.PIPE,
                )
                if dest.exists():
                    shutil.rmtree(dest)
                shutil.move(str(tmp_path / "node_modules"), str(dest))
                (dest / ".ready").write_text("ok\n")
            return dest
        finally:
            fcntl.flock(lock, fcntl.LOCK_UN)


def link_into(repo_name, commit, target):
    source = ensure(repo_name, commit)
    link = pathlib.Path(target) / "node_modules"
    if pathlib.Path(link).exists() or pathlib.Path(link).is_symlink():
        return
    copied = subprocess.run(["cp", "-cR", str(source), str(link)])
    if copied.returncode != 0:
        subprocess.run(["cp", "-R", str(source), str(link)], check=True)


if __name__ == "__main__":
    print(ensure(sys.argv[1], sys.argv[2]))
