#!/usr/bin/env python3
"""Create a clean fixture from a pinned commit with no repository history."""

import os
import pathlib
import shutil
import subprocess
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import deps  # noqa: E402

repo_name = sys.argv[1]
commit = sys.argv[2]
target = sys.argv[3]
source = deps.source_of(repo_name)

os.makedirs(target, exist_ok=True)
archive = subprocess.run(
    ["git", "-C", str(source), "archive", commit],
    check=True,
    stdout=subprocess.PIPE,
)
subprocess.run(["tar", "-x", "-C", target], input=archive.stdout, check=True)
deps.link_into(repo_name, commit, target)

if repo_name == "partner-portal":
    env_local = source / ".env.local"
    if env_local.exists():
        shutil.copy2(env_local, pathlib.Path(target) / ".env.local")
elif repo_name == "pim-ui":
    for name in (".env.local", ".env.e2e.local"):
        path = source / name
        if path.exists():
            shutil.copy2(path, pathlib.Path(target) / name)
