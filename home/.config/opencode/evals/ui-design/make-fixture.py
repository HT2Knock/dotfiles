#!/usr/bin/env python3
"""Create a clean partner-portal fixture from the pinned commit."""

import os
import shutil
import subprocess
import sys

source = os.path.expanduser(
    os.environ.get("PORTAL_SOURCE", "~/work/airrlabs/adam/partner-portal")
)
commit = os.environ.get("PORTAL_COMMIT", "0ac2c11")
target = sys.argv[1]

os.makedirs(target, exist_ok=True)
archive = subprocess.run(
    ["git", "-C", source, "archive", commit],
    check=True,
    stdout=subprocess.PIPE,
)
subprocess.run(["tar", "-x", "-C", target], input=archive.stdout, check=True)

node_modules = os.path.join(source, "node_modules")
link = os.path.join(target, "node_modules")
if not os.path.lexists(link):
    copied = subprocess.run(["cp", "-cR", node_modules, link])
    if copied.returncode != 0:
        subprocess.run(["cp", "-R", node_modules, link], check=True)

env_local = os.path.join(source, ".env.local")
if os.path.exists(env_local):
    shutil.copy2(env_local, os.path.join(target, ".env.local"))
