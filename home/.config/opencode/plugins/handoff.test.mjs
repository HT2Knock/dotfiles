import { afterAll, expect, test } from "bun:test"
import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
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
    description: tool.description,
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
  expect(await main.call({ action: "write", title: "x", body: body("postgres://adam:<password>@db/pim") })).toMatch(/^(Wrote|Updated) /)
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

test("retries a commit when the git index lock clears", async () => {
  const lock = path.join(store, ".git/index.lock")
  writeFileSync(lock, "held")
  const timer = setTimeout(() => rmSync(lock, { force: true }), 120)
  try {
    const out = await main.call({ action: "write", task: "lock-test", title: "Lock test", body: body() })
    expect(out).toContain("Wrote")
    expect(storeGit("show", "HEAD:pim/lock-test.md")).toContain("Fix deadlocks.")
  } finally {
    clearTimeout(timer)
    rmSync(lock, { force: true })
  }
})

test("serializes concurrent commits", async () => {
  const tasks = [1, 2, 3, 4].map((n) => `parallel-${n}`)
  const outs = await Promise.all(
    tasks.map((task) => main.call({ action: "write", task, title: task, body: body() })),
  )
  for (const out of outs) expect(out).toContain("Wrote")
  for (const task of tasks) expect(storeGit("show", `HEAD:pim/${task}.md`)).toBeTruthy()
})

const noteText = (task) => storeGit("show", `HEAD:pim/${task}.md`)
const commitCount = () => Number(storeGit("rev-list", "--count", "HEAD").trim())

test("updates one section and keeps the other sections", async () => {
  await main.call({ action: "write", task: "patch-test", title: "Patch test", body: body() })
  const out = await main.call({ action: "write", task: "patch-test", sections: { State: "PR #1393 merged." } }, "ses_patch")
  const text = noteText("patch-test")
  expect(out).toContain("Updated")
  expect(out).toContain("State")
  expect(text).toContain("## State\nPR #1393 merged.")
  expect(text).toContain("## Goal\nFix deadlocks.")
  expect(text).toContain('"hold the merge"')
  expect(text).toContain("ses_patch")
  expect(storeGit("log", "-1", "--format=%s")).toContain(": update")
})

test("appends a quote without resending the section", async () => {
  const out = await main.call({ action: "write", task: "patch-test", append: { "User's words": '"ship it"' } })
  expect(out).toContain("User's words")
  expect(noteText("patch-test")).toContain('"hold the merge"\n\n"ship it"')
})

test("edits exact text", async () => {
  await main.call({ action: "write", task: "patch-test", edits: [{ old: "Fix deadlocks.", new: "Fix lock order." }] })
  expect(noteText("patch-test")).toContain("Fix lock order.")
  expect(noteText("patch-test")).not.toContain("Fix deadlocks.")
})

test("refuses an ambiguous edit", async () => {
  const out = await main.call({ action: "write", task: "patch-test", edits: [{ old: "## ", new: "### " }] })
  expect(out).toContain("occurs")
})

test("reports an edit that is already applied", async () => {
  const out = await main.call({ action: "write", task: "patch-test", edits: [{ old: "Fix deadlocks.", new: "Fix lock order." }] })
  expect(out).toContain("may already be applied")
})

test("refuses an unknown section and lists the headings", async () => {
  const out = await main.call({ action: "write", task: "patch-test", sections: { NoSuch: "x" } })
  expect(out).toContain('No section "NoSuch"')
  expect(out).toContain("Goal, State, Decisions")
})

test("refuses a body and a patch together", async () => {
  const out = await main.call({ action: "write", task: "patch-test", title: "x", body: body(), sections: { State: "x" } })
  expect(out).toContain("not both")
})

test("refuses a patch for a missing note", async () => {
  const out = await main.call({ action: "write", task: "never-written", sections: { State: "x" } })
  expect(out).toContain("needs body for a new note")
})

test("refuses a heading inside a patch", async () => {
  const out = await main.call({ action: "write", task: "patch-test", sections: { State: "## Not allowed" } })
  expect(out).toContain('must not contain a "## " line')
})

test("does not commit a no-op patch", async () => {
  const before = commitCount()
  const out = await main.call({ action: "write", task: "patch-test", sections: { State: "PR #1393 merged." } })
  expect(out).toContain("No change")
  expect(commitCount()).toBe(before)
})

test("clears a section and keeps its heading", async () => {
  const out = await main.call({ action: "write", task: "patch-test", sections: { "Read first": "" } })
  const text = noteText("patch-test")
  expect(out).toContain("Read first")
  expect(text).toContain("## Read first\n\n## User's words")
})

test("keeps a fenced heading as section text", async () => {
  const fenced = body().replace("PR #1393 open.", "```\n## not a heading\n```")
  await main.call({ action: "write", task: "fence-test", title: "Fence", body: fenced })
  await main.call({ action: "write", task: "fence-test", sections: { Goal: "Done." } })
  const text = noteText("fence-test")
  expect(text).toContain("```\n## not a heading\n```")
  expect(text).toContain("## Goal\nDone.")
  const fencedState = "new text\n\n```\n## not a heading\n```"
  await main.call({ action: "write", task: "fence-test", sections: { State: fencedState } })
  expect(noteText("fence-test")).toContain(`## State\n${fencedState}`)
  const out = await main.call({ action: "write", task: "fence-test", sections: { "not a heading": "x" } })
  expect(out).toContain('No section "not a heading"')
})

test("matches a section name with a curly apostrophe", async () => {
  const out = await main.call({ action: "write", task: "patch-test", append: { "User\u2019s words": '"one more"' } })
  expect(out).toContain("User's words")
})

test("warns when a written section passes the size threshold", async () => {
  const small = await main.call({ action: "write", task: "small-warn", title: "Small", body: body() })
  expect(small).not.toContain("Large section warning")
  const history = Array.from({ length: 120 }, (_, index) => `Old state line ${index}: superseded history for the warning test.`).join("\n")
  const large = await main.call({ action: "write", task: "large-warn", title: "Large", body: body().replace("PR #1393 open.", history) })
  expect(large).toContain("Large section warning (limit 6000): State ")
  expect(large).toContain("Keep State as a current index")
  expect(large).toContain('Call action: "write" again now')
})

test("bounds a long read and lists omitted sections", async () => {
  const pad = Array.from({ length: 1400 }, (_, index) => `State line ${index}: filler text for the read budget.`).join("\n")
  const longBody = body().replace("PR #1393 open.", `${pad}\nSTATE-TAIL-1398`)
  await main.call({ action: "write", task: "long-read", title: "Long read", body: longBody })
  const out = await main.call({ action: "read", task: "long-read" })
  expect(out).not.toContain("STATE-TAIL-1398")
  expect(out).toContain("Bounded read")
  expect(out).toContain('"State" cut')
  expect(out).toContain("Cut sections: State (")
  expect(out).toContain("## Goal")
  expect(out).toContain("## Next steps")
  expect(out).toContain("## User's words")
  expect(out.length).toBeLessThan(24_000)
})

test("keeps priority sections before long State and Decisions", async () => {
  const state = Array.from({ length: 300 }, (_, index) => `State line ${index}: filler text for the priority read budget.`).join("\n")
  const decisions = Array.from({ length: 150 }, (_, index) => `Decision line ${index}: filler text for the priority read budget.`).join("\n")
  const steps = Array.from({ length: 120 }, (_, index) => `Step line ${index}: filler text for the next-step command.`).join("\n")
  const longBody = body()
    .replace("PR #1393 open.", state)
    .replace("D1.", `D1.\n${decisions}`)
    .replace("1. Run k6.", `${steps}\n1. Run \`go test ./pkg/service/cutover_svc/ -run TestPriority -count=1\` now.`)
  await main.call({ action: "write", task: "priority-read", title: "Priority read", body: longBody })
  const out = await main.call({ action: "read", task: "priority-read" })
  expect(out).toContain("TestPriority -count=1")
  expect(out).toContain("Bounded read")
  expect(out).toContain('"State" cut')
  expect(out).toContain("D1.\nDecision line 0:")
  expect(out).toContain("## Next steps")
  expect(out).toContain("## Constraints")
  expect(out.length).toBeLessThan(24_000)
})

test("reads one section by name", async () => {
  const out = await main.call({ action: "read", task: "long-read", section: "Decisions" })
  expect(out).toContain('## Decisions\nD1.')
  expect(out).toContain('[section "Decisions" chars 0-')
  expect(out).not.toContain("Fix deadlocks.")
})

test("continues a cut section from its offset", async () => {
  const text = noteText("long-read")
  const noteBody = text.slice(text.indexOf("\n---\n") + 5).trim()
  const stateStart = noteBody.indexOf("State line 0")
  const tail = noteBody.indexOf("STATE-TAIL-1398") - stateStart
  const out = await main.call({ action: "read", task: "long-read", section: "State", offset: tail, limit: 200 })
  expect(out).toContain("STATE-TAIL-1398")
  expect(out).not.toContain("State line 0")
  expect(out).toContain(`[section "State" chars ${tail}-`)
})

test("reads the note body from an offset and refuses a past-end offset", async () => {
  const out = await main.call({ action: "read", task: "long-read", offset: 0, limit: 40 })
  expect(out).toContain("## Goal")
  expect(out).toContain("[note body chars 0-40 of ")
  const past = await main.call({ action: "read", task: "long-read", section: "State", offset: 999999 })
  expect(past).toContain("past the end")
})

test("full read returns the whole note when asked", async () => {
  const full = await main.call({ action: "read", task: "long-read", full: true })
  expect(full).toContain("STATE-TAIL-1398")
  expect(full).toContain('title: "Long read"')
  expect(full).not.toContain("Bounded read")
})

test("refuses full read together with a selection", async () => {
  const out = await main.call({ action: "read", task: "long-read", full: true, section: "State" })
  expect(out).toContain("not both")
})

test("a short note still reads in full by default", async () => {
  const out = await main.call({ action: "read", task: "patch-test" })
  expect(out).toContain('title: "Patch test"')
  expect(out).not.toContain("Bounded read")
})

test("tracks the gitleaks config", async () => {
  expect(storeGit("ls-files", ".gitleaks.toml").trim()).toBe(".gitleaks.toml")
})

test("sets up a fresh store when two plugin setups start at once", async () => {
  const fresh = path.join(root, "fresh-concurrent-store")
  const helper = path.join(root, "fresh-setup.mjs")
  const pluginPath = path.join(import.meta.dir, "handoff.js")
  writeFileSync(
    helper,
    `import plugin from ${JSON.stringify(pluginPath)}
const ctx = {
  location: { directory: process.cwd() },
  tool: { transform: async (add) => add({ add() {}, list: () => [], update() {} }) },
  session: { hook: async () => {} },
}
await plugin.setup(ctx)
`,
  )
  const env = { ...process.env, HANDOFF_STORE: fresh }
  const runs = [1, 2].map(() => Bun.spawn(["bun", helper], { cwd: repo, env, stdout: "pipe", stderr: "pipe" }))
  const codes = await Promise.all(runs.map((child) => child.exited))
  const errors = await Promise.all(runs.map((child) => new Response(child.stderr).text()))
  expect(errors.join("").trim()).toBe("")
  expect(codes).toEqual([0, 0])
  expect(existsSync(path.join(fresh, ".gitleaks.toml"))).toBe(true)
  expect(execFileSync("git", ["-C", fresh, "ls-files", ".gitleaks.toml"]).toString().trim()).toBe(".gitleaks.toml")
  expect(execFileSync("git", ["-C", fresh, "log", "--format=%s"]).toString()).toContain("init: gitleaks config")
})

test("adds the when-to-search trigger to the built-in search", () => {
  expect(main.builtin.description).toContain("when a fact may have been settled before this session")
})

test("tells write callers to record rejected options in Decisions", () => {
  expect(main.description).toContain("In Decisions, record the chosen option, the rejected options, and why each was rejected")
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
