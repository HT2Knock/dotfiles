#!/usr/bin/env python3
"""Detector score and typecheck for build mode tasks."""

import json
import os
import pathlib
import re
import subprocess
import sys

HERE = pathlib.Path(__file__).resolve().parent
EVAL_ROOT = HERE.parent

SOURCE_EXT = (".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".css")
TOKEN_FILES = {"src/app/globals.css", "src/app/tailwind3-palette.css"}

CLASS_ORDER = [
    "raw_color",
    "arbitrary_value",
    "font_size",
    "bold_weight",
    "gradient",
    "glow",
    "border_strip",
    "eyebrow",
    "sparkle",
    "emoji",
    "filler",
    "decorative_pulse",
]

RAW_COLOR_RE = re.compile(
    r"#[0-9a-fA-F]{3,8}\b|(?<![a-zA-Z])(?:rgba?|hsla?|oklch|oklab|hwb|lab|lch|color)\([^)\n]*\)"
)
COLOR_VALUE_RE = re.compile(
    r"^(?:#|(?:rgba?|hsla?|oklch|oklab|hwb|lab|lch|color|color-mix)\()"
)
ARBITRARY_RE = re.compile(r"(?<![\w-])([a-zA-Z][a-zA-Z0-9-]*)-\[([^\]\n]+)\]")
EXCLUDED_ARB_UTIL = {
    "data",
    "aria",
    "group",
    "peer",
    "has",
    "not",
    "supports",
    "nth",
    "min",
    "max",
    "in",
    "starting",
    "before",
    "after",
    "placeholder",
    "file",
    "marker",
    "selection",
    "first",
    "last",
    "only",
    "odd",
    "even",
    "open",
    "closed",
    "checked",
    "disabled",
    "enabled",
    "focus",
    "hover",
    "active",
    "visited",
    "target",
    "required",
    "valid",
    "invalid",
    "default",
    "optional",
    "dark",
    "rtl",
    "ltr",
    "print",
    "motion-safe",
    "motion-reduce",
    "contrast-more",
    "contrast-less",
    "portrait",
    "landscape",
    "details-content",
    "user-valid",
    "user-invalid",
    "autofill",
    "read-only",
    "indeterminate",
    "empty",
}
NAMED_TEXT_RE = re.compile(
    r"(?<![\w-])text-(xs|sm|base|lg|xl|2xl|3xl|4xl|5xl|6xl|7xl|8xl|9xl)(?![\w-])"
)
CSS_FONT_SIZE_RE = re.compile(r"font-size\s*:\s*([^;}\n]+)", re.I)
BOLD_CLASS_RE = re.compile(
    r"(?<![\w-])(?:[a-zA-Z0-9_-]+:)*!?font-(?:bold|extrabold|black)(?![\w-])"
)
BOLD_ARB_FONT_RE = re.compile(
    r"(?<![\w-])(?:[a-zA-Z0-9_-]+:)*!?font-\[(?:[7-9]00|bold|bolder)\](?![\w-])"
)
BOLD_CSS_RE = re.compile(r"font-weight\s*:\s*(?:700|800|900|bold|bolder)\b", re.I)
BOLD_STYLE_RE = re.compile(
    r"fontWeight\s*:\s*[\"']?(?:700|800|900|\"bold\"|'bold'|\"bolder\"|'bolder'|bold|bolder)[\"']?",
    re.I,
)
GRADIENT_RE = re.compile(
    r"(?<![\w-])bg-(?:gradient|linear|radial|conic)-[a-zA-Z0-9-]+|(?:linear|radial|conic)-gradient\s*\("
)
SHADOW_ARB_RE = re.compile(
    r"(?<![\w-])(?:[a-zA-Z0-9_-]+:)*!?shadow-\[([^\]\n]+)\](?![\w-])"
)
SHADOW_COLORED_RE = re.compile(
    r"(?<![\w-])(?:[a-zA-Z0-9_-]+:)*!?shadow-"
    r"(?:black|white|primary|secondary|accent|destructive|success|warning|info|danger|"
    r"slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|"
    r"cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)(?:-\d{2,3})?(?:\/\d+)?(?![\w-])"
)
DROP_SHADOW_ARB_RE = re.compile(
    r"(?<![\w-])(?:[a-zA-Z0-9_-]+:)*!?drop-shadow-\[([^\]\n]+)\](?![\w-])"
)
TEXT_SHADOW_RE = re.compile(r"text-shadow\s*:", re.I)
BOX_SHADOW_CSS_RE = re.compile(
    r"box-shadow\s*:\s*[^;{}\n]*(?:#[0-9a-fA-F]{3,8}|rgba?\(|hsla?\(|oklch\(|oklab\(|color\()",
    re.I,
)
BLUR_GLOW_RE = re.compile(
    r"(?<!backdrop-)(?<![\w-])(?:[a-zA-Z0-9_-]+:)*!?blur-(?:2xl|3xl|\[[^\]\n]+\])"
)
COLOR_NAME_RE = re.compile(
    r"(?:black|white|slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|"
    r"emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|primary|secondary|"
    r"accent|destructive|success|warning|info|danger)",
    re.I,
)
BORDER_TOKEN_RE = re.compile(r"(?<![\w-])border-l-(?:\[[^\]\n]+\]|[a-zA-Z0-9-]+(?:\/\d+)?)")
BORDER_CSS_RE = re.compile(r"border-left\s*:\s*([^;{}\n]+)", re.I)
BORDER_NEUTRAL = {
    "border",
    "input",
    "muted",
    "background",
    "foreground",
    "transparent",
    "current",
    "ring",
    "none",
}
CLASS_ATTR_RE = re.compile(
    r"className\s*=\s*(?:\"([^\"]*)\"|'([^']*)'|`([^`]*)`|\{([^}]*)\})"
)
SMALL_TEXT_RE = re.compile(
    r"\btext-(?:xs|sm)\b|\btext-\[(?:\d+(?:\.\d+)?(?:px|rem|em))\]"
)
HEADING_RE = re.compile(r"<h[1-6][\s>]")
SPARKLE_RE = re.compile(r"\bSparkles?\b|✨")
EMOJI_RE = re.compile(r"[\U0001F000-\U0001FAFF\u2600-\u27BF\u2B00-\u2BFF]")
FILLER_RE = re.compile(
    r"\b(?:seamless(?:ly)?|effortless(?:ly)?|supercharge(?:s|d|ing)?|unlock(?:s|ed|ing)?|"
    r"elevate(?:s|d|ing)?|empower(?:s|ed|ing|ment)?|revolutionize(?:s|d|ing)?)\b",
    re.I,
)
PULSE_RE = re.compile(
    r"(?<![\w-])(?:[a-zA-Z0-9_-]+:)*animate-(?:pulse|ping)(?![\w-])"
)


def is_source_path(path):
    if not path.startswith("src/"):
        return False
    if not path.endswith(SOURCE_EXT) or path.endswith(".d.ts"):
        return False
    parts = path.split("/")
    if "__tests__" in parts or "tests" in parts:
        return False
    name = parts[-1]
    if ".test." in name or ".spec." in name:
        return False
    return True


def git(fixture, args):
    return subprocess.run(
        ["git", *args], cwd=fixture, text=True, capture_output=True, check=True
    ).stdout


def base_commit(fixture, run_base):
    if run_base is not None:
        base_file = pathlib.Path(run_base) / "base.sha"
        if base_file.exists():
            value = base_file.read_text().strip()
            if value:
                return value
    roots = git(fixture, ["rev-list", "--max-parents=0", "HEAD"]).split()
    if not roots:
        raise RuntimeError("fixture has no git commits")
    return roots[-1]


def changed_source_files(fixture, base):
    files = {}
    diff = git(fixture, ["diff", "--unified=0", "--no-color", "--no-ext-diff", base, "--", "src"])
    current = None
    new_line = 0
    for line in diff.splitlines():
        if line.startswith("+++ "):
            path = line[4:].strip()
            current = path[2:] if path.startswith("b/") else None
            if current and is_source_path(current):
                files.setdefault(current, set())
            else:
                current = None
            continue
        if line.startswith("@@ "):
            match = re.search(r"\+(\d+)(?:,(\d+))?", line)
            new_line = int(match.group(1)) if match else 0
            continue
        if current is None:
            continue
        if line.startswith("+") and not line.startswith("+++"):
            files[current].add(new_line)
            new_line += 1
        elif line.startswith("-") and not line.startswith("---"):
            continue
        elif line.startswith(" ") or line == "":
            new_line += 1
    untracked = git(fixture, ["ls-files", "--others", "--exclude-standard", "--", "src"])
    for path in untracked.splitlines():
        path = path.strip()
        if not path or not is_source_path(path):
            continue
        target = pathlib.Path(fixture) / path
        if not target.is_file():
            continue
        try:
            count = len(target.read_text(errors="replace").splitlines())
        except OSError:
            continue
        files[path] = set(range(1, count + 1))

    out = []
    for path in sorted(files):
        added = files[path]
        if not added:
            continue
        target = pathlib.Path(fixture) / path
        if not target.is_file():
            continue
        try:
            lines = target.read_text(errors="replace").splitlines()
        except OSError:
            continue
        if lines:
            out.append({"path": path, "lines": lines, "added": added})
    return out


def is_color_value(value):
    text = value.strip()
    if text.startswith("["):
        text = text[1:].strip()
    if text.startswith("'") or text.startswith('"'):
        text = text[1:]
    if COLOR_VALUE_RE.match(text):
        return True
    if text.startswith("color:"):
        return True
    return False


def colored_shadow_value(value):
    return bool(
        RAW_COLOR_RE.search(value)
        or COLOR_NAME_RE.search(value)
        or "var(--color-" in value
    )


def border_tokens_in_line(line):
    widths = 0
    colors = 0
    for match in BORDER_TOKEN_RE.finditer(line):
        token = match.group(0)[len("border-l-") :]
        if token.startswith("["):
            inner = token[1:-1].strip()
            if is_color_value(inner) or COLOR_NAME_RE.fullmatch(inner or ""):
                colors += 1
            elif re.fullmatch(r"\d+(?:\.\d+)?(?:px|rem|em)", inner):
                number = float(re.match(r"\d+(?:\.\d+)?", inner).group(0))
                unit = re.search(r"(px|rem|em)$", inner).group(1)
                px = number * (16 if unit != "px" else 1)
                if px >= 2:
                    widths += 1
            continue
        plain = token.split("/", 1)[0]
        if re.fullmatch(r"[2-8]", plain):
            widths += 1
            continue
        if plain in BORDER_NEUTRAL or plain in {"0", "px", "auto", "full"}:
            continue
        if re.fullmatch(r"[a-zA-Z][a-zA-Z0-9-]*", plain):
            colors += 1
    return widths > 0 and colors > 0


def border_css_in_line(line):
    for match in BORDER_CSS_RE.finditer(line):
        value = match.group(1)
        width = re.search(r"(?:^|\s)([0-9.]+)(px)?\s+solid\b", value)
        if not width:
            continue
        number = float(width.group(1))
        unit = width.group(2) or ""
        px = number * (16 if unit in ("rem", "em") else 1)
        if px < 2:
            continue
        if re.search(r"transparent|currentcolor|none\b", value, re.I):
            continue
        return True
    return False


def line_of_offset(starts, offset):
    low, high = 0, len(starts) - 1
    while low < high:
        mid = (low + high + 1) // 2
        if starts[mid] <= offset:
            low = mid
        else:
            high = mid - 1
    return low + 1


def score_files(files):
    counts = {name: 0 for name in CLASS_ORDER}
    details = {name: [] for name in CLASS_ORDER}
    font_sizes = set()

    def add(name, path, line, extra=None):
        counts[name] += 1
        if len(details[name]) < 40:
            details[name].append(
                f"{path}:{line}" + (f" {extra}" if extra else "")
            )

    for item in files:
        path = item["path"]
        lines = item["lines"]
        added = item["added"]
        is_tsx = path.endswith((".tsx", ".jsx"))
        is_css = path.endswith(".css")
        token_file = path in TOKEN_FILES
        full_text = "\n".join(lines)
        starts = [0]
        for line in lines:
            starts.append(starts[-1] + len(line) + 1)

        for number in sorted(added):
            if number < 1 or number > len(lines):
                continue
            line = lines[number - 1]
            if not line.strip():
                continue

            if not token_file:
                for _ in RAW_COLOR_RE.finditer(line):
                    add("raw_color", path, number)

            if is_css:
                for match in CSS_FONT_SIZE_RE.finditer(line):
                    value = match.group(1).strip().lower()
                    if value:
                        font_sizes.add(f"css:{value}")

            for match in ARBITRARY_RE.finditer(line):
                util = match.group(1)
                value = match.group(2)
                if util in EXCLUDED_ARB_UTIL:
                    continue
                if is_color_value(value):
                    continue
                add("arbitrary_value", path, number)
                if util == "text":
                    font_sizes.add(f"arb:{value.strip().lower()}")

            for match in NAMED_TEXT_RE.finditer(line):
                font_sizes.add(f"tw:{match.group(1)}")

            bold_hits = 0
            bold_hits += len(BOLD_CLASS_RE.findall(line))
            bold_hits += len(BOLD_ARB_FONT_RE.findall(line))
            bold_hits += len(BOLD_CSS_RE.findall(line))
            bold_hits += len(BOLD_STYLE_RE.findall(line))
            for _ in range(bold_hits):
                add("bold_weight", path, number)

            for _ in GRADIENT_RE.finditer(line):
                add("gradient", path, number)

            for match in SHADOW_ARB_RE.finditer(line):
                if colored_shadow_value(match.group(1)):
                    add("glow", path, number)
            for _ in SHADOW_COLORED_RE.finditer(line):
                add("glow", path, number)
            for match in DROP_SHADOW_ARB_RE.finditer(line):
                if colored_shadow_value(match.group(1)):
                    add("glow", path, number)
            for _ in TEXT_SHADOW_RE.finditer(line):
                add("glow", path, number)
            for _ in BOX_SHADOW_CSS_RE.finditer(line):
                add("glow", path, number)
            for _ in BLUR_GLOW_RE.finditer(line):
                add("glow", path, number)

            if border_tokens_in_line(line) or (is_css and border_css_in_line(line)):
                add("border_strip", path, number)

            if is_css:
                continue

            for _ in SPARKLE_RE.finditer(line):
                add("sparkle", path, number)

            if is_tsx:
                for _ in EMOJI_RE.finditer(line):
                    add("emoji", path, number)

            for _ in FILLER_RE.finditer(line):
                add("filler", path, number)

            if path.lower().split("/")[-1].find("skeleton") < 0 and path.lower().split("/")[-1].find("loading") < 0:
                window = "\n".join(lines[max(0, number - 5) : min(len(lines), number + 4)]).lower()
                skip_context = bool(re.search(r"skeleton|loading|aria-busy|shimmer", window))
                if not skip_context:
                    for _ in PULSE_RE.finditer(line):
                        add("decorative_pulse", path, number)

        for match in CLASS_ATTR_RE.finditer(full_text):
            class_text = next((g for g in match.groups() if g is not None), "")
            if not class_text:
                continue
            if not re.search(r"\buppercase\b", class_text):
                continue
            if not re.search(r"\btracking-[a-zA-Z0-9\[\]._-]+", class_text):
                continue
            if not SMALL_TEXT_RE.search(class_text):
                continue
            tail = full_text[match.end() : match.end() + 600]
            heading = HEADING_RE.search(tail)
            if not heading:
                continue
            start_line = line_of_offset(starts, match.start())
            end_line = line_of_offset(starts, match.end() + heading.end())
            if any(line in added for line in range(start_line, end_line + 1)):
                add("eyebrow", path, start_line)

    distinct = len(font_sizes)
    counts["font_size"] = max(0, distinct - 4)
    total = sum(counts.values())
    return {
        "counts": counts,
        "total": total,
        "font_size_distinct": distinct,
        "font_sizes": sorted(font_sizes),
        "details": details,
    }


def run_shots(task, fixture, run_base, timeout=240):
    if run_base is None:
        return {"ok": False, "error": "no run_base"}
    preview_file = pathlib.Path(run_base) / "preview.json"
    if not preview_file.exists():
        return {"ok": False, "error": "no preview.json"}
    script = HERE / "build_shot.mjs"
    try:
        proc = subprocess.run(
            ["node", str(script), task, str(fixture), str(run_base)],
            cwd=fixture,
            text=True,
            capture_output=True,
            timeout=timeout,
        )
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": f"build_shot timeout after {timeout}s"}
    lines = [line for line in proc.stdout.splitlines() if line.strip()]
    info = {"ok": proc.returncode == 0, "returncode": proc.returncode}
    if lines:
        try:
            info.update(json.loads(lines[-1]))
        except Exception:
            info["stdout"] = lines[-1][:500]
    if proc.returncode != 0:
        info["stderr"] = proc.stderr[-1000:]
    shots_json = pathlib.Path(run_base) / "shots" / "shots.json"
    if shots_json.exists():
        try:
            info["pages"] = json.loads(shots_json.read_text())
        except Exception:
            pass
    for name in ("desktop", "mobile"):
        path = pathlib.Path(run_base) / "shots" / f"{name}.png"
        info[f"{name}_exists"] = path.exists()
        if path.exists():
            info[f"{name}_bytes"] = path.stat().st_size
    return info


def run_typecheck(fixture, timeout=240):
    env = os.environ.copy()
    env["NEXT_TELEMETRY_DISABLED"] = "1"
    env["NO_UPDATE_NOTIFIER"] = "1"
    try:
        proc = subprocess.run(
            ["npm", "run", "typecheck"],
            cwd=fixture,
            env=env,
            text=True,
            capture_output=True,
            timeout=timeout,
        )
    except subprocess.TimeoutExpired:
        return False, f"typecheck timeout after {timeout}s"
    if proc.returncode == 0:
        return True, None
    output = (proc.stdout + "\n" + proc.stderr).strip()
    return False, output[-1500:]


def run_build_check(task, fixture, run_base=None, shots=True, typecheck=True):
    fixture = pathlib.Path(fixture)
    files = changed_source_files(fixture, base_commit(fixture, run_base))
    score = score_files(files)
    result = {
        "task": task,
        "mode": "build",
        "files": [item["path"] for item in files],
        "counts": score["counts"],
        "total": score["total"],
        "font_size_distinct": score["font_size_distinct"],
        "font_sizes": score["font_sizes"],
        "details": {key: value for key, value in score["details"].items() if value},
    }
    if shots:
        result["shots"] = run_shots(task, fixture, run_base)
    if typecheck:
        type_ok, error = run_typecheck(fixture)
        result["typecheck_ok"] = type_ok
        result["ok"] = type_ok
        if error:
            result["typecheck_error"] = error
    return result


def main():
    task = sys.argv[1]
    fixture = sys.argv[2]
    run_base = sys.argv[3] if len(sys.argv) > 3 else None
    try:
        result = run_build_check(task, fixture, run_base)
    except Exception as error:
        result = {"task": task, "error": f"build check failed: {error}"}
    print(json.dumps(result))


if __name__ == "__main__":
    main()
