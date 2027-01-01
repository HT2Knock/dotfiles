import { existsSync } from "node:fs"
import { appendFile, chmod, mkdir, readdir, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"

const STORE = process.env.HANDOFF_STORE || path.join(os.homedir(), ".local/share/opencode/handoffs")
export const STORE_PATH = STORE
const MISSES = path.join(STORE, "_misses.md")
const MISSES_HEADER = "# Search misses\n\nAn answer was in tool output and opencode.session.search did not find it.\n\n"
const PUSH_STATE = path.join(STORE, ".git/handoff-push-state")
const HEADINGS = ["Goal", "State", "Decisions", "Next steps", "Constraints", "Read first", "User's words"]
const CONTEXT_LIMIT = 5
const CONTEXT_MAX_AGE_MS = 14 * 86_400_000
const CONTEXT_SESSIONS = 500
const MAX_READ_CHARS = 200_000
const READ_BUDGET_CHARS = 24_000
const READ_MARKER_RESERVE = 2_000
const LARGE_SECTION_CHARS = 6_000
const PRIORITY_SECTIONS = ["Goal", "Next steps", "Constraints", "User's words"]
const MAX_SESSIONS = 20
const TASK_PATTERN = /(?!UTF-|ISO-|RFC-|IEEE-|ANSI-)[A-Z]{2,}-\d+/
const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const AUTHOR = ["-c", "user.name=opencode-handoff", "-c", "user.email=handoff@localhost"]
const ACTIONS = ["read", "write", "list", "close", "note", "status"]
const LOCK_PATTERN = /index\.lock|another git process|cannot lock ref|Unable to create '.*\.lock'/
const LOCK_RETRY_DELAYS_MS = [50, 100, 200, 400, 800]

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
  echo "handoff store: gitleaks is missing. Install it with brew, go install, or your package manager." >&2
  exit 1
fi
gitleaks git --staged --no-banner --redact -l error -c "$(git rev-parse --show-toplevel)/.gitleaks.toml"
`

const DESCRIPTION = `Durable handoff note for one task, kept in git outside the project.

read: the user says continue, resume, or pick up a task. The branch key is used when task is omitted. After reading, check git status and git log, because the code can be newer than the note. A read returns a bounded view by default: every section heading and short section, with large sections cut and marked. Use section, offset, and limit to fetch an omitted part, or full: true for the whole note.
write: make the first note with body, or change an existing note with sections, append, or edits. Send only what changed and omit every other section: sections replace named sections, append adds text at a section end, edits replace exact old text with new. The tool applies sections, then append, then edits. body is Markdown with these ## headings: ${HEADINGS.join(", ")}; use it for a new note or a full rewrite. Keep State compact: current state only, one line per item, no copied logs or file bodies; replace stale lines instead of appending. In Decisions, record the chosen option, the rejected options, and why each was rejected. git keeps the earlier versions. Under "User's words", quote the user verbatim and append the new quote. A write reopens a closed note. task is required when the branch has no ABC-123 key.
list: the user asks which tasks have notes. project "*" lists every project.
close: the user says the task is finished or its PR merged.
note: an answer was in an old tool output and opencode.session.search missed it. The note records the miss.
status: the user asks about the store. Shows the path, last commit, last push, and gitleaks.

Past conversation is in opencode.session.search and opencode.session.read.`

const SEARCH_TRIGGER =
  'Call it when the user refers to earlier work, a past decision, or an earlier session, and when a fact may have been settled before this session. Pass scope "all" when the work may have happened in another clone or repository.'

const INPUT = {
  type: "object",
  properties: {
    action: { type: "string", enum: ACTIONS },
    task: { type: "string", description: 'Task key such as ADAM-1283, or a short slug. Default: the first ABC-123 in the branch name. Required when the branch has none.' },
    title: { type: "string", description: "write: one-line title. Default: the title already in the note." },
    body: { type: "string", description: "write: full Markdown body with every required ## heading. Use it for a new note or a full rewrite, not for an update." },
    sections: {
      type: "object",
      additionalProperties: { type: "string" },
      description: 'write: replace named sections, for example {"State": "new text"}. The heading and the other sections stay as they are.',
    },
    append: {
      type: "object",
      additionalProperties: { type: "string" },
      description: 'write: add text at the end of named sections, for example {"User\'s words": "\\"new quote\\""}. Use it for a quote, a decision, or a constraint.',
    },
    edits: {
      type: "array",
      description: "write: exact text replacements in the body, in order. Use for a sentence or a line, not a whole section.",
      items: {
        type: "object",
        properties: {
          old: { type: "string", description: "Exact text to find. It must occur once unless all is true." },
          new: { type: "string", description: "Replacement text. It may be empty." },
          all: { type: "boolean", description: "Replace every occurrence of old. Default: false." },
        },
        required: ["old", "new"],
        additionalProperties: false,
      },
    },
    section: { type: "string", description: 'read: one section to return, such as "State". Matches the start of a heading name.' },
    offset: { type: "integer", minimum: 0, description: "read: character offset to start from, inside the note body, or inside the selected section when section is set. A cut marker gives the offset to continue from." },
    limit: { type: "integer", minimum: 1, description: `read: maximum characters to return when section or offset is set. Default ${READ_BUDGET_CHARS}.` },
    full: { type: "boolean", description: "read: true returns the whole note (up to 200000 characters) instead of the bounded view. Use when the user asks for it." },
    text: { type: "string", description: "note: what was searched, and where the answer was." },
    project: { type: "string", description: 'list: a folder name in the store, or "*" for every project. Default: this project.' },
  },
  required: ["action"],
  additionalProperties: false,
}

const notesBySession = new Map()

class Refusal extends Error {}

async function spawn(command, args, { input, timeout = 15_000 } = {}) {
  let child
  try {
    child = Bun.spawn([command, ...args], {
      stdin: input === undefined ? "ignore" : new Blob([input]),
      stdout: "pipe",
      stderr: "pipe",
      signal: AbortSignal.timeout(timeout),
    })
  } catch (error) {
    if (error?.code === "ENOENT") return { missing: true, code: 127, stdout: "", stderr: `${command} is not installed` }
    throw error
  }
  const [stdout, stderr, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
  if (child.signalCode === "SIGTERM") return { code, stdout, stderr: `${command} did not finish within ${timeout / 1000} s`, timeout: true }
  return { code, stdout, stderr }
}

const git = (cwd, args, options) => spawn("git", ["-C", cwd, ...args], options)
const storeGit = (args, options) => spawn("git", ["-C", STORE, ...AUTHOR, ...args], options)

function isLockFailure(result) {
  return result.code !== 0 && LOCK_PATTERN.test(`${result.stderr}\n${result.stdout}`)
}

async function retryLock(run) {
  let result = await run()
  for (const delay of LOCK_RETRY_DELAYS_MS) {
    if (!isLockFailure(result)) return result
    await Bun.sleep(delay)
    result = await run()
  }
  return result
}

function failed(step, result) {
  return new Refusal(`${step} failed: ${(result.stderr || result.stdout).trim().split("\n")[0]}`)
}

async function ensureStore() {
  await mkdir(STORE, { recursive: true, mode: 0o700 })
  if (!existsSync(path.join(STORE, ".git"))) {
    const init = await git(STORE, ["init", "-q", "-b", "main"])
    if (init.code !== 0 && !existsSync(path.join(STORE, ".git"))) throw failed(`git init ${STORE}`, init)
  }
  const hooks = path.join(STORE, ".git/hooks")
  await mkdir(hooks, { recursive: true })
  const hook = path.join(hooks, "pre-commit")
  await writeFile(hook, PRE_COMMIT)
  await chmod(hook, 0o755)
  const local = await retryLock(() => git(STORE, ["config", "--local", "core.hooksPath", hooks]))
  if (local.code !== 0) throw failed("git config core.hooksPath", local)
  const config = path.join(STORE, ".gitleaks.toml")
  if (!existsSync(config)) await writeFile(config, GITLEAKS_CONFIG)
  if (!existsSync(MISSES)) await writeFile(MISSES, MISSES_HEADER)
  await trackConfig()
}

async function trackConfig() {
  const tracked = await storeGit(["ls-files", "--error-unmatch", ".gitleaks.toml"])
  if (tracked.code === 0) return
  await retryLock(() => storeGit(["add", "--", ".gitleaks.toml"]))
  const result = await retryLock(() => storeGit(["commit", "-q", "-m", "init: gitleaks config", "--", ".gitleaks.toml"]))
  if (result.code === 0) return
  const committed = await storeGit(["cat-file", "-e", "HEAD:.gitleaks.toml"])
  if (committed.code === 0) return
  throw failed("git commit .gitleaks.toml", result)
}

async function projectOf(directory) {
  const common = await git(directory, ["rev-parse", "--path-format=absolute", "--git-common-dir"])
  if (common.code !== 0) return { name: path.basename(directory) || "root", repo: undefined }
  const gitDir = common.stdout.trim()
  const repo = path.basename(gitDir) === ".git" ? path.dirname(gitDir) : gitDir.replace(/\.git$/, "")
  return { name: path.basename(repo) || "root", repo }
}

async function gitFacts(directory) {
  const [branch, sha] = await Promise.all([
    git(directory, ["rev-parse", "--abbrev-ref", "HEAD"]),
    git(directory, ["rev-parse", "--short", "HEAD"]),
  ])
  return {
    branch: branch.code === 0 ? branch.stdout.trim() : undefined,
    sha: sha.code === 0 ? sha.stdout.trim() : undefined,
  }
}

async function resolveTask(input, directory, required) {
  const explicit = input.task?.trim()
  if (explicit) {
    if (!SAFE_NAME.test(explicit)) throw new Refusal(`task "${explicit}" must use letters, digits, ".", "_" or "-". Call again with a safe task.`)
    return explicit
  }
  const { branch } = await gitFacts(directory)
  const match = branch?.match(TASK_PATTERN)
  if (match) return match[0]
  if (required) throw new Refusal(`The branch "${branch ?? "(none)"}" has no ABC-123 key. Call again with task, for example task: "homelab-dns".`)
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
  if (!value.startsWith('"')) return value
  try {
    return JSON.parse(value)
  } catch {
    return value
  }
}

function render(meta, body) {
  const lines = ["---"]
  for (const [key, value] of Object.entries(meta)) {
    if (value === undefined) continue
    if (Array.isArray(value)) lines.push(`${key}:`, ...value.map((item) => `  - ${JSON.stringify(item)}`))
    else lines.push(`${key}: ${JSON.stringify(value)}`)
  }
  return `${lines.join("\n")}\n---\n\n${body.trim()}\n`
}

function missingHeadings(body) {
  const headings = splitSections(body)
    .filter((section) => section.name)
    .map((section) => normalizeHeading(section.name))
  return HEADINGS.filter((name) => !headings.some((heading) => heading.startsWith(name.toLowerCase())))
}

function normalizeHeading(name) {
  return name.trim().toLowerCase().replace(/[’‘]/g, "'")
}

function splitSections(body) {
  const sections = []
  let offset = 0
  let fenced = false
  let current = { name: undefined, start: 0, contentStart: 0 }
  for (const line of body.split("\n")) {
    const lineStart = offset
    offset += line.length + 1
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced
    const heading = fenced ? undefined : line.match(/^##\s+(.+?)\s*$/)
    if (heading) {
      current.end = lineStart
      current.text = body.slice(current.contentStart, current.end)
      sections.push(current)
      current = { name: heading[1], start: lineStart, contentStart: Math.min(offset, body.length) }
    }
  }
  current.end = body.length
  current.text = body.slice(current.contentStart, current.end)
  sections.push(current)
  return sections
}

function matchSection(sections, name) {
  const wanted = normalizeHeading(name)
  if (!wanted) throw new Refusal("A section name is empty. Use a heading name such as State.")
  const named = sections.filter((section) => section.name)
  const exact = named.filter((section) => normalizeHeading(section.name) === wanted)
  if (exact.length === 1) return exact
  return named.filter((section) => normalizeHeading(section.name).startsWith(wanted))
}

function locateSection(sections, name) {
  const matches = matchSection(sections, name)
  if (matches.length === 0) {
    const names = sections.filter((section) => section.name).map((section) => section.name)
    throw new Refusal(`No section "${name}". Existing sections: ${names.join(", ")}. Use one of those names.`)
  }
  if (matches.length > 1) throw new Refusal(`Section "${name}" matches more than one heading: ${matches.map((section) => section.name).join(", ")}. Use the full name.`)
  return matches[0]
}

function rejectHeading(text, where) {
  if (splitSections(text).some((section) => section.name)) {
    throw new Refusal(`${where} must not contain a "## " line, because the tool owns the section headings. Use "###" inside a section.`)
  }
}

function spliceSection(body, section, text, append) {
  const inner = section.text.trim()
  const add = text.trim()
  const lead = section.text.match(/^\n*/)[0]
  const trail = section.text.match(/\n*$/)[0] || (section.end < body.length ? "\n" : "")
  const combined = append ? (inner && add ? `${inner}\n\n${add}` : inner || add) : add
  if (!combined) return `${body.slice(0, section.contentStart)}\n${body.slice(section.end)}`
  return body.slice(0, section.contentStart) + lead + combined + trail + body.slice(section.end)
}

function applySectionReplacements(body, changes) {
  let text = body
  for (const [name, replacement] of Object.entries(sectionObject(changes, "sections"))) {
    if (typeof replacement !== "string") throw new Refusal(`sections["${name}"] must be a string.`)
    rejectHeading(replacement, `sections["${name}"]`)
    text = spliceSection(text, locateSection(splitSections(text), name), replacement, false)
  }
  return text
}

function applyAppends(body, additions) {
  let text = body
  for (const [name, addition] of Object.entries(sectionObject(additions, "append"))) {
    if (typeof addition !== "string") throw new Refusal(`append["${name}"] must be a string.`)
    rejectHeading(addition, `append["${name}"]`)
    text = spliceSection(text, locateSection(splitSections(text), name), addition, true)
  }
  return text
}

function sectionObject(value, field) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Refusal(`${field} must be an object that maps section names to text.`)
  }
  return value
}

function applyEdits(body, edits) {
  if (!Array.isArray(edits)) throw new Refusal("edits must be a list of {old, new} objects.")
  let text = body
  for (const [index, edit] of edits.entries()) {
    const found = edit?.old
    const replacement = edit?.new
    if (typeof found !== "string" || !found) throw new Refusal(`edits[${index}].old is empty. Read the note again and copy the exact text.`)
    if (typeof replacement !== "string") throw new Refusal(`edits[${index}].new must be a string.`)
    if (found === replacement) throw new Refusal(`edits[${index}].old and new are identical.`)
    const count = text.split(found).length - 1
    if (count === 0) {
      if (replacement && text.includes(replacement)) {
        throw new Refusal(`edits[${index}].old is absent and new is already in the note, so the edit may already be applied. Read the note again.`)
      }
      throw new Refusal(`edits[${index}].old is not in the note. Read the note again and copy the exact text.`)
    }
    if (count > 1 && edit.all !== true) throw new Refusal(`edits[${index}].old occurs ${count} times. Add context to old, or set all: true.`)
    text = edit.all === true ? text.split(found).join(replacement) : text.replace(found, () => replacement)
  }
  return text
}

function sectionText(body) {
  const map = new Map()
  for (const section of splitSections(body)) map.set(section.name ?? "(intro)", section.text.trim())
  return map
}

function changedSectionNames(before, after) {
  const previous = sectionText(before)
  const next = sectionText(after)
  return [...next.keys()].filter((name) => previous.get(name) !== next.get(name))
}

function largeSectionNotice(body) {
  const large = [...sectionText(body).entries()]
    .filter(([, text]) => text.length > LARGE_SECTION_CHARS)
    .map(([name, text]) => `${name} ${text.length} chars`)
  if (!large.length) return ""
  return ` Large section warning (limit ${LARGE_SECTION_CHARS}): ${large.join(", ")}. Do not finish the turn yet. Keep State as a current index, not history. Call action: "write" again now with sections or edits to shorten every section above the limit.`
}

async function scanSecrets(content) {
  const result = await spawn(
    "gitleaks",
    ["stdin", "--no-banner", "--redact", "-l", "error", "-c", path.join(STORE, ".gitleaks.toml"), "--report-format", "json", "--report-path", "-"],
    { input: content },
  )
  if (result.missing) throw new Refusal("gitleaks is not installed, so the secret check cannot run. Install it with brew, go install, or your package manager.")
  if (result.code === 0) return
  const findings = safeJson(result.stdout)
  if (!Array.isArray(findings)) throw new Refusal(`gitleaks failed: ${(result.stderr || result.stdout).trim().split("\n")[0]}`)
  const lines = findings.map((finding) => `line ${finding.StartLine} (${finding.RuleID})`).join(", ")
  throw new Refusal(`Write refused. gitleaks found a possible secret at ${lines}. Replace it with a placeholder such as <password> and call write again.`)
}

function safeJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

async function commit(files, message) {
  const run = writeQueue.then(async () => {
    const add = await retryLock(() => storeGit(["add", "--", ...files]))
    if (add.code !== 0) throw failed("git add", add)
    const result = await retryLock(() => storeGit(["commit", "-q", "-m", message, "--", ...files]))
    if (result.code !== 0 && !/nothing to commit/.test(result.stdout + result.stderr)) {
      await storeGit(["reset", "-q", "--", ...files])
      throw failed("git commit", result)
    }
  })
  writeQueue = run.catch(() => {})
  await run
  pushQueue = pushQueue.then(push, push)
}

let writeQueue = Promise.resolve()
let pushQueue = Promise.resolve()

async function head() {
  const result = await storeGit(["rev-parse", "HEAD"])
  return result.code === 0 ? result.stdout.trim() : ""
}

async function push() {
  const remotes = await storeGit(["remote"])
  let state
  if (!remotes.stdout.split("\n").includes("origin")) {
    state = 'skipped: no remote "origin"'
  } else {
    const options = { timeout: 120_000 }
    let result = await storeGit(["push", "-q", "origin", "HEAD:main"], options)
    if (result.code !== 0 && /non-fast-forward|fetch first|cannot lock ref|rejected/.test(result.stderr + result.stdout)) {
      const pull = await storeGit(["pull", "-q", "--rebase", "origin", "main"], options)
      if (pull.code === 0) result = await storeGit(["push", "-q", "origin", "HEAD:main"], options)
      else {
        await storeGit(["rebase", "--abort"])
        result = pull
      }
    }
    state = result.code === 0 ? "ok" : `failed: ${(result.stderr || result.stdout).trim().split("\n")[0]}`
  }
  await writeFile(PUSH_STATE, `${JSON.stringify({ at: new Date().toISOString(), state, sha: await head() })}\n`)
}

async function pushStatus() {
  const current = await head()
  if (!existsSync(PUSH_STATE)) return "no push yet"
  const raw = (await Bun.file(PUSH_STATE).text()).trim()
  const state = safeJson(raw)
  if (!state?.sha) return raw
  if (state.sha !== current) return `pending: commit ${current.slice(0, 7)} is newer than the last push (${state.state})`
  return `${state.state} at ${state.at}`
}

async function notes(project) {
  const names = project === "*" ? (await readdir(STORE, { withFileTypes: true })).filter((entry) => entry.isDirectory() && entry.name !== ".git").map((entry) => entry.name) : [project]
  const found = []
  for (const name of names) {
    const dir = path.join(STORE, name)
    if (!existsSync(dir)) continue
    for (const entry of await readdir(dir)) {
      if (!entry.endsWith(".md")) continue
      const file = path.join(dir, entry)
      const { meta } = parse(await Bun.file(file).text())
      found.push({
        file,
        project: name,
        task: entry.slice(0, -3),
        title: meta.title ?? "",
        status: meta.status ?? "open",
        updated: meta.updated ?? new Date(Bun.file(file).lastModified).toISOString(),
      })
    }
  }
  return found.sort((a, b) => b.updated.localeCompare(a.updated))
}

function age(iso) {
  const days = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000)
  if (Number.isNaN(days)) return "unknown"
  return days <= 0 ? "today" : `${days}d ago`
}

const line = (note) => `${note.status.padEnd(4)}  ${note.project}/${note.task}  ${age(note.updated)}  ${note.title}  ${note.file}`

async function writeNote(input, sessionID, directory) {
  const fullBody = input.body?.trim()
  const patch = input.sections !== undefined || input.append !== undefined || input.edits !== undefined
  if (fullBody && patch) {
    throw new Refusal("write takes body for a full note, or sections, append, or edits for an update, not both. Call again with one form.")
  }
  const project = await projectOf(directory)
  const task = await resolveTask(input, directory, true)
  const file = path.join(STORE, project.name, `${task}.md`)
  const exists = existsSync(file)
  const previousNote = exists ? parse(await Bun.file(file).text()) : { meta: {}, body: "" }
  if (!exists && !fullBody) throw new Refusal("write needs body for a new note. Call again with a Markdown body that has the required ## headings.")
  if (!fullBody && !patch) throw new Refusal("write needs body for a new note, or sections, append, or edits for an update.")

  let body = fullBody ?? previousNote.body
  if (!fullBody) {
    if (input.sections !== undefined) body = applySectionReplacements(body, input.sections)
    if (input.append !== undefined) body = applyAppends(body, input.append)
    if (input.edits !== undefined) body = applyEdits(body, input.edits)
  }
  body = body.trim()
  const missing = missingHeadings(body)
  if (missing.length) throw new Refusal(`Body needs these ## headings: ${missing.join(", ")}. Add them and call write again.`)

  const title = input.title?.trim() || previousNote.meta.title
  if (!title) throw new Refusal("write needs title for a new note. Call again with a one-line title.")
  if (exists && previousNote.body.trim() === body && previousNote.meta.title === title && (previousNote.meta.status ?? "open") === "open") {
    return `No change: ${file} already has that text.`
  }
  const facts = await gitFacts(directory)
  const sessions = Array.isArray(previousNote.meta.source_sessions) ? previousNote.meta.source_sessions : []
  const content = render(
    {
      ...previousNote.meta,
      title,
      task,
      project: project.name,
      directory,
      branch: facts.branch,
      sha: facts.sha,
      status: "open",
      created: previousNote.meta.created ?? new Date().toISOString(),
      updated: new Date().toISOString(),
      source_sessions: [...sessions.filter((id) => id !== sessionID), sessionID].slice(-MAX_SESSIONS),
    },
    body,
  )
  await scanSecrets(content)
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, content)
  const verb = exists ? "update" : "write"
  await commit([path.relative(STORE, file)], `${project.name}/${task}: ${verb}\n\nsession: ${sessionID}`)
  notesBySession.delete(sessionID)
  const sha = (await head()).slice(0, 7)
  const warning = largeSectionNotice(body)
  if (!exists) return `Wrote ${file} (${body.length} chars). Commit ${sha}. Push runs in the background. Tell the user the path and the next steps.${warning}`
  const changed = changedSectionNames(previousNote.body, body)
  return `Updated ${file}: ${changed.join(", ") || "metadata only"} (${previousNote.body.trim().length} -> ${body.length} chars). Commit ${sha}. Push runs in the background.${warning}`
}

async function readNote(input, directory) {
  const project = await projectOf(directory)
  const task = await resolveTask(input, directory, false)
  if (!task) {
    const open = (await notes(project.name)).filter((note) => note.status === "open")
    if (!open.length) return `The branch has no ABC-123 key and project ${project.name} has no open notes. Call list, or search past sessions with opencode.session.search.`
    return `The branch has no ABC-123 key. Open notes for ${project.name}; call read with one task:\n${open.map(line).join("\n")}`
  }
  const hasSelection = input.section !== undefined || input.offset !== undefined || input.limit !== undefined
  if (input.full === true && hasSelection) {
    throw new Refusal("read takes full: true for the whole note, or section, offset, or limit for a part, not both.")
  }
  const show = (file, content, noteProject) => {
    if (hasSelection) return presentSlice(input, file, content, noteProject, task)
    if (input.full === true) return presentFull(file, content, noteProject)
    return presentBounded(file, content, noteProject, task)
  }
  const here = path.join(STORE, project.name, `${task}.md`)
  if (existsSync(here)) return show(here, await Bun.file(here).text(), project.name)
  const elsewhere = (await notes("*")).find((note) => note.task === task)
  if (elsewhere) return show(elsewhere.file, await Bun.file(elsewhere.file).text(), elsewhere.project)
  return `No note for task ${task}. Try opencode.session.search with a phrase from the task.`
}

function headerLine(file, project) {
  return project ? `${file} (project ${project})` : file
}

function presentFull(file, content, project) {
  const cut = content.length > MAX_READ_CHARS ? `${content.slice(0, MAX_READ_CHARS)}\n[cut at ${MAX_READ_CHARS} characters]` : content
  return `${headerLine(file, project)}\n\n${cut}`
}

function readOffset(input) {
  const value = input.offset ?? 0
  if (!Number.isInteger(value) || value < 0) throw new Refusal("offset must be a non-negative integer.")
  return value
}

function readLimit(input) {
  const value = input.limit ?? READ_BUDGET_CHARS
  if (!Number.isInteger(value) || value < 1) throw new Refusal("limit must be a positive integer.")
  return Math.min(value, MAX_READ_CHARS)
}

function presentSlice(input, file, content, project, task) {
  const { body } = parse(content)
  const source = body.trim()
  const offset = readOffset(input)
  const limit = readLimit(input)
  const header = headerLine(file, project)
  if (input.section !== undefined) {
    const section = locateSection(splitSections(source), input.section)
    const text = section.text
    if (offset > text.length) throw new Refusal(`offset ${offset} is past the end of section "${section.name}" (${text.length} chars).`)
    const end = Math.min(text.length, offset + limit)
    const more = end < text.length ? `\n[${text.length - end} chars left in "${section.name}". Continue with action: "read", task: "${task}", section: "${section.name}", offset: ${end}.]` : ""
    return `${header}\n[section "${section.name}" chars ${offset}-${end} of ${text.length}]\n\n## ${section.name}\n${text.slice(offset, end)}${more}`
  }
  if (offset > source.length) throw new Refusal(`offset ${offset} is past the end of the note body (${source.length} chars).`)
  const end = Math.min(source.length, offset + limit)
  const more = end < source.length ? `\n[${source.length - end} chars left in the note body. Continue with action: "read", task: "${task}", offset: ${end}.]` : ""
  return `${header}\n[note body chars ${offset}-${end} of ${source.length}]\n\n${source.slice(offset, end)}${more}`
}

function isPrioritySection(name) {
  if (!name) return false
  const normalized = normalizeHeading(name)
  return PRIORITY_SECTIONS.some((heading) => normalized.startsWith(normalizeHeading(heading)))
}

function allocateTier(indices, lengths, budget) {
  const kept = new Array(lengths.length).fill(0)
  const deferred = []
  let remaining = budget
  for (const index of indices) {
    const length = lengths[index]
    if (length <= remaining) {
      kept[index] = length
      remaining -= length
    } else {
      deferred.push(index)
    }
  }
  for (const [position, index] of deferred.entries()) {
    const share = Math.floor(remaining / (deferred.length - position))
    kept[index] = Math.max(0, Math.min(lengths[index], share))
    remaining -= kept[index]
  }
  return { kept, remaining }
}

function allocateBody(items, budget) {
  const lengths = items.map((item) => item.chunk.length)
  const priority = []
  const others = []
  for (const [index, item] of items.entries()) {
    if (isPrioritySection(item.section.name)) priority.push(index)
    else others.push(index)
  }
  const first = allocateTier(priority, lengths, budget)
  const second = allocateTier(others, lengths, first.remaining)
  return first.kept.map((length, index) => length + second.kept[index])
}

function presentBounded(file, content, project, task) {
  if (content.length <= READ_BUDGET_CHARS) return presentFull(file, content, project)
  const { body } = parse(content)
  const source = body.trim()
  const front = content.slice(0, content.length - body.length).trimEnd()
  const items = splitSections(source).map((section) => ({
    section,
    heading: section.name ? source.slice(section.start, section.contentStart) : "",
    chunk: source.slice(section.start, section.end),
  }))
  const header = `${headerLine(file, project)}\n${front}\n`
  const budget = Math.max(0, READ_BUDGET_CHARS - header.length - READ_MARKER_RESERVE)
  const kept = allocateBody(items, budget)
  const trimmed = []
  const parts = []
  for (const [index, item] of items.entries()) {
    if (kept[index] >= item.chunk.length) {
      parts.push(item.chunk)
      continue
    }
    const name = item.section.name
    const text = item.section.text
    const shown = Math.max(0, Math.min(text.length, kept[index] - item.heading.length))
    const prefix = text.slice(0, shown)
    const omit = text.length - shown
    const separator = prefix && !prefix.endsWith("\n") ? "\n" : ""
    const marker = name
      ? `${separator}[... "${name}" cut: ${shown} of ${text.length} chars shown. If the task needs the rest, call action: "read", task: "${task}", section: "${name}", offset: ${shown}.]`
      : `${separator}[... ${omit} chars cut at body offset ${shown}. If the task needs it, call action: "read", offset: ${shown}.]`
    parts.push(`${item.heading}${prefix}${marker}\n`)
    trimmed.push({ name: name ?? "(intro)", shown, omit })
  }
  const omitted = trimmed.map((part) => `${part.name} (${part.omit} of ${part.shown + part.omit} chars omitted)`).join("; ")
  const notice = `[Bounded read: ${content.length} chars in note. All section headings are present. Cut sections: ${omitted}. Read a cut part only when the task needs it, with action: "read", task: "${task}", section, and offset. Use full: true only when the user asks for the full note.]`
  return `${header}${notice}\n\n${parts.join("")}`.trimEnd() + "\n"
}

async function listNotes(input, directory) {
  const project = input.project?.trim() || (await projectOf(directory)).name
  if (project !== "*" && !SAFE_NAME.test(project)) throw new Refusal(`project "${project}" must be a folder name in the store, or "*".`)
  const found = await notes(project)
  if (!found.length) return project === "*" ? "No notes in any project." : `No notes for project ${project}. Call write to make the first one.`
  return found.map(line).join("\n")
}

async function closeNote(input, sessionID, directory) {
  const project = await projectOf(directory)
  const task = await resolveTask(input, directory, true)
  const file = path.join(STORE, project.name, `${task}.md`)
  if (!existsSync(file)) throw new Refusal(`No note for ${project.name}/${task}. Call list to see the tasks.`)
  const { meta, body } = parse(await Bun.file(file).text())
  await writeFile(file, render({ ...meta, status: "done", updated: new Date().toISOString() }, body))
  await commit([path.relative(STORE, file)], `${project.name}/${task}: close\n\nsession: ${sessionID}`)
  notesBySession.delete(sessionID)
  return `Closed ${file}. New sessions no longer list it.`
}

async function recordMiss(input, sessionID, directory) {
  const text = input.text?.trim()
  if (!text) throw new Refusal("note needs text: what was searched, and where the answer was.")
  const project = await projectOf(directory)
  const entry = `- ${new Date().toISOString()} ${project.name} ${sessionID}: ${text.replace(/\s+/g, " ")}\n`
  await scanSecrets(entry)
  await appendFile(MISSES, entry)
  await commit([path.relative(STORE, MISSES)], `note: search miss\n\nsession: ${sessionID}`)
  const count = (await Bun.file(MISSES).text()).split("\n").filter((row) => row.startsWith("- ")).length
  return `Recorded in ${MISSES} (${count} misses). At 3 misses in 2 weeks, build the tool-output index.`
}

async function status() {
  const [log, remotes, gitleaks, found, pushed] = await Promise.all([
    storeGit(["log", "-1", "--format=%h %cI %s"]),
    storeGit(["remote", "-v"]),
    spawn("gitleaks", ["version"]),
    notes("*"),
    pushStatus(),
  ])
  return [
    `store: ${STORE}`,
    `notes: ${found.length} (${found.filter((note) => note.status === "open").length} open)`,
    `last commit: ${log.stdout.trim() || "none"}`,
    `remote: ${remotes.stdout.trim().split("\n")[0] || "none"}`,
    `last push: ${pushed}`,
    `gitleaks: ${gitleaks.missing ? "missing, writes are refused" : gitleaks.stdout.trim()}`,
  ].join("\n")
}

async function contextNote(directory) {
  const project = await projectOf(directory)
  const cutoff = Date.now() - CONTEXT_MAX_AGE_MS
  const open = (await notes(project.name))
    .filter((note) => note.status === "open" && Date.parse(note.updated) >= cutoff)
    .slice(0, CONTEXT_LIMIT)
  if (!open.length) return ""
  const rows = open.map((note) => `- ${note.task}: ${note.title} (${age(note.updated)})`)
  return `\n\nOpen handoff notes for ${project.name}. When the user continues one, call handoff with action "read" and that task first:\n${rows.join("\n")}`
}

async function run(input, sessionID, directory) {
  switch (input.action) {
    case "write":
      return writeNote(input, sessionID, directory)
    case "read":
      return readNote(input, directory)
    case "list":
      return listNotes(input, directory)
    case "close":
      return closeNote(input, sessionID, directory)
    case "note":
      return recordMiss(input, sessionID, directory)
    case "status":
      return status()
    default:
      throw new Refusal(`action must be one of: ${ACTIONS.join(", ")}.`)
  }
}

export default {
  id: "personal.handoff",
  async setup(ctx) {
    const directory = ctx.location.directory
    await ensureStore()

    await ctx.tool.transform((tools) => {
      const search = tools.list().find((tool) => tool.name === "search" && tool.options?.namespace === "opencode.session")
      if (search) tools.update(search.id, (tool) => (tool.description = `${tool.description} ${SEARCH_TRIGGER}`))

      tools.add({
        name: "handoff",
        options: { codemode: false },
        description: DESCRIPTION,
        input: INPUT,
        execute: async (input, toolCtx) => {
          try {
            return { content: await run(input, toolCtx.sessionID, directory) }
          } catch (error) {
            if (error instanceof Refusal) throw new Error(error.message)
            throw error
          }
        },
      })
    })

    await ctx.session.hook("context", async (event) => {
      try {
        if (!notesBySession.has(event.sessionID)) {
          if (notesBySession.size >= CONTEXT_SESSIONS) notesBySession.delete(notesBySession.keys().next().value)
          notesBySession.set(event.sessionID, await contextNote(directory))
        }
        const note = notesBySession.get(event.sessionID)
        if (!note) return
        const last = event.system.findLastIndex((part) => typeof part?.text === "string")
        if (last === -1) return
        event.system[last] = { ...event.system[last], text: event.system[last].text + note }
      } catch (error) {
        console.error("handoff context note failed", error)
      }
    })
  },
}
