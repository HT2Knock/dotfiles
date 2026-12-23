import pathlib
import sys

repo = pathlib.Path(sys.argv[1])
path = repo / "src/app/(portal)/returns/page.tsx"
text = path.read_text()

old_root = '<div className="space-y-4 lg:space-y-6">'
new_root = '<div className="mt-[13px] min-w-[960px] space-y-4 lg:space-y-6">'
if old_root not in text:
    raise SystemExit("returns root class not found")
text = text.replace(old_root, new_root, 1)

old_subtitle = """                    <p className="text-sm text-muted-foreground lg:text-base">
                        Returns for the brands you fulfil for AIRR
                    </p>"""
new_subtitle = """                    <p
                        className="text-sm lg:text-base"
                        style={{ color: "#b4b4b4" }}
                    >
                        Returns for the brands you fulfil for AIRR
                    </p>"""
if old_subtitle not in text:
    raise SystemExit("returns subtitle not found")
text = text.replace(old_subtitle, new_subtitle, 1)

old_export = "h-auto min-h-11 w-full whitespace-normal py-2 text-center sm:w-auto lg:rounded-xl"
new_export = "h-auto min-h-6 w-full whitespace-normal py-2 text-center sm:w-auto lg:rounded-xl"
if old_export not in text:
    raise SystemExit("returns export class not found")
text = text.replace(old_export, new_export)

path.write_text(text)
