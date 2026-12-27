import { existsSync, statSync } from "node:fs"
import { homedir } from "node:os"
import { basename, extname, isAbsolute, join, resolve } from "node:path"

const TIMEOUT_MS = 180_000
const MAX_OUTPUT = 120_000
const DEFAULT_MAP_LIMIT = 200
const DEFAULT_CRAWL_LIMIT = 20

const MIME_TYPES = {
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".html": "text/html",
  ".htm": "text/html",
  ".md": "text/markdown",
  ".txt": "text/plain",
}

const INPUT = {
  type: "object",
  properties: {
    action: {
      type: "string",
      enum: ["scrape", "map", "crawl"],
      description: "What to do. Default: scrape.",
    },
    url: {
      type: "string",
      description:
        "HTTP(S) URL. For scrape, this can also be a path to an existing local PDF, DOCX, or XLSX file.",
    },
    format: {
      type: "string",
      enum: ["markdown", "html", "rawHtml", "links"],
      description: "Scrape output format. Default: markdown with only the main content.",
    },
    full_page: {
      type: "boolean",
      description: "Keep navigation, headers, and footers instead of the main content only.",
    },
    browser: {
      type: "string",
      enum: ["auto", "never", "always"],
      description: "When to use the local Chrome for JavaScript pages. Default: auto.",
    },
    allow_private: {
      type: "boolean",
      description: "Allow localhost and private-network URLs. Default: false.",
    },
    search: {
      type: "string",
      description: "Map only: return URLs that contain this text.",
    },
    limit: {
      type: "integer",
      description: "Map or crawl: maximum number of URLs or pages.",
    },
    max_depth: {
      type: "integer",
      description: "Crawl only: maximum link depth.",
    },
    out: {
      type: "string",
      description: "Crawl only: directory for one markdown file per page.",
    },
  },
  required: ["url"],
  additionalProperties: false,
}

const DESCRIPTION = `Fetch web content as clean markdown on this machine.

Actions:
- scrape (default): fetch one URL or a local PDF, DOCX, or XLSX file. Returns the main content as markdown. Use format for html, rawHtml, or links. Use full_page to keep navigation.
- map: list the URLs of a site. Optional search filter; default limit ${DEFAULT_MAP_LIMIT}.
- crawl: fetch many pages under one site. Default limit ${DEFAULT_CRAWL_LIMIT}; optional max_depth and out directory.

Use this for documentation pages, articles, JavaScript-rendered pages, PDFs, Office files, JSON, plain text, and APIs. Public URLs only unless allow_private is true. Blocked pages can fall back to the Firecrawl cloud when signed in.`

export function is_private_host(hostname) {
  const host = String(hostname || "")
    .replace(/^\[|\]$/g, "")
    .toLowerCase()
  if (!host) return true
  if (host === "localhost" || host.endsWith(".localhost")) return true
  if (host === "0.0.0.0" || host === "::" || host === "::1") return true
  if (host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80:")) return true
  const parts = host.split(".")
  if (parts.length === 4 && parts.every((part) => /^\d+$/.test(part))) {
    const octets = parts.map(Number)
    if (octets.some((octet) => octet > 255)) return false
    const [a, b] = octets
    if (a === 127 || a === 10 || a === 0) return true
    if (a === 169 && b === 254) return true
    if (a === 172 && b >= 16 && b <= 31) return true
    if (a === 192 && b === 168) return true
    if (a === 100 && b >= 64 && b <= 127) return true
  }
  return false
}

export function is_private_url(url) {
  try {
    return is_private_host(new URL(url).hostname)
  } catch {
    return false
  }
}

export function build_args(input, local = false) {
  const action = input.action || "scrape"
  const args = [action, input.url]
  if (action === "scrape") {
    const format = input.format || "markdown"
    if (format === "markdown") args.push("--markdown")
    else args.push("--format", format)
    if (input.full_page) args.push("--full-page")
    if (input.browser) args.push("--browser", input.browser)
    if (!local && !input.allow_private) args.push("--public-only")
    return args
  }
  if (action === "map") {
    if (input.search) args.push("--search", input.search)
    args.push("--limit", String(input.limit ?? DEFAULT_MAP_LIMIT))
    return args
  }
  if (action === "crawl") {
    if (input.limit ?? DEFAULT_CRAWL_LIMIT) {
      args.push("--limit", String(input.limit ?? DEFAULT_CRAWL_LIMIT))
    }
    if (input.max_depth != null) args.push("--max-depth", String(input.max_depth))
    if (input.out) args.push("--out", input.out)
    if (input.browser) args.push("--browser", input.browser)
    if (!input.allow_private) args.push("--public-only")
    return args
  }
  throw new Error(`webfetch: unknown action ${action}`)
}

function firecrawl_command() {
  const shim = join(homedir(), ".local/share/mise/shims/firecrawl-local")
  if (process.env.FIRECRAWL_LOCAL_BIN) return process.env.FIRECRAWL_LOCAL_BIN
  if (existsSync(shim)) return shim
  return "firecrawl-local"
}

function local_file_path(input, directory) {
  if (input.action && input.action !== "scrape") return null
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(input.url)) return null
  let candidate = input.url.startsWith("~/")
    ? join(homedir(), input.url.slice(2))
    : input.url
  candidate = isAbsolute(candidate) ? candidate : resolve(directory, candidate)
  try {
    return statSync(candidate).isFile() ? candidate : null
  } catch {
    return null
  }
}

function truncate_output(text) {
  if (text.length <= MAX_OUTPUT) return text
  return `${text.slice(0, MAX_OUTPUT)}\n[truncated: ${text.length - MAX_OUTPUT} more characters]`
}

async function spawn_firecrawl(args, directory, timeout_ms = TIMEOUT_MS) {
  let child
  try {
    child = Bun.spawn([firecrawl_command(), ...args], {
      cwd: directory,
      stdout: "pipe",
      stderr: "pipe",
      signal: AbortSignal.timeout(timeout_ms),
    })
  } catch (error) {
    throw new Error(`webfetch: firecrawl-local is not installed or cannot run: ${error.message}`)
  }
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ])
  if (child.signalCode === "SIGTERM") {
    throw new Error(`webfetch did not finish within ${timeout_ms / 1000} s`)
  }
  if (code !== 0) {
    const detail = (stderr || stdout).trim() || `exit code ${code}`
    throw new Error(`webfetch failed: ${truncate_output(detail)}`)
  }
  return truncate_output((stdout || stderr).trim())
}

export async function run_webfetch(input, directory) {
  if (!input || typeof input.url !== "string" || !input.url.trim()) {
    throw new Error("webfetch: url is required")
  }
  const action = input.action || "scrape"
  const local_path = local_file_path(input, directory)
  if (local_path) {
    const filename = basename(local_path)
    const mime = MIME_TYPES[extname(local_path).toLowerCase()] || "application/octet-stream"
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch() {
        return new Response(Bun.file(local_path), {
          headers: { "content-type": mime },
        })
      },
    })
    try {
      const loopback = `http://127.0.0.1:${server.port}/${encodeURIComponent(filename)}`
      const args = build_args({ ...input, action: "scrape", url: loopback }, true)
      return await spawn_firecrawl(args, directory)
    } finally {
      server.stop(true)
    }
  }
  if (!/^https?:\/\//i.test(input.url)) {
    throw new Error("webfetch: url must be an HTTP(S) URL or an existing local file path")
  }
  if (!input.allow_private && is_private_url(input.url)) {
    throw new Error(
      "webfetch: refusing a localhost or private-network URL; pass allow_private: true to allow it",
    )
  }
  if (action !== "scrape" && action !== "map" && action !== "crawl") {
    throw new Error(`webfetch: unknown action ${action}`)
  }
  if (action === "map" && !input.allow_private && is_private_url(input.url)) {
    throw new Error("webfetch: refusing a private URL for map")
  }
  return spawn_firecrawl(build_args({ ...input, action }, false), directory)
}

export default {
  id: "personal.webfetch",
  async setup(ctx) {
    const directory = ctx.location.directory
    await ctx.tool.transform((tools) => {
      tools.add({
        name: "webfetch",
        options: { codemode: true, pinned: true, permission: "webfetch_plugin" },
        description: DESCRIPTION,
        input: INPUT,
        execute: async (input) => {
          return { content: await run_webfetch(input, directory) }
        },
      })
    })
  },
}
