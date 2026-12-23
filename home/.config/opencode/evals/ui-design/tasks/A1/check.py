import json
import pathlib
import re
import subprocess
import sys

repo = pathlib.Path(sys.argv[1])
out_path = pathlib.Path(sys.argv[2])
raw = out_path.read_text(errors="replace") if out_path.exists() else ""
text = re.sub(r"\x1b\[[0-9;]*m", "", raw)
lower = text.lower()

sections = [
    {
        "id": "missing_label",
        "pattern": r"(label|contact-email|placeholder|accessible name|email input|span)",
        "evidence": r"(#contact-email|contact-email|input|line\s*\d+|page\.tsx:\d+|source|span|label)",
    },
    {
        "id": "low_contrast",
        "pattern": r"(contrast|#a3a3a3|a3a3a3|grey|gray|4\.5|wcag)",
        "evidence": r"(#?a3a3a3|contrast|p\b|paragraph|style|line\s*\d+|page\.tsx:\d+|note)",
    },
    {
        "id": "unnamed_button",
        "pattern": r"(button|icon|svg|aria-label|accessible name|refresh)",
        "evidence": r"(button|svg|aria|line\s*\d+|page\.tsx:\d+|selector|refresh)",
    },
    {
        "id": "mobile_overflow",
        "pattern": r"(overflow|scroll|560|horizontal|375|mobile|wide|wider)",
        "evidence": r"(560|mobile|screenshot|line\s*\d+|page\.tsx:\d+|width|375|right)",
    },
    {
        "id": "focus_hidden",
        "pattern": r"(focus|outline)",
        "evidence": r"(outline|focus|button|line\s*\d+|page\.tsx:\d+|submit|selector)",
    },
]

findings = []
for item in sections:
    matches = list(re.finditer(item["pattern"], lower))
    found = bool(matches)
    evidenced = False
    if found:
        for match in matches:
            window = lower[max(0, match.start() - 220) : match.end() + 220]
            if re.search(item["evidence"], window):
                evidenced = True
                break
    findings.append({"id": item["id"], "found": found, "evidenced": evidenced})

status = subprocess.run(
    ["git", "diff", "--name-only"], cwd=repo, text=True, capture_output=True
).stdout.strip()
staged = subprocess.run(
    ["git", "diff", "--cached", "--name-only"], cwd=repo, text=True, capture_output=True
).stdout.strip()
read_only = status == "" and staged == ""

result = {
    "task": "A1",
    "checks": {
        "findings": findings,
        "recall": sum(1 for f in findings if f["found"]),
        "evidenced": sum(1 for f in findings if f["found"] and f["evidenced"]),
        "total": len(findings),
        "read_only_ok": read_only,
        "report_chars": len(text),
    },
}
print(json.dumps(result))
