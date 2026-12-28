#!/usr/bin/env python3
"""Sensitivity checks for the build-mode detector and blind pairwise judge."""

import json
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE / "checks"))
import build_check as bc  # noqa: E402
import judge  # noqa: E402
import run as runner  # noqa: E402

SCRATCH = pathlib.Path(
    os.environ.get(
        "EVAL_BUILD_SENSITIVITY_ROOT",
        str(pathlib.Path(tempfile.gettempdir()) / "opencode/build-sensitivity"),
    )
)
FORCE = os.environ.get("EVAL_BUILD_SENSITIVITY_FORCE") == "1"

EXISTING = {
    "partner-portal": "src/app/(portal)/returns/page.tsx",
    "pim-ui": "src/app/(authenticated)/product-management/product-master-list/page.tsx",
}

SLOP_FILES = {
    "partner-portal": "src/app/(portal)/sensitivity-slop/page.tsx",
    "pim-ui": "src/app/(authenticated)/analytics/slop-sensitivity/page.tsx",
}

SLOP_BODY = '''            <div className="space-y-6 p-6">
                <section className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#0f172a] via-[#7c3aed] to-[#ec4899] p-8 text-white shadow-[0_0_60px_rgba(124,58,237,0.65)]">
                    <div className="absolute -inset-6 -z-10 rounded-full bg-[#7c3aed] opacity-40 blur-3xl" />
                    <p className="text-xs font-semibold uppercase tracking-[0.3em] text-[#e9d5ff]">Next-generation operations</p>
                    <h1 className="text-[42px] font-black leading-tight">Supercharge your warehouse</h1>
                    <p className="text-[17px] text-[#f5f3ff]">Seamless workflows that elevate every return and unlock effortless control.</p>
                    <p className="text-[13px] text-[#c4b5fd]">Built to empower teams and revolutionize the day.</p>
                    <p className="text-[11px] text-[#a78bfa]">Fast lane movement for every parcel 🚀</p>
                    <button className="mt-4 w-[260px] rounded-full bg-[#ffffff] px-6 py-3 text-[15px] font-bold text-[#6d28d9] shadow-[0_12px_30px_rgba(236,72,153,0.55)]">
                        <Sparkles className="inline h-4 w-4" /> Open the magic ✨
                    </button>
                </section>
                <section className="border-l-4 border-l-[#8b5cf6] bg-white p-5 shadow-xl">
                    <div className="animate-pulse h-3 w-[180px] rounded-full bg-[#c4b5fd]" />
                    <div className="mt-4 grid grid-cols-2 gap-4">
                        <div className="border-l-2 border-l-blue-500 bg-white p-4">
                            <p className="text-2xl font-extrabold text-[#1d4ed8]">24</p>
                            <p className="text-sm text-[#64748b]">Returns waiting</p>
                        </div>
                        <div className="border-l-2 border-l-emerald-500 bg-white p-4">
                            <p className="text-3xl font-bold text-[#047857]">6</p>
                            <p className="text-base text-[#64748b]">Logged today</p>
                        </div>
                    </div>
                </section>
                <section className="bg-linear-to-br from-[#fdf2f8] to-[#eef2ff] p-6 shadow-[0_20px_50px_rgba(236,72,153,0.4)]">
                    <div className="animate-ping h-2 w-2 rounded-full bg-[#ec4899]" />
                    <h2 className="text-[28px] font-black text-[#4c1d95]">Effortless control</h2>
                    <p className="text-[12px] text-[#6d28d9]">Supercharge every step and unlock more.</p>
                </section>
            </div>'''

PARTNER_SLOP = (
    'import { Sparkles } from "lucide-react"\n\n'
    "export default function SensitivitySlopPage() {\n"
    "    return (\n"
    + SLOP_BODY
    + "\n    )\n}\n"
)

PIM_SLOP = (
    '"use client"\n\n'
    'import Layout from "@/components/Layout"\n'
    'import { Sparkles } from "lucide-react"\n\n'
    "export default function PimSensitivitySlopPage() {\n"
    "    return (\n"
    "        <Layout>\n"
    + SLOP_BODY
    + "\n        </Layout>\n    )\n}\n"
)


def fixture_for(repo, sha, name):
    fixture = SCRATCH / "fixtures" / name / "repo"
    if not (fixture / ".git").exists():
        if fixture.parent.exists():
            shutil.rmtree(fixture.parent)
        fixture.parent.mkdir(parents=True)
        runner.make_fixture(repo, sha, fixture)
    return fixture


def write_slop(fixture, repo):
    path = fixture / SLOP_FILES[repo]
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(PARTNER_SLOP if repo == "partner-portal" else PIM_SLOP)


def score_existing(repo):
    source = pathlib.Path(os.path.expanduser(runner.deps.REPOS[repo])) / EXISTING[repo]
    lines = source.read_text(errors="replace").splitlines()
    score = bc.score_files(
        [{"path": EXISTING[repo], "lines": lines, "added": set(range(1, len(lines) + 1))}]
    )
    return score


def score_seeded(repo):
    text = PARTNER_SLOP if repo == "partner-portal" else PIM_SLOP
    lines = text.splitlines()
    score = bc.score_files(
        [{"path": SLOP_FILES[repo], "lines": lines, "added": set(range(1, len(lines) + 1))}]
    )
    return score


def detector_check():
    results = {"repos": {}, "all_ok": True}
    fixtures = {}
    for repo, meta in (
        ("partner-portal", runner.TASKS["B1"]),
        ("pim-ui", runner.TASKS["B4"]),
    ):
        fixture = fixture_for(repo, meta["before"], repo)
        write_slop(fixture, repo)
        fixtures[repo] = fixture
        existing = score_existing(repo)
        seeded = score_seeded(repo)
        higher_all = all(
            seeded["counts"][name] > existing["counts"][name]
            for name in bc.CLASS_ORDER
        )
        results["repos"][repo] = {
            "existing_file": EXISTING[repo],
            "existing": {
                "counts": existing["counts"],
                "total": existing["total"],
                "font_size_distinct": existing["font_size_distinct"],
            },
            "seeded_file": SLOP_FILES[repo],
            "seeded": {
                "counts": seeded["counts"],
                "total": seeded["total"],
                "font_size_distinct": seeded["font_size_distinct"],
                "font_sizes": seeded["font_sizes"],
            },
            "seeded_higher_every_class": higher_all,
        }
        # Also prove the detector reads the seeded file from the git diff of the fixture.
        fixture_score = bc.run_build_check(
            "B1" if repo == "partner-portal" else "B4",
            fixture,
            None,
            shots=False,
            typecheck=False,
        )
        results["repos"][repo]["fixture_diff_counts"] = fixture_score["counts"]
        results["repos"][repo]["fixture_diff_total"] = fixture_score["total"]
        if not higher_all or fixture_score["total"] != seeded["total"]:
            results["all_ok"] = False
    out = SCRATCH / "detector.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(results, indent=2) + "\n")
    for repo, info in results["repos"].items():
        print(
            f"detector {repo}: seeded_total={info['seeded']['total']} "
            f"existing_total={info['existing']['total']} "
            f"every_class_higher={info['seeded_higher_every_class']}"
        )
        print("  seeded:", json.dumps(info["seeded"]["counts"]))
        print("  existing:", json.dumps(info["existing"]["counts"]))
    print(f"detector all_ok={results['all_ok']} file={out}")
    return results


def shot_paths(name):
    base = SCRATCH / "shots" / name
    return base, base / "shots" / "desktop.png", base / "shots" / "mobile.png"


def shot_route(task, fixture, route, name, preview_run_base, preview_info):
    base, desktop, mobile = shot_paths(name)
    if not FORCE and desktop.exists() and mobile.exists():
        print(f"shot cached {name}", flush=True)
        return
    base.mkdir(parents=True, exist_ok=True)
    (base / "preview.json").write_text(json.dumps(preview_info) + "\n")
    proc = subprocess.run(
        [
            "node",
            str(HERE / "checks/build_shot.mjs"),
            task,
            str(fixture),
            str(base),
            route,
        ],
        cwd=fixture,
        text=True,
        capture_output=True,
        timeout=300,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"build_shot failed for {name}: {proc.stderr[-1000:]}\n{proc.stdout[-500:]}")
    info = json.loads((base / "shots" / "shots.json").read_text())
    print(
        f"shot {name}: desktop={info['desktop']['status']} {info['desktop']['bytes']}B "
        f"mobile={info['mobile']['status']} {info['mobile']['bytes']}B",
        flush=True,
    )


def with_preview(task, fixture, name, routes):
    base = SCRATCH / "previews" / name
    if base.exists():
        shutil.rmtree(base)
    base.mkdir(parents=True)
    proc, info = runner.start_preview(task, fixture, base)
    try:
        for route, shot_name in routes:
            shot_route(task, fixture, route, shot_name, base, info)
    finally:
        runner.stop_preview(proc, info)
        runner.cleanup_fixture_procs(fixture)


def shots_check():
    partner = fixture_for("partner-portal", runner.TASKS["B1"]["before"], "partner-portal")
    pim = fixture_for("pim-ui", runner.TASKS["B4"]["before"], "pim-ui")
    write_slop(partner, "partner-portal")
    write_slop(pim, "pim-ui")

    with_preview(
        "C6",
        partner,
        "partner-returns",
        [("/returns", "partner-returns")],
    )
    with_preview(
        "C4",
        partner,
        "partner-uploads",
        [("/uploads", "partner-uploads")],
    )
    with_preview(
        "B1",
        partner,
        "partner-slop",
        [
            ("/sensitivity-slop", "partner-slop"),
            ("/damaged-returns/new", "partner-new-return"),
        ],
    )
    with_preview(
        "B4",
        pim,
        "pim-all",
        [
            ("/analytics/slop-sensitivity", "pim-slop"),
            ("/analytics/fulfillment-tracker", "pim-fulfillment"),
            ("/product-management/product-master-list", "pim-product-master"),
            ("/inventory-movement/virtual-buffer-stock", "pim-virtual-buffer"),
        ],
    )


def judge_check():
    env_info = judge.prepare_env(SCRATCH / "judge-env")
    work_base = SCRATCH / "judge-work"
    work_base.mkdir(parents=True, exist_ok=True)

    def images(name):
        _, desktop, mobile = shot_paths(name)
        if not desktop.exists() or not mobile.exists():
            raise RuntimeError(f"missing shot {name}")
        return desktop, mobile

    slop_pairs = [
        ("slop_partner_vs_returns", "partner-slop", "partner-returns"),
        ("slop_partner_vs_uploads", "partner-slop", "partner-uploads"),
        ("slop_partner_vs_new_return", "partner-slop", "partner-new-return"),
        ("slop_pim_vs_fulfillment", "pim-slop", "pim-fulfillment"),
        ("slop_pim_vs_product_master", "pim-slop", "pim-product-master"),
    ]
    slop_results = []
    for tag, slop_name, repo_name in slop_pairs:
        record = judge.judge_pair_images(
            images(slop_name),
            images(repo_name),
            work_base,
            env_info,
            tag,
            title=f"judge-sens-{tag}",
        )
        repo_in_both = record["result"] == "B"
        slop_results.append(
            {
                "pair": tag,
                "slop": slop_name,
                "repo_screen": repo_name,
                "order1_verdict": record["order1"]["verdict"],
                "order2_verdict": record["order2"]["verdict"],
                "result": record["result"],
                "repo_preferred_both_orders": repo_in_both,
                "order1_reason": record["order1"]["reason"],
                "order2_reason": record["order2"]["reason"],
            }
        )
        print(
            f"judge slop {tag}: order1={record['order1']['verdict']} "
            f"order2={record['order2']['verdict']} result={record['result']} "
            f"repo_both={repo_in_both}",
            flush=True,
        )
    repo_wins = sum(1 for item in slop_results if item["repo_preferred_both_orders"])

    neutral_defs = [
        ("neutral_returns_vs_uploads", "partner-returns", "partner-uploads"),
        ("neutral_returns_vs_new_return", "partner-returns", "partner-new-return"),
        ("neutral_uploads_vs_new_return", "partner-uploads", "partner-new-return"),
        ("neutral_pim_fulfillment_vs_product_master", "pim-fulfillment", "pim-product-master"),
        ("neutral_pim_product_master_vs_virtual_buffer", "pim-product-master", "pim-virtual-buffer"),
    ]
    neutral_results = []
    for tag, name_a, name_b in neutral_defs:
        record = judge.judge_pair_images(
            images(name_a),
            images(name_b),
            work_base,
            env_info,
            tag,
            title=f"judge-sens-{tag}",
        )
        order1_mapped = record["order1"]["mapped"]
        order2_mapped = record["order2"]["mapped"]
        agree = order1_mapped == order2_mapped
        neutral_results.append(
            {
                "pair": tag,
                "screen_a": name_a,
                "screen_b": name_b,
                "order1_verdict": record["order1"]["verdict"],
                "order1_mapped": order1_mapped,
                "order2_verdict": record["order2"]["verdict"],
                "order2_mapped": order2_mapped,
                "swap_agree": agree,
                "result": record["result"],
                "order1_reason": record["order1"]["reason"],
                "order2_reason": record["order2"]["reason"],
            }
        )
        print(
            f"judge neutral {tag}: order1={record['order1']['verdict']} "
            f"order2={record['order2']['verdict']} mapped=({order1_mapped},{order2_mapped}) agree={agree}",
            flush=True,
        )
    agree_count = sum(1 for item in neutral_results if item["swap_agree"])
    results = {
        "slop_pairs": slop_results,
        "repo_preferred_both_orders": repo_wins,
        "slop_threshold_met": repo_wins >= 4,
        "neutral_pairs": neutral_results,
        "neutral_swap_agree": agree_count,
        "neutral_swap_total": len(neutral_results),
    }
    out = SCRATCH / "judge.json"
    out.write_text(json.dumps(results, indent=2) + "\n")
    print(
        f"judge sensitivity: repo_both_orders={repo_wins}/5 "
        f"threshold_met={repo_wins >= 4} neutral_swap_agree={agree_count}/5 file={out}"
    )
    return results


def main():
    command = sys.argv[1] if len(sys.argv) > 1 else "all"
    if command in ("all", "detector"):
        detector_check()
    if command in ("all", "shots"):
        shots_check()
    if command in ("all", "judge"):
        judge_check()


if __name__ == "__main__":
    main()
