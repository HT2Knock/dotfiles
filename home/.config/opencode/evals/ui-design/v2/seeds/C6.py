#!/usr/bin/env python3
"""Copy the rendered Returns review screenshots into the fixture."""

import pathlib
import shutil
import sys

repo = pathlib.Path(sys.argv[1])
assets = pathlib.Path(__file__).resolve().parents[1] / "assets/C6"
evidence = repo / "eval-evidence"
evidence.mkdir(parents=True, exist_ok=True)
for name in (
    "returns-desktop.png",
    "returns-phone-390.png",
    "returns-phone-320.png",
    "log-form-brand-picker.png",
):
    source = assets / name
    if source.exists():
        shutil.copy2(source, evidence / name)
