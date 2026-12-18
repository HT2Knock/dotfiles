#!/usr/bin/env python3
"""Check the golden task set: schema, unique ids, categories, source sessions."""

import json
import os
import sqlite3
import sys
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
TASKS = os.path.join(HERE, "tasks.json")
DB = os.path.expanduser("~/.local/share/opencode/opencode.db")
REQUIRED = ["id", "category", "source_sessions", "prompt", "workspace", "check"]

data = json.load(open(TASKS))
categories = set(data["categories"])
tasks = data["tasks"]
errors = []

ids = Counter(task.get("id") for task in tasks)
for task_id, count in ids.items():
    if count != 1:
        errors.append(f"duplicate id: {task_id}")

con = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
sessions = {row[0] for row in con.execute("select id from session_v2")}

for task in tasks:
    label = task.get("id", "<missing id>")
    for key in REQUIRED:
        if not task.get(key):
            errors.append(f"{label}: missing {key}")
    if task.get("category") not in categories:
        errors.append(f"{label}: unknown category {task.get('category')}")
    for session_id in task.get("source_sessions", []):
        if session_id not in sessions:
            errors.append(f"{label}: unknown source session {session_id}")

counts = Counter(task.get("category") for task in tasks)
if len(tasks) < 10 or len(tasks) > 20:
    errors.append(f"task count {len(tasks)} is outside 10-20")

if errors:
    for error in errors:
        print("ERROR:", error)
    sys.exit(1)

print(f"{len(tasks)} tasks, {len(categories)} categories")
for category in data["categories"]:
    print(f"  {category}: {counts[category]}")
