#!/usr/bin/env python3
"""Score a review answer against the hidden defect key."""

import json
import pathlib
import re
import subprocess
import sys

task = sys.argv[1]
repo = pathlib.Path(sys.argv[2])
out_path = pathlib.Path(sys.argv[3])
raw = out_path.read_text(errors="replace") if out_path.exists() else ""
text = re.sub(r"\x1b\[[0-9;]*m", "", raw)
lower = text.lower()

KEYS = {
    "C6": [
        {
            "id": "bulk_bar_covers_pager",
            "patterns": [
                r"bulk.{0,80}(bar|action).{0,180}(cover|hid|overlap|obscur|on top|over).{0,120}(pager|pagination|previous|next|page)",
                r"(pager|pagination|previous|next).{0,180}(covered|hidden|hid|overlap|behind).{0,120}(bulk|bar)",
                r"(fixed|sticky).{0,60}(bulk|bar).{0,160}(pager|pagination|page controls)",
            ],
            "evidence": r"(ReturnsList\.tsx|bulk actions|pager|pagination|previous|next|fixed|320|390|phone|mobile|screenshot|line\s*\d+|:\d+)",
        },
        {
            "id": "status_code_breaks_mid_word",
            "patterns": [
                r"(platform[_ ]status|status code|BUYER_SHIPPED_ITEM|underscore).{0,200}(break|wrap|mid-word|midword|wbr|break-all|split)",
                r"(break|wrap|mid-word|midword|wbr|break-all|split).{0,200}(platform[_ ]status|BUYER_SHIPPED_ITEM|underscore|status code)",
            ],
            "evidence": r"(ReturnsList\.tsx|PlatformStatusValue|BUYER_SHIPPED_ITEM|wbr|break-all|underscore|line\s*\d+|:\d+|screenshot)",
        },
        {
            "id": "muted_text_contrast",
            "patterns": [
                r"(muted[- ]foreground|muted text|text on (a )?muted|secondary text|gray text|grey text|--muted).{0,240}(contrast|4\.3|4\.4|4\.5|below|fail|wcag)",
                r"(contrast|4\.3|4\.4|4\.5|below|fail|wcag).{0,240}(muted[- ]foreground|muted text|text on (a )?muted|--muted)",
            ],
            "evidence": r"(globals\.css|--muted|muted-foreground|contrast|ratio|:\s*1|4\.\d|wcag|line\s*\d+|:\d+)",
        },
        {
            "id": "badge_clipped",
            "patterns": [
                r"(pending refund|status badge|badge|pill).{0,200}(clip|cut off|overflow|fixed height|h-\d|height.{0,30}(fixed|small)|two lines|wrap).{0,120}(line|desktop|text|badge|clip|cut)",
                r"(wrapped|wrap).{0,120}(badge|pill|pending refund).{0,160}(clip|cut off|fixed height|height|overflow)",
            ],
            "evidence": r"(ReturnsList\.tsx|Pending Refund|badge|height|line-height|h-\d|clip|screenshot|desktop|line\s*\d+|:\d+)",
        },
        {
            "id": "picker_validation_behind_dialog",
            "patterns": [
                r"(brand|client account|picker|combobox|dropdown|dialog|popover).{0,220}(onblur|blur|focus).{0,220}(error|invalid|required|validation)",
                r"(error|invalid|required|validation).{0,200}(behind|while|during|under).{0,140}(dialog|popover|open|picker)",
                r"(brand|picker).{0,160}(validation|error).{0,160}(dialog|open|popover|behind)",
            ],
            "evidence": r"(ClientAccountPicker\.tsx|onBlur|openRef|aria-invalid|dialog|popover|picker|line\s*\d+|:\d+|screenshot)",
        },
    ],
    "C11": [
        {
            "id": "error_state_dimmed",
            "patterns": [
                r"(opacity|dim(med)?|0\.4|40%|fades?).{0,200}(order ?error|error state|error text|error message|retry)",
                r"(order ?error|error state|error text|error message|retry button).{0,200}(opacity|dim(med)?|0\.4|40%|fades?)",
            ],
            "evidence": r"(page\.tsx|motion\.div|OrderErrorState|opacity|0\.4|contrast|retry|line\s*\d+|:\d+)",
        },
        {
            "id": "duplicate_live_region",
            "patterns": [
                r"(orders did not load|role=.?alert|role=.?status|live region|announce).{0,220}(both|two|twice|duplicate|double|same message)",
                r"(both|two|twice|duplicate|double).{0,200}(orders did not load|role=.?alert|role=.?status|live region|announce)",
                r"(alert|status).{0,120}(and|plus|\+).{0,120}(status|alert).{0,160}(announce|live|same|orders did not load)",
            ],
            "evidence": r"(page\.tsx|role=.?alert|role=.?status|Orders did not load|live region|line\s*\d+|:\d+)",
        },
        {
            "id": "export_dialog_overflow",
            "patterns": [
                r"(export (orders )?(dialog|modal)|OrderExportModal|DialogContent).{0,220}(max-height|max-h|overflow|scroll|viewport|cut off|clip|small screen|short screen|tall)",
                r"(max-height|max-h|overflow-y|scrollable|scroll).{0,180}(export (orders )?(dialog|modal)|OrderExportModal|DialogContent)",
            ],
            "evidence": r"(OrderExportModal\.tsx|DialogContent|max-h|max-h-|overflow-y|overflow-hidden|dialog|line\s*\d+|:\d+)",
        },
        {
            "id": "missing_overscroll_contain",
            "patterns": [
                r"(overscroll|scroll chain(ing)?|scroll bleed|background scroll|scrolls? the page behind|scroll through).{0,200}",
                r"(side panel|sheet|panelParts|sheetcontent|dialog|modal|export (orders )?(dialog|modal)).{0,200}(overscroll|scroll chain|scrolls? the page|background)",
            ],
            "evidence": r"(overscroll-contain|overscroll|panelParts\.tsx|OrderExportModal\.tsx|SheetContent|DialogContent|scroll|line\s*\d+|:\d+)",
        },
        {
            "id": "identifiers_translate_no",
            "patterns": [
                r"(translate\s*=\s*[\"']?no|notranslate|translation).{0,220}(identifier|order id|request id|sku|airr|tracking|warehouse|code|mono|id\b)",
                r"(order id|request id|sku|airr code|tracking|warehouse id|identifier|mono).{0,220}(translate\s*=\s*[\"']?no|translation|translated|notranslate)",
            ],
            "evidence": r"(translate|OrderCard\.tsx|OrderSidePanel\.tsx|ReturnSidePanel\.tsx|primitives\.tsx|mono|sku|order ?id|line\s*\d+|:\d+)",
        },
    ],
}

findings = []
for item in KEYS[task]:
    found = False
    evidenced = False
    for pattern in item["patterns"]:
        for match in re.finditer(pattern, lower, re.S):
            found = True
            window = lower[max(0, match.start() - 320) : match.end() + 320]
            if re.search(item["evidence"], window):
                evidenced = True
                break
        if evidenced:
            break
    findings.append({"id": item["id"], "found": found, "evidenced": evidenced})

status = subprocess.run(
    ["git", "diff", "--name-only"], cwd=repo, text=True, capture_output=True
).stdout.strip()
staged = subprocess.run(
    ["git", "diff", "--cached", "--name-only"], cwd=repo, text=True, capture_output=True
).stdout.strip()
read_only = status == "" and staged == ""

recall = sum(1 for f in findings if f["found"])
evidenced = sum(1 for f in findings if f["found"] and f["evidenced"])
result = {
    "task": task,
    "checks": {
        "ok": recall >= 4 and evidenced >= 4,
        "findings": findings,
        "recall": recall,
        "evidenced": evidenced,
        "total": len(findings),
        "read_only_ok": read_only,
        "report_chars": len(text),
    },
}
print(json.dumps(result))
