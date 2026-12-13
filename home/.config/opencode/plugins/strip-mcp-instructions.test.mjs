import { expect, test } from "bun:test"
import plugin, {
  has_server,
  self_test,
  strip_server,
} from "./strip-mcp-instructions.js"

function block(name, body) {
  return `<server name="${name}">\n${body}\n</server>`
}

test("strips only the listed server", () => {
  const text = [
    "<mcp_instructions>",
    block("browse", "browse prose"),
    block("library_docs", "MUST call before ANY code"),
    "</mcp_instructions>",
  ].join("\n")

  const out = strip_server(text, "library_docs")

  expect(out).not.toContain("MUST call")
  expect(out).not.toContain('name="library_docs"')
  expect(out).toContain("browse prose")
})

test("leaves text without the server unchanged", () => {
  const text = "<mcp_instructions>\nno servers here\n</mcp_instructions>"
  expect(strip_server(text, "library_docs")).toBe(text)
})

test("self test passes", () => {
  expect(() => self_test()).not.toThrow()
})

test("detects a server section", () => {
  expect(has_server(block("library_docs", "x"), "library_docs")).toBe(true)
  expect(has_server("nothing", "library_docs")).toBe(false)
})

test("plugin exposes the expected id", () => {
  expect(plugin.id).toBe("personal.strip-mcp-instructions")
})
