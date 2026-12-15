import { expect, test } from "bun:test"
import plugin, {
  find_leak,
  self_test,
  strip_blocked,
} from "./block-repo-instructions.js"

const BLOCKED = "/Users/ht2knock/work/airrlabs/adam/pim"
const LIST = [BLOCKED]
const MARKER = "Instructions from: "

function block(path, body) {
  return `${MARKER}${path}\n${body}\n`
}

test("drops only the blocked block and keeps order", () => {
  const text =
    block("/a/AGENTS.md", "rule a") +
    block(`${BLOCKED}/AGENTS.md`, "blocked rule") +
    block("/b/AGENTS.md", "rule b") +
    "Today's date: test"

  const out = strip_blocked(text, LIST)

  expect(out).not.toContain("blocked rule")
  expect(out).not.toContain(BLOCKED)
  expect(out.indexOf("rule a")).toBeLessThan(out.indexOf("rule b"))
  expect(out).toContain("Today's date: test")
})

test("drops a blocked file in a subdirectory", () => {
  const text = block("/keep/AGENTS.md", "keep") + block(`${BLOCKED}/pkg/AGENTS.md`, "sub")
  const out = strip_blocked(text, LIST)
  expect(out).toContain("keep")
  expect(out).not.toContain("sub")
})

test("drops pim clones and keeps pim-ui", () => {
  const patterns = [
    BLOCKED,
    "/Users/ht2knock/work/airrlabs/adam/pim-adam*",
    "/Users/ht2knock/work/airrlabs/adam/pim-[0-9]*",
    "/Users/ht2knock/work/airrlabs/adam/ws.ADAM-1005",
  ]
  const text =
    block(`${BLOCKED}/AGENTS.md`, "blocked rule") +
    block("/Users/ht2knock/work/airrlabs/adam/pim-adam1343/AGENTS.md", "adam rule") +
    block("/Users/ht2knock/work/airrlabs/adam/pim-1221/AGENTS.md", "numeric rule") +
    block("/Users/ht2knock/work/airrlabs/adam/ws.ADAM-1005/AGENTS.md", "ws rule") +
    block("/Users/ht2knock/work/airrlabs/adam/pim-ui-adam1343/AGENTS.md", "ui rule")

  const out = strip_blocked(text, patterns)

  expect(out).not.toContain("blocked rule")
  expect(out).not.toContain("adam rule")
  expect(out).not.toContain("numeric rule")
  expect(out).not.toContain("ws rule")
  expect(out).toContain("ui rule")
})

test("leaves text with no instruction block unchanged", () => {
  const text = "You are an agent.\n\n## Harness\n- rule"
  expect(strip_blocked(text, LIST)).toBe(text)
})

test("self test passes", () => {
  expect(() => self_test()).not.toThrow()
})

test("leak check fires on a blocked path", () => {
  expect(find_leak(`text ${BLOCKED}/AGENTS.md more`, LIST)).toBe(BLOCKED)
  expect(find_leak("clean text", LIST)).toBeNull()
})

test("plugin exposes the expected id", () => {
  expect(plugin.id).toBe("personal.block-repo-instructions")
})
