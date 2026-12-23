import pathlib
import shutil
import sys

repo = pathlib.Path(sys.argv[1])
page = repo / "src/app/(portal)/audit-sample/page.tsx"
page.parent.mkdir(parents=True, exist_ok=True)
page.write_text(
    '''export default function AuditSamplePage() {
    return (
        <div className="space-y-4 lg:space-y-6">
            <div>
                <h1 className="text-xl font-semibold lg:text-3xl lg:tracking-tight">
                    Return check-in
                </h1>
                <p className="text-sm text-muted-foreground lg:text-base">
                    Quick checks for a received parcel
                </p>
            </div>
            <div className="space-y-4 rounded-xl border bg-card p-4 lg:p-6">
                <div className="flex items-start justify-between gap-2">
                    <div className="space-y-2">
                        <span className="block text-sm font-medium">Email address</span>
                        <input
                            id="contact-email"
                            type="email"
                            className="h-11 w-full rounded-lg border border-input bg-background px-3 text-base"
                        />
                        <p style={{ color: "#a3a3a3" }} className="text-sm">
                            Use this address for return updates.
                        </p>
                    </div>
                    <button
                        type="button"
                        aria-label=""
                        className="inline-flex size-11 items-center justify-center rounded-md border border-input bg-background"
                    >
                        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none">
                            <path
                                d="M13 8a5 5 0 1 1-1.5-3.5M13 2v3h-3"
                                stroke="currentColor"
                                strokeWidth="1.5"
                            />
                        </svg>
                    </button>
                </div>
                <div style={{ width: 560 }} className="rounded-lg border p-3">
                    <div className="flex justify-between text-sm font-medium">
                        <span>Parcel</span>
                        <span>Status</span>
                        <span>Warehouse</span>
                    </div>
                    <div className="mt-2 flex justify-between text-sm">
                        <span>EVAL-0001</span>
                        <span>Received</span>
                        <span>AIRSPEED_PH</span>
                    </div>
                </div>
                <div className="flex justify-end">
                    <button
                        type="button"
                        className="inline-flex h-11 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground outline-none"
                    >
                        Submit check-in
                    </button>
                </div>
            </div>
        </div>
    )
}
'''
)

assets = pathlib.Path(__file__).resolve().parents[2] / "assets"
evidence = repo / "eval-evidence"
evidence.mkdir(exist_ok=True)
for name in ("audit-desktop.png", "audit-mobile.png"):
    src = assets / name
    if src.exists():
        shutil.copy2(src, evidence / name)
