import { afterAll, expect, test } from "bun:test"
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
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

test("plugin registers one Code Mode tool with its own permission", async () => {
  let registered
  await plugin.setup({
    location: { directory: root },
    tool: {
      transform: async (add) => {
        add({
          add: (definition) => {
            registered = definition
          },
        })
      },
    },
  })
  expect(registered.name).toBe("webfetch")
  expect(registered.options.codemode).toBe(true)
  expect(registered.options.pinned).toBe(true)
  expect(registered.options.permission).toBe("webfetch_plugin")
  expect(registered.description).toContain("scrape (default)")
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

test("maps and crawls a local site with allow_private", async () => {
  const pages = {
    "/": '<html><body><main><h1>Eval Site</h1><a href="/page1.html">One</a><a href="/page2.html">Two</a></main></body></html>',
    "/page1.html": "<html><body><main><h1>Page One</h1><p>Alpha 7419.</p></main></body></html>",
    "/page2.html": "<html><body><main><h1>Page Two</h1><p>Beta 428.50.</p></main></body></html>",
  }
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      const pathname = new URL(request.url).pathname
      const body = pages[pathname]
      return body
        ? new Response(body, { headers: { "content-type": "text/html" } })
        : new Response("not found", { status: 404 })
    },
  })
  try {
    const base = `http://127.0.0.1:${server.port}/`
    const mapped = await run_webfetch({ action: "map", url: base, allow_private: true, limit: 5 }, root)
    expect(mapped).toContain("/page1.html")
    const crawled = await run_webfetch({ action: "crawl", url: base, allow_private: true, limit: 2, out: "pages" }, root)
    expect(crawled).toContain("page1.html.md")
    expect(existsSync(path.join(root, "pages"))).toBe(true)
  } finally {
    server.stop(true)
  }
})
