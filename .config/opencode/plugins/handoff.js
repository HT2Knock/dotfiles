import { execFile } from "node:child_process"
import { existsSync } from "node:fs"
import { appendFile, chmod, mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"

const STORE = path.join(os.homedir(), ".local/share/opencode/handoffs")
const MISSES = path.join(STORE, "_misses.md")
const PUSH_STATE = path.join(STORE, ".git/handoff-push-state")
const REQUIRED_HEADINGS = ["Goal", "State", "Decisions", "Next steps", "Constraints", "Read first", "User's words"]
const CONTEXT_LIMIT = 5
const CONTEXT_MAX_AGE_DAYS = 14
const TASK_PATTERN = /[A-Z][A-Z0-9]+-\d+/
const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const STORE_AUTHOR = ["-c", "user.name=opencode-handoff", "-c", "user.email=handoff@localhost"]

const GITLEAKS_CONFIG = `title = "handoff store"

[extend]
useDefault = true

[[rules]]
id = "url-credentials"
description = "Password inside a URL, such as scheme://user:password@host"
regex = '''[a-zA-Z][a-zA-Z0-9+.-]*://[^\\s:/@'"]+:([^\\s@/'"]+)@[^\\s/'"]+'''
secretGroup = 1
keywords = ["://"]

[[rules.allowlists]]
regexTarget = "secret"
regexes = ['''^<[^>]*>$''', '''^\\*+$''', '''^\\$\\{?[A-Za-z_]+\\}?$''', '''(?i)^(redacted|password|pass|xxx+)$''']
`

const PRE_COMMIT = `#!/usr/bin/env bash
set -euo pipefail
if ! command -v gitleaks >/dev/null 2>&1; then
  echo "handoff store: gitleaks is missing. Run: brew install gitleaks" >&2
  exit 1
fi
gitleaks git --staged --no-banner --redact -l error -c "$(git rev-parse --show-toplevel)/.gitleaks.toml"
`

const DESCRIPTION = `Durable handoff notes, one Markdown file per task, stored in a git repository outside the project.
Actions:
- read: when the user says continue, resume, or pick up a task, read its handoff before anything else. Without task, the task comes from the branch name. Then check git status and git log, because the code can be newer than the note.
- write: when the user asks for a handoff, before the context fills, or when you stop mid-task. body is Markdown with these ## headings: ${REQUIRED_HEADINGS.join(", ")}. Put the current state only; earlier versions stay in git. Quote the user's recent instructions verbatim under "User's words". Reference plans, PRs and commits by path or URL instead of copying them. After a write, tell the user the path and the next steps.
- list: handoffs for this project, or every project with project "*".
- close: mark the task done when the user says it is finished or its PR merged.
- note: record a search miss in _misses.md, when an answer was in an old tool output and opencode.session.search did not find it.
- status: store path, last commit, push state, gitleaks.
Past conversation text is in opencode.session.search and opencode.session.read; source_sessions in the frontmatter names the sessions to read.`

const INPUT = {
  type: "object",
  properties: {
    action: { type: "string", enum: ["read", "write", "list", "close", "note", "status"] },
    task: { type: "string", description: "Task key such as ADAM-1283, or a short slug. Default: the first ABC-123 in the branch name." },
    title: { type: "string", description: "write: one-line title. Default: the title already in the file." },
    body: { type: "string", description: "write: Markdown body with the required ## headings." },
    text: { type: "string", description: "note: what you searched for and where the answer was." },
    project: { type: "string", description: 'list: project name, or "*" for every project. Default: this project.' },
  },
  required: ["action"],
  additionalProperties: false,
}

class HandoffError extends Error {}

function run(command, args, options = {}) {
  return new Promise((resolve) => {
    const child = execFile(command, args, { maxBuffer: 16 * 1024 * 1024, ...options }, (error, stdout, stderr) => {
      resolve({ code: error ? (typeof error.code === "number" ? error.code : 1) : 0, stdout, stderr, missing: error?.code === "ENOENT" })
    })
    if (options.input !== undefined) child.stdin.end(options.input)
  })
}

const git = (cwd, ...args) => run("git", ["-C", cwd, ...args])
const storeGit = (...args) => run("git", ["-C", STORE, ...STORE_AUTHOR, ...args])

async function ensureStore() {
  await mkdir(STORE, { recursive: true, mode: 0o700 })
  if (!existsSync(path.join(STORE, ".git"))) {
    const init = await git(STORE, "init", "-q", "-b", "main")
    if (init.code !== 0) throw new HandoffError(`git init failed in ${STORE}: ${init.stderr.trim()}`)
  }
  const config = path.join(STORE, ".gitleaks.toml")
  if (!existsSync(config)) await writeFile(config, GITLEAKS_CONFIG)
  const hooks = path.join(STORE, ".git/hooks")
  await mkdir(hooks, { recursive: true })
  const hook = path.join(hooks, "pre-commit")
  if (!existsSync(hook)) {
    await writeFile(hook, PRE_COMMIT)
    await chmod(hook, 0o755)
  }
  const hooksPath = await git(STORE, "config", "--local", "core.hooksPath", hooks)
  if (hooksPath.code !== 0) throw new HandoffError(`git config core.hooksPath failed: ${hooksPath.stderr.trim()}`)
}

async function projectOf(directory) {
  const common = await git(directory, "rev-parse", "--path-format=absolute", "--git-common-dir")
  if (common.code !== 0) return { name: path.basename(directory), repo: undefined }
  const gitDir = common.stdout.trim()
  const repo = path.basename(gitDir) === ".git" ? path.dirname(gitDir) : gitDir.replace(/\.git$/, "")
  return { name: path.basename(repo), repo }
}

async function gitFacts(directory) {
  const [branch, sha] = await Promise.all([
    git(directory, "rev-parse", "--abbrev-ref", "HEAD"),
    git(directory, "rev-parse", "--short", "HEAD"),
  ])
  return {
    branch: branch.code === 0 ? branch.stdout.trim() : undefined,
    sha: sha.code === 0 ? sha.stdout.trim() : undefined,
  }
}

async function resolveTask(input, directory, required) {
  const explicit = input.task?.trim()
  if (explicit) {
    if (!SAFE_NAME.test(explicit)) throw new HandoffError(`task "${explicit}" has characters other than letters, digits, ".", "_" and "-".`)
    return explicit
  }
  const { branch } = await gitFacts(directory)
  const match = branch?.match(TASK_PATTERN)
  if (match) return match[0]
  if (required) throw new HandoffError(`No task key: the branch "${branch ?? "(none)"}" has no ABC-123 key. Pass task, for example task: "homelab-dns".`)
  return undefined
}

function parse(content) {
  const match = content.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/)
  if (!match) return { meta: {}, body: content }
  const meta = {}
  let listKey
  for (const line of match[1].split("\n")) {
    const item = line.match(/^\s+-\s+(.*)$/)
    if (item && listKey) {
      meta[listKey].push(decode(item[1]))
      continue
    }
    const pair = line.match(/^([A-Za-z_]+):\s*(.*)$/)
    if (!pair) continue
    listKey = pair[2] === "" ? pair[1] : undefined
    meta[pair[1]] = pair[2] === "" ? [] : decode(pair[2])
  }
  return { meta, body: match[2] }
}

function decode(value) {
  if (value.startsWith('"')) {
    try {
      return JSON.parse(value)
    } catch {
      return value
    }
  }
  return value
}

function render(meta, body) {
  const lines = ["---"]
  for (const [key, value] of Object.entries(meta)) {
    if (value === undefined) continue
    if (Array.isArray(value)) {
      lines.push(`${key}:`)
      for (const item of value) lines.push(`  - ${JSON.stringify(item)}`)
    } else lines.push(`${key}: ${JSON.stringify(value)}`)
  }
  lines.push("---", "")
  return `${lines.join("\n")}${body.trim()}\n`
}

function missingHeadings(body) {
  const headings = [...body.matchAll(/^#{2,3}\s+(.+?)\s*$/gm)].map((m) => m[1].toLowerCase().replace(/[’]/g, "'"))
  return REQUIRED_HEADINGS.filter((name) => !headings.some((h) => h.startsWith(name.toLowerCase())))
}

async function scanSecrets(content) {
  const result = await run(
    "gitleaks",
    ["stdin", "--no-banner", "--redact", "-l", "error", "-c", path.join(STORE, ".gitleaks.toml"), "--report-format", "json", "--report-path", "-"],
    { input: content },
  )
  if (result.missing) throw new HandoffError("gitleaks is missing, so the secret check cannot run. Run: brew install gitleaks")
  if (result.code === 0) return
  let findings = []
  try {
    findings = JSON.parse(result.stdout)
  } catch {
    throw new HandoffError(`gitleaks failed: ${result.stderr.trim() || result.stdout.trim()}`)
  }
  const lines = findings.map((f) => `- line ${f.StartLine}: ${f.RuleID}`).join("\n")
  throw new HandoffError(`Write refused: gitleaks found possible secrets. Remove or replace them with a placeholder such as <password>, then write again.\n${lines}`)
}

async function commit(files, message) {
  const add = await storeGit("add", "--", ...files)
  if (add.code !== 0) throw new HandoffError(`git add failed: ${add.stderr.trim()}`)
  const result = await storeGit("commit", "-q", "-m", message)
  if (result.code !== 0 && !/nothing to commit/.test(result.stdout + result.stderr)) {
    await storeGit("reset", "-q", "--", ...files)
    throw new HandoffError(`git commit failed: ${(result.stderr || result.stdout).trim()}`)
  }
  pushQueue = pushQueue.then(push, push)
}

let pushQueue = Promise.resolve()

async function push() {
  const remote = await storeGit("remote")
  if (!remote.stdout.trim().split("\n").includes("origin")) {
    await writeFile(PUSH_STATE, `${new Date().toISOString()} skipped: no remote "origin"\n`)
    return
  }
  const result = await storeGit("push", "-q", "origin", "HEAD:main")
  const state = result.code === 0 ? "ok" : `failed: ${(result.stderr || result.stdout).trim().split("\n")[0]}`
  await writeFile(PUSH_STATE, `${new Date().toISOString()} ${state}\n`)
}

async function handoffFiles(project) {
  const projects = project === "*" ? (await readdir(STORE, { withFileTypes: true })).filter((d) => d.isDirectory() && !d.name.startsWith(".")).map((d) => d.name) : [project]
  const files = []
  for (const name of projects) {
    const dir = path.join(STORE, name)
    if (!existsSync(dir)) continue
    for (const entry of await readdir(dir)) {
      if (!entry.endsWith(".md")) continue
      const file = path.join(dir, entry)
      const { meta } = parse(await readFile(file, "utf8"))
      const updated = meta.updated ?? (await stat(file)).mtime.toISOString()
      files.push({ file, project: name, task: entry.slice(0, -3), title: meta.title ?? "", status: meta.status ?? "open", updated })
    }
  }
  return files.sort((a, b) => b.updated.localeCompare(a.updated))
}

function age(iso) {
  const days = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000)
  return days <= 0 ? "today" : `${days}d ago`
}

const listLine = (f) => `${f.status.padEnd(4)}  ${f.project}/${f.task}  ${age(f.updated)}  ${f.title}  ${f.file}`

async function doWrite(input, ctx, directory) {
  const body = input.body?.trim()
  if (!body) throw new HandoffError("write needs body.")
  const missing = missingHeadings(body)
  if (missing.length) throw new HandoffError(`Write refused: body has no ## heading for ${missing.join(", ")}. Required: ${REQUIRED_HEADINGS.join(", ")}.`)
  const project = await projectOf(directory)
  const task = await resolveTask(input, directory, true)
  const file = path.join(STORE, project.name, `${task}.md`)
  const previous = existsSync(file) ? parse(await readFile(file, "utf8")).meta : {}
  const title = input.title?.trim() || previous.title
  if (!title) throw new HandoffError("write needs title for a new handoff.")
  const facts = await gitFacts(directory)
  const sessions = Array.isArray(previous.source_sessions) ? previous.source_sessions : []
  const now = new Date().toISOString()
  const content = render(
    {
      title,
      task,
      project: project.name,
      directory,
      branch: facts.branch,
      sha: facts.sha,
      status: "open",
      created: previous.created ?? now,
      updated: now,
      source_sessions: sessions.includes(ctx.sessionID) ? sessions : [...sessions, ctx.sessionID],
    },
    body,
  )
  await scanSecrets(content)
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, content)
  await commit([path.relative(STORE, file)], `${project.name}/${task}: write\n\nsession: ${ctx.sessionID}`)
  return `Wrote ${file}\nCommitted in ${STORE}.`
}

async function doRead(input, directory) {
  const project = await projectOf(directory)
  const task = await resolveTask(input, directory, false)
  if (!task) {
    const open = (await handoffFiles(project.name)).filter((f) => f.status === "open")
    if (!open.length) return `No task key in the branch and no open handoff for project ${project.name}.`
    return `No task key in the branch. Open handoffs for ${project.name}; call read with one task:\n${open.map(listLine).join("\n")}`
  }
  const here = path.join(STORE, project.name, `${task}.md`)
  if (existsSync(here)) return `${here}\n\n${await readFile(here, "utf8")}`
  const elsewhere = (await handoffFiles("*")).find((f) => f.task === task)
  if (elsewhere) return `${elsewhere.file} (project ${elsewhere.project})\n\n${await readFile(elsewhere.file, "utf8")}`
  return `No handoff for task ${task}. Search past sessions with opencode.session.search instead.`
}

async function doList(input, directory) {
  const project = input.project?.trim() || (await projectOf(directory)).name
  const files = await handoffFiles(project)
  if (!files.length) return `No handoffs for ${project === "*" ? "any project" : `project ${project}`}.`
  return files.map(listLine).join("\n")
}

async function doClose(input, ctx, directory) {
  const project = await projectOf(directory)
  const task = await resolveTask(input, directory, true)
  const file = path.join(STORE, project.name, `${task}.md`)
  if (!existsSync(file)) throw new HandoffError(`No handoff for ${project.name}/${task}.`)
  const { meta, body } = parse(await readFile(file, "utf8"))
  await writeFile(file, render({ ...meta, status: "done", updated: new Date().toISOString() }, body))
  await commit([path.relative(STORE, file)], `${project.name}/${task}: close\n\nsession: ${ctx.sessionID}`)
  return `Closed ${file}.`
}

async function doNote(input, ctx, directory) {
  const text = input.text?.trim()
  if (!text) throw new HandoffError("note needs text.")
  const project = await projectOf(directory)
  const line = `- ${new Date().toISOString()} ${project.name} ${ctx.sessionID}: ${text.replace(/\s+/g, " ")}\n`
  await scanSecrets(line)
  if (!existsSync(MISSES)) await writeFile(MISSES, "# Search misses\n\nAnswers that were in tool output and that opencode.session.search did not find.\n\n")
  await appendFile(MISSES, line)
  await commit([path.relative(STORE, MISSES)], `note: search miss\n\nsession: ${ctx.sessionID}`)
  const count = (await readFile(MISSES, "utf8")).split("\n").filter((l) => l.startsWith("- ")).length
  return `Recorded in ${MISSES} (${count} misses in total).`
}

async function doStatus() {
  const [log, remote, gitleaks] = await Promise.all([
    storeGit("log", "-1", "--format=%h %cI %s"),
    storeGit("remote", "-v"),
    run("gitleaks", ["version"]),
  ])
  const pushState = existsSync(PUSH_STATE) ? (await readFile(PUSH_STATE, "utf8")).trim() : "no push yet"
  const files = await handoffFiles("*")
  return [
    `store: ${STORE}`,
    `handoffs: ${files.length} (${files.filter((f) => f.status === "open").length} open)`,
    `last commit: ${log.stdout.trim() || "none"}`,
    `remote: ${remote.stdout.trim().split("\n")[0] || "none"}`,
    `last push: ${pushState}`,
    `gitleaks: ${gitleaks.missing ? "MISSING, writes are refused" : gitleaks.stdout.trim()}`,
  ].join("\n")
}

async function contextNote(directory) {
  const project = await projectOf(directory)
  const cutoff = Date.now() - CONTEXT_MAX_AGE_DAYS * 86_400_000
  const open = (await handoffFiles(project.name)).filter((f) => f.status === "open" && Date.parse(f.updated) >= cutoff).slice(0, CONTEXT_LIMIT)
  if (!open.length) return ""
  const lines = open.map((f) => `- ${f.task}: ${f.title} (${age(f.updated)})`)
  return `\n\nOpen handoffs for ${project.name}. When the user continues one of these tasks, call handoff with action "read" and that task first:\n${lines.join("\n")}`
}

export default {
  id: "personal.handoff",
  async setup(ctx) {
    const directory = ctx.location.directory
    await ensureStore()

    await ctx.tool.transform((tools) => {
      tools.add({
        name: "handoff",
        options: { codemode: false },
        description: DESCRIPTION,
        input: INPUT,
        execute: async (input, toolCtx) => {
          try {
            const handlers = {
              write: () => doWrite(input, toolCtx, directory),
              read: () => doRead(input, directory),
              list: () => doList(input, directory),
              close: () => doClose(input, toolCtx, directory),
              note: () => doNote(input, toolCtx, directory),
              status: () => doStatus(),
            }
            return { content: await handlers[input.action]() }
          } catch (error) {
            if (error instanceof HandoffError) return { content: error.message }
            throw error
          }
        },
      })
    })

    const notes = new Map()
    await ctx.session.hook("context", async (event) => {
      try {
        if (!notes.has(event.sessionID)) notes.set(event.sessionID, await contextNote(directory))
        const note = notes.get(event.sessionID)
        if (!note) return
        const index = event.system.findLastIndex((part) => typeof part?.text === "string")
        if (index === -1) return
        event.system[index] = { ...event.system[index], text: event.system[index].text + note }
      } catch (error) {
        console.error("handoff context note failed", error)
      }
    })
  },
}
