#!/usr/bin/env python3
"""Run a hidden Jest check against a pim-ui fixture."""

import json
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
task = sys.argv[1]
repo = pathlib.Path(sys.argv[2])
out_txt = pathlib.Path(sys.argv[3])
outdir = pathlib.Path(sys.argv[4])
outdir.mkdir(parents=True, exist_ok=True)

DESTINATIONS = {
    "C7": "src/components/inventory-allocation/l1-l3/__eval_c7.test.tsx",
    "C9": "src/components/order/__eval_c9.test.tsx",
    "C12": "src/components/oms-order-fulfillment/__eval_c12.test.tsx",
}
DESTINATIONS_C9 = {
    "C9": "tests/order/__eval_c9.test.tsx",
}
source = HERE / "jest" / f"{task}.test.tsx"
dest_rel = DESTINATIONS_C9.get(task, DESTINATIONS.get(task))
if not dest_rel:
    print(json.dumps({"task": task, "checks": {"ok": False, "error": f"unknown jest task {task}"}}))
    sys.exit(0)
dest = repo / dest_rel
dest.parent.mkdir(parents=True, exist_ok=True)
shutil.copy2(source, dest)

with tempfile.TemporaryDirectory() as tmp:
    json_path = pathlib.Path(tmp) / "jest.json"
    env = os.environ.copy()
    env["CI"] = "1"
    proc = subprocess.run(
        [
            "npx",
            "jest",
            "--config",
            "jest.config.js",
            "--runTestsByPath",
            dest_rel,
            "--coverage=false",
            "--runInBand",
            "--json",
            f"--outputFile={json_path}",
        ],
        cwd=repo,
        env=env,
        text=True,
        capture_output=True,
        timeout=240,
    )
    details = None
    if json_path.exists():
        try:
            details = json.loads(json_path.read_text())
        except Exception as error:
            details = {"error": str(error)}
    tests = []
    if isinstance(details, dict):
        for suite in details.get("testResults") or []:
            for case in suite.get("assertionResults") or []:
                tests.append(
                    {
                        "title": case.get("title"),
                        "status": case.get("status"),
                        "failure": "; ".join(case.get("failureMessages") or [])[:500],
                    }
                )
    passed = sum(1 for item in tests if item["status"] == "passed")
    failed = sum(1 for item in tests if item["status"] != "passed")
    ok = bool(isinstance(details, dict) and details.get("success") and passed > 0 and failed == 0)
    result = {
        "task": task,
        "checks": {
            "ok": ok,
            "rc": proc.returncode,
            "passed": passed,
            "failed": failed,
            "tests": tests,
            "stderr": (proc.stderr or "")[-800:] if not details else "",
        },
    }
    print(json.dumps(result))

try:
    dest.unlink()
except FileNotFoundError:
    pass
