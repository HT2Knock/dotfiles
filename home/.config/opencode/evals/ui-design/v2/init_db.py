#!/usr/bin/env python3
"""Create the eval session database and copy credentials from the live store."""

import os
import sqlite3
import sys

live_db = os.path.expanduser("~/.local/share/opencode/opencode.db")
eval_db = os.path.expanduser(sys.argv[1])
os.makedirs(os.path.dirname(eval_db), exist_ok=True)

live = sqlite3.connect(f"file:{live_db}?mode=ro", uri=True)
eval_con = sqlite3.connect(eval_db)
eval_con.execute("PRAGMA busy_timeout=5000")

has_credential = eval_con.execute(
    "select count(*) from sqlite_master where type='table' and name='credential'"
).fetchone()[0]
if not has_credential:
    rows = live.execute(
        """select sql from sqlite_master
           where sql is not null and name not like 'sqlite_%'
           order by case type when 'table' then 0 when 'index' then 1 when 'trigger' then 2 else 3 end"""
    ).fetchall()
    for (statement,) in rows:
        try:
            eval_con.execute(statement)
        except sqlite3.OperationalError as error:
            print(f"init_db: skipped statement: {error}", file=sys.stderr)

for table in ("credential", "migration"):
    columns = [row[1] for row in live.execute(f"PRAGMA table_info({table})")]
    column_list = ", ".join(f'"{name}"' for name in columns)
    rows = live.execute(f"select {column_list} from {table}").fetchall()
    eval_con.execute(f"delete from {table}")
    placeholders = ", ".join("?" for _ in columns)
    eval_con.executemany(f"insert into {table} ({column_list}) values ({placeholders})", rows)
    print(f"init_db: {table}={len(rows)}")
eval_con.commit()
eval_con.close()
live.close()
print(f"init_db: {eval_db}")
