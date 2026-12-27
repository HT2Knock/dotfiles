import { afterAll, expect, test } from "bun:test"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import plugin, {
  build_args,
  is_private_host,
  run_webfetch,
} from "./webfetch.js"

const root = mkdtempSync(path.join(os.tmpdir(), "webfetch-test-"))
afterAll(() => rmSync(root, { recursive: true, force: true }))

test("plugin exposes the expected id", () => {
  expect(plugin.id).toBe("personal.webfetch")
})

test("detects private hosts", () => {
  for (const host of ["localhost", "api.localhost", "127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.4", "169.254.1.1", "::1", "fd00::1"]) {
    expect(is_private_host(host)).toBe(true)
  }
  for (const host of ["example.com", "8.8.8.8", "172.32.0.1", "100.63.0.1"]) {
    expect(is_private_host(host)).toBe(false)
  }
})

test("builds scrape args with public-only and markdown defaults", () => {
  expect(build_args({ url: "https://example.com/docs" })).toEqual([
    "scrape",
    "https://example.com/docs",
    "--markdown",
    "--public-only",
  ])
  expect(build_args({ url: "https://example.com/docs", allow_private: true })).toEqual([
    "scrape",
    "https://example.com/docs",
    "--markdown",
  ])
})

test("builds scrape args with format, full_page, and browser", () => {
  expect(
    build_args({
      url: "https://example.com",
      format: "html",
      full_page: true,
      browser: "always",
    }),
  ).toEqual([
    "scrape",
    "https://example.com",
    "--format",
    "html",
    "--full-page",
    "--browser",
    "always",
    "--public-only",
  ])
})

test("builds map and crawl args with safe defaults", () => {
  expect(build_args({ action: "map", url: "https://example.com", search: "docs" })).toEqual([
    "map",
    "https://example.com",
    "--search",
    "docs",
    "--limit",
    "200",
  ])
  expect(
    build_args({
      action: "crawl",
      url: "https://example.com",
      limit: 5,
      max_depth: 2,
      out: "pages",
      allow_private: true,
    }),
  ).toEqual([
    "crawl",
    "https://example.com",
    "--limit",
    "5",
    "--max-depth",
    "2",
    "--out",
    "pages",
  ])
})

test("refuses a private URL without allow_private", async () => {
  await expect(run_webfetch({ url: "http://127.0.0.1:9/orders" }, root)).rejects.toThrow(
    "allow_private",
  )
  await expect(run_webfetch({ action: "map", url: "http://192.168.1.2/" }, root)).rejects.toThrow(
    "allow_private",
  )
})

test("scrapes an existing local HTML file through loopback", async () => {
  const file = path.join(root, "fixture.html")
  writeFileSync(
    file,
    "<html><head><title>Eval</title></head><body><main><h1>Local Eval Page</h1><p>Invoice EVAL-PDF-7419 costs 428.50 USD.</p></main></body></html>",
  )
  const output = await run_webfetch({ url: "fixture.html" }, root)
  expect(output).toContain("Local Eval Page")
  expect(output).toContain("EVAL-PDF-7419")
})
