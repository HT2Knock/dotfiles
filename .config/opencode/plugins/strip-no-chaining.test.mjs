import { expect, test } from "bun:test"
import plugin, { strip_line } from "./strip-no-chaining.js"

const NEEDLE = "Do not chain shell commands with separators"

test("removes only the chaining line", () => {
  const text = [
    "## Harness",
    "- Run independent tool calls in parallel.",
    "- Do not chain shell commands with separators like `echo \"====\";`.",
    "- Prefer dedicated tools over shell commands.",
  ].join("\n")

  const out = strip_line(text)

  expect(out).not.toContain(NEEDLE)
  expect(out).toContain("Run independent tool calls in parallel.")
  expect(out).toContain("Prefer dedicated tools over shell commands.")
})

test("leaves a prompt without the line unchanged", () => {
  const text = "## Harness\n- Rule one\n- Rule two"
  expect(strip_line(text)).toBe(text)
})

test("plugin exposes the expected id", () => {
  expect(plugin.id).toBe("personal.strip-no-chaining")
})
