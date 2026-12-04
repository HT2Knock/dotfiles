import { afterAll, expect, test } from "bun:test"
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"

const root = mkdtempSync(path.join(os.tmpdir(), "handoff-test-"))
const store = path.join(root, "store")
process.env.HANDOFF_STORE = store
process.env.GIT_CONFIG_GLOBAL = path.join(root, "gitconfig")
writeFileSync(process.env.GIT_CONFIG_GLOBAL, "")

const { default: plugin, STORE_PATH } = await import("./handoff.js")

if (STORE_PATH !== store) throw new Error(`test would write to ${STORE_PATH}; run with HANDOFF_STORE set`)

const repo = path.join(root, "work/pim")
const worktree = path.join(root, "work/pim.feat-ADAM-9999")
const remote = path.join(root, "remote.git")

const sh = (cwd, ...args) => execFileSync("git", ["-C", cwd, "-c", "user.name=t", "-c", "user.email=t@t", ...args]).toString()
const storeGit = (...args) => execFileSync("git", ["-C", store, ...args]).toString()
const status = () => execFileSync("git", ["-C", store, "status", "--porcelain"]).toString()

mkdirSync(repo, { recursive: true })
sh(repo, "init", "-q", "-b", "main")
sh(repo, "commit", "-q", "--no-verify", "--allow-empty", "-m", "init")
sh(repo, "checkout", "-q", "-b", "fix/ADAM-9999-lock-order")
sh(repo, "worktree", "add", "-q", "-b", "feat/ADAM-9999-wt", worktree)
execFileSync("git", ["init", "-q", "--bare", "-b", "main", remote])

async function load(directory) {
  let tool
  let hook
  const builtin = { id: "opencode_session_search", name: "search", options: { namespace: "opencode.session" }, description: "Find past sessions." }
  await plugin.setup({
    location: { directory },
    tool: {
      transform: async (add) =>
        add({
          add: (definition) => (tool = definition),
          list: () => [builtin],
          update: (id, change) => id === builtin.id && change(builtin),
        }),
    },
    session: { hook: async (_name, callback) => (hook = callback) },
  })
  return {
    call: async (input, sessionID = "ses_test1") => {
      try {
        return (await tool.execute(input, { sessionID })).content
      } catch (error) {
        return error.message
      }
    },
    builtin,
    context: async (sessionID) => {
      const event = { sessionID, system: [{ type: "text", text: "base" }] }
      await hook(event)
      return event.system[0].text
    },
  }
}

const body = (extra = "") =>
  `## Goal\nFix deadlocks.\n## State\nPR #1393 open.\n## Decisions\nD1.\n## Next steps\n1. Run k6.\n## Constraints\nProd read-only.\n## Read first\n.planning/plan.md\n## User's words\n"hold the merge"\n${extra}`

const main = await load(repo)
const wt = await load(worktree)

test("writes a note from the branch key", async () => {
  expect(await main.call({ action: "write", title: "ADAM-9999 deadlocks", body: body() })).toContain("pim/ADAM-9999.md")
})

test("a worktree reads the same note", async () => {
  expect(await wt.call({ action: "read" }, "ses_test2")).toContain("Fix deadlocks")
})

test("refuses a body without the headings", async () => {
  expect(await main.call({ action: "write", title: "x", body: "## Goal\nonly" })).toContain("Add them and call write again")
})

test("refuses a GitHub token", async () => {
  const token = `ghp_${"a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8"}`
  const out = await main.call({ action: "write", title: "x", body: body(`token ${token}`) })
  expect(out).toContain("Write refused")
  expect(out).not.toContain(token)
})

test("accepts a password placeholder in a URL", async () => {
  expect(await main.call({ action: "write", title: "x", body: body("postgres://adam:<password>@db/pim") })).toContain("Wrote")
})

test("accepts a curly apostrophe in a heading", async () => {
  expect(await main.call({ action: "write", task: "curly", title: "c", body: body().replace("## User's words", "## User\u2019s words") })).toContain("Wrote")
})

test("refuses a task without a key", async () => {
  sh(repo, "checkout", "-q", "main")
  expect(await main.call({ action: "write", title: "x", body: body() })).toContain("has no ABC-123 key")
  sh(repo, "checkout", "-q", "fix/ADAM-9999-lock-order")
})

test("refuses a traversing project name", async () => {
  expect(await main.call({ action: "list", project: "../../../etc" })).toContain("must be a folder name")
})

test("keeps frontmatter keys it does not own", async () => {
  const file = path.join(store, "pim/ADAM-9999.md")
  writeFileSync(file, readFileSync(file, "utf8").replace("---\n\n", "pr: 1393\n---\n\n"))
  await main.call({ action: "write", task: "ADAM-9999", body: body().replace("PR #1393 open.", "PR #1393 merged.") })
  expect(storeGit("show", "HEAD:pim/ADAM-9999.md")).toContain('pr: "1393"')
})

test("commits only its own path", async () => {
  writeFileSync(path.join(store, "stray.txt"), "stray")
  execFileSync("git", ["-C", store, "add", "stray.txt"])
  await main.call({ action: "write", task: "stray-check", title: "s", body: body() })
  expect(status()).toContain("A  stray.txt")
  expect(storeGit("show", "--stat", "HEAD")).not.toContain("stray.txt")
  execFileSync("git", ["-C", store, "reset", "-q", "stray.txt"])
})

test("a write reopens a closed note", async () => {
  await main.call({ action: "close", task: "stray-check" })
  await main.call({ action: "write", task: "stray-check", title: "s", body: body() })
  expect(storeGit("show", "HEAD:pim/stray-check.md")).toContain('status: "open"')
})

test("tracks the gitleaks config", async () => {
  expect(storeGit("ls-files", ".gitleaks.toml").trim()).toBe(".gitleaks.toml")
})

test("adds the when-to-search trigger to the built-in search", () => {
  expect(main.builtin.description).toContain("when a fact may have been settled before this session")
})

test("a new session sees open notes", async () => {
  expect(await main.context("ses_new")).toContain("Open handoff notes for pim")
})

test("pushes through a rejected ref", async () => {
  execFileSync("git", ["-C", store, "remote", "add", "origin", remote])
  storeGit("push", "-q", "-u", "origin", "HEAD:main")
  const other = path.join(root, "other")
  execFileSync("git", ["clone", "-q", remote, other])
  execFileSync("git", ["-C", other, "-c", "user.name=o", "-c", "user.email=o@o", "commit", "-q", "--no-verify", "--allow-empty", "-m", "other instance"])
  execFileSync("git", ["-C", other, "push", "-q", "origin", "main"])
  await main.call({ action: "write", task: "after-race", title: "ar", body: body() })
  await Bun.sleep(3000)
  const state = JSON.parse(readFileSync(path.join(store, ".git/handoff-push-state"), "utf8"))
  expect(state.state).toBe("ok")
  expect(storeGit("log", "-1", "--format=%s")).toContain("after-race")
})

test("status push line matches HEAD", async () => {
  expect(await main.call({ action: "status" })).toContain("last push: ok")
})

afterAll(() => rmSync(root, { recursive: true, force: true }))
