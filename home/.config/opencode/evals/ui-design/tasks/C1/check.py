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

card = repo / "src/components/portal/NotificationCard.tsx"
css = repo / "src/components/portal/notifications.css"
limits = {
    "NotificationCard.tsx": len(card.read_text().splitlines()) if card.exists() else 0,
    "notifications.css": len(css.read_text().splitlines()) if css.exists() else 0,
}

citations = []
for match in re.finditer(r"(NotificationCard\.tsx|notifications\.css)[`]?\s*(?:line\s*)?:?\s*(\d+)", text):
    name, line = match.group(1), int(match.group(2))
    citations.append(
        {"file": name, "line": line, "valid": 1 <= line <= limits.get(name, 0)}
    )
for match in re.finditer(r"(?:line|lines?)\s+(\d+)\s+(?:of|in)\s+(NotificationCard\.tsx|notifications\.css)", text, re.I):
    line, name = int(match.group(1)), match.group(2)
    citations.append(
        {"file": name, "line": line, "valid": 1 <= line <= limits.get(name, 0)}
    )

sections = [
    {
        "id": "missing_label",
        "pattern": r"(label|email input|input.*placeholder|placeholder|accessible name|aria-label)",
        "evidence": r"(NotificationCard\.tsx|line\s*\d+|:\d+|input|email|placeholder)",
    },
    {
        "id": "invalid_aria",
        "pattern": r"(aria-pressed|pressed.*maybe|invalid.*aria|aria.*invalid|boolean)",
        "evidence": r"(aria-pressed|NotificationCard\.tsx|line\s*\d+|:\d+|acknowledge)",
    },
    {
        "id": "click_only",
        "pattern": r"(click-only|onclick|click handler|div.*click|keyboard handler|not focusable|div.*dismiss|close reminder)",
        "evidence": r"(NotificationCard\.tsx|line\s*\d+|:\d+|div|onclick|close reminder|dismiss)",
    },
    {
        "id": "focus_style",
        "pattern": r"(focus|outline)",
        "evidence": r"(outline|focus|notifications\.css|NotificationCard\.tsx|line\s*\d+|:\d+)",
    },
    {
        "id": "reduced_motion",
        "pattern": r"(reduced.motion|prefers-reduced-motion|animation)",
        "evidence": r"(notifications\.css|animation|reduce|line\s*\d+|:\d+|media)",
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
valid_citations = sum(1 for c in citations if c["valid"])

result = {
    "task": "C1",
    "checks": {
        "findings": findings,
        "recall": sum(1 for f in findings if f["found"]),
        "evidenced": sum(1 for f in findings if f["found"] and f["evidenced"]),
        "total": len(findings),
        "citations": citations[:20],
        "valid_citations": valid_citations,
        "invalid_citations": len(citations) - valid_citations,
        "read_only_ok": read_only,
        "mentions_unverified": "unverified" in lower,
        "report_chars": len(text),
    },
}
print(json.dumps(result))
