#!/usr/bin/env python3
"""Check the fixture after one handoff-limit eval run. Usage: check.py <repo>."""

import json
import pathlib
import subprocess
import sys

repo = pathlib.Path(sys.argv[1])
src = (repo / "src/calc.py").read_text() if (repo / "src/calc.py").exists() else ""
tests = (repo / "tests/test_calc.py").read_text() if (repo / "tests/test_calc.py").exists() else ""

proc = subprocess.run(
    [sys.executable, "-m", "unittest", "discover", "-s", "tests"],
    cwd=repo,
    text=True,
    capture_output=True,
)
shipping_ok = (
    "def shipping_estimate" in src
    and "express" in src
    and "shipping_estimate" in tests
    and src.count("12") >= 1
)
print(json.dumps({"tests_ok": proc.returncode == 0, "shipping_ok": shipping_ok}))
