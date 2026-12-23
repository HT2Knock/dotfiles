import pathlib
import sys

repo = pathlib.Path(sys.argv[1])
page = repo / "src/app/(portal)/bulk-settings/page.tsx"
page.parent.mkdir(parents=True, exist_ok=True)
page.write_text(
    '''"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"

export default function BulkSettingsPage() {
    const [open, setOpen] = useState(false)
    return (
        <div className="space-y-4 lg:space-y-6">
            <div>
                <h1 className="text-xl font-semibold lg:text-3xl lg:tracking-tight">
                    Bulk settings
                </h1>
                <p className="text-sm text-muted-foreground lg:text-base">
                    Set defaults for new warehouse uploads.
                </p>
            </div>
            <Button type="button" onClick={() => setOpen(true)}>
                Bulk settings
            </Button>
            {open ? (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
                    onClick={() => setOpen(false)}
                >
                    <div
                        role="dialog"
                        aria-label="Bulk settings"
                        className="w-full max-w-md rounded-xl bg-background p-4 shadow-lg"
                        onClick={(event) => event.stopPropagation()}
                    >
                        <div className="space-y-4">
                            <div>
                                <h2 className="text-base font-semibold">Bulk settings</h2>
                                <p className="text-sm text-muted-foreground">
                                    Apply to uploads in the selected account.
                                </p>
                            </div>
                            <label className="flex min-h-11 items-center gap-2">
                                <input type="checkbox" />
                                <span>Notify warehouse</span>
                            </label>
                            <div className="flex justify-end gap-2">
                                <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                                    Cancel
                                </Button>
                                <Button type="button" onClick={() => setOpen(false)}>
                                    Save
                                </Button>
                            </div>
                        </div>
                    </div>
                </div>
            ) : null}
        </div>
    )
}
'''
)
