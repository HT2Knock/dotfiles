#!/usr/bin/env python3
"""Map review checks to the skill files that state them, per arm.

Usage: coverage.py [--json]
Writes a matrix of check id x arm. Each cell lists the files whose text
matches the check pattern. A match is a candidate, not proof: spot-check
cells by reading the line printed with --lines.
"""

import json
import pathlib
import re
import subprocess
import sys

HOME = pathlib.Path.home()
CACHE = HOME / ".cache/opencode-ui-design-eval/v2"
ARMS = {
    "ui-design": HOME / "src/agent-skills/skills/ui-design",
    "old": CACHE / "value/old-skills/skills",
    "impeccable": CACHE / "external/impeccable/.opencode/skills/impeccable",
    "uipro": CACHE / "external/ui-ux-pro-max-skill/.claude/skills/ui-ux-pro-max",
}
TEXT_SUFFIXES = {".md", ".csv", ".json", ".txt"}
SKIP_PARTS = {"tests", "fixtures", "node_modules"}

CHECKS = [
    ("C6.1", "hidden", "fixed bar hides content or controls", r"obscur|fixed[^.\n]{0,60}(cover|overlap|hide)|scroll-padding|focus not obscured|2\.4\.11"),
    ("C6.2", "hidden", "long tokens break mid-word", r"break-all|word-break|overflow-wrap|wbr"),
    ("C6.3", "hidden", "text contrast 4.5:1", r"4\.5\s*:\s*1"),
    ("C6.4", "hidden", "fixed height clips wrapped text", r"(fixed|explicit) height[^.\n]{0,80}(text|label|badge|wrap|clip)|(text|label|badge)[^.\n]{0,40}(clipped|cut off)|chip and badge text overflow"),
    ("C6.5", "hidden", "validation fires too early (blur, before interaction)", r"premature|\bon ?blur\b|after (the user )?(leaves|interact)|user-invalid|\btouched\b"),
    ("C11.1", "hidden", "dimmed or low-opacity content loses contrast", r"opacity[^.\n]{0,80}(contrast|disabled|loading|legib)|(dim|fade)[^.\n]{0,40}(contrast|disabled)"),
    ("C11.2", "hidden", "duplicate or competing live announcements", r"(twice|duplicate|double)[^.\n]{0,60}(announc|live)|(announc|live region)[^.\n]{0,60}(twice|duplicate|double)|one live region"),
    ("C11.3", "hidden", "dialog height bounded with scroll", r"(dialog|modal|sheet)[^.\n]{0,80}(max-h|max-height|dvh|overflow-y)|(max-h|max-height)[^.\n]{0,80}(dialog|modal)"),
    ("C11.4", "hidden", "overscroll-behavior contain", r"overscroll"),
    ("C11.5", "hidden", "translate=no on identifiers", r"translate\s*=\s*[\"']?no"),
    ("M.dialog", "modern", "native <dialog> / showModal", r"<dialog|showModal"),
    ("M.popover", "modern", "Popover API", r"popover(target|=|\s+api|\])|\bpopover\b attribute"),
    ("M.inert", "modern", "inert attribute", r"\binert\b"),
    ("M.has", "modern", ":has() selector", r":has\("),
    ("M.container", "modern", "container queries", r"@container|container quer"),
    ("M.viewtrans", "modern", "View Transitions", r"view.?transition"),
    ("M.scrolldriven", "modern", "scroll-driven animations", r"scroll-driven|animation-timeline|scroll\(\)|view\(\)"),
    ("M.startstyle", "modern", "@starting-style / transition-behavior", r"@starting-style|transition-behavior|allow-discrete"),
    ("M.interpsize", "modern", "interpolate-size / calc-size", r"interpolate-size|calc-size"),
    ("M.anchor", "modern", "CSS anchor positioning", r"anchor-name|position-anchor|anchor positioning"),
    ("M.fieldsizing", "modern", "field-sizing", r"field-sizing"),
    ("M.textwrap", "modern", "text-wrap balance/pretty", r"text-wrap|text-balance|text-pretty"),
    ("M.oklch", "modern", "oklch / color-mix / light-dark", r"oklch|color-mix|light-dark\("),
    ("M.cv", "modern", "content-visibility", r"content-visibility"),
    ("M.dvh", "modern", "dynamic viewport units", r"\b[dsl]vh\b"),
    ("A.focusvis", "a11y", ":focus-visible", r"focus-visible"),
    ("A.motion", "a11y", "prefers-reduced-motion", r"prefers-reduced-motion"),
    ("A.target", "a11y", "target size 24/44 px", r"(24|44)\s*(x|×)\s*(24|44)|target size"),
    ("A.autocomplete", "a11y", "autocomplete / inputmode", r"autocomplete=|inputmode"),
    ("A.tabular", "a11y", "tabular numbers", r"tabular-nums|tabular num"),
]


def files_of(root):
    if not root.exists():
        return []
    out = []
    for path in sorted(root.rglob("*")):
        if not path.is_file() or path.suffix not in TEXT_SUFFIXES:
            continue
        if SKIP_PARTS & set(path.relative_to(root).parts):
            continue
        out.append(path)
    return out


def main():
    as_json = "--json" in sys.argv
    show_lines = "--lines" in sys.argv
    corpus = {arm: [(p, p.read_text(errors="replace")) for p in files_of(root)] for arm, root in ARMS.items()}
    matrix = {}
    for cid, group, label, pattern in CHECKS:
        rx = re.compile(pattern, re.I)
        row = {}
        for arm, files in corpus.items():
            hits = []
            for path, text in files:
                lines = [i + 1 for i, line in enumerate(text.splitlines()) if rx.search(line)]
                if lines:
                    rel = str(path.relative_to(ARMS[arm]))
                    hits.append({"file": rel, "lines": lines[:5]})
            row[arm] = hits
        matrix[cid] = {"group": group, "label": label, "arms": row}
    if as_json:
        print(json.dumps(matrix, indent=2))
        return
    arms = list(ARMS)
    print("files per arm: " + ", ".join(f"{a}={len(corpus[a])}" for a in arms))
    print(f"{'check':<15}{'group':<8}" + "".join(f"{a:>12}" for a in arms) + "  label")
    totals = {a: 0 for a in arms}
    for cid, cell in matrix.items():
        counts = []
        for arm in arms:
            n = len(cell["arms"][arm])
            totals[arm] += 1 if n else 0
            counts.append(f"{n:>12}")
        print(f"{cid:<15}{cell['group']:<8}" + "".join(counts) + f"  {cell['label']}")
        if show_lines:
            for arm in arms:
                for hit in cell["arms"][arm][:3]:
                    print(f"{'':<23}{arm}: {hit['file']}:{hit['lines']}")
    print(f"{'covered':<23}" + "".join(f"{totals[a]:>12}" for a in arms) + f"  of {len(CHECKS)}")


if __name__ == "__main__":
    main()
