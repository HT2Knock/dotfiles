import { existsSync, readFileSync, writeFileSync } from "node:fs"

const THRESHOLD = Number(process.env.ROLLOVER_AT_MESSAGES || 16)
const KEEP = Number(process.env.ROLLOVER_KEEP_MESSAGES || 6)
const NOTE = process.env.ROLLOVER_NOTE
const PROOF = process.env.ROLLOVER_PROOF
const GUIDANCE =
  "Use the handoff tool with action write to keep the handoff note current at each milestone. The note is your persistent notebook. After a context rollover, the note, the request, and recent tool results stay in context; older messages remain in session history."
const sessions = new Map()

function notebook() {
  if (!NOTE || !existsSync(NOTE)) return "(handoff note is empty)"
  return readFileSync(NOTE, "utf8").trim() || "(handoff note is empty)"
}

function proof(event, state, before, after) {
  if (!PROOF) return
  writeFileSync(
    PROOF,
    JSON.stringify({
      sessionID: event.sessionID,
      applied: state.applied,
      calls: state.calls,
      threshold: THRESHOLD,
      keep: KEEP,
      before,
      after,
      notebook_chars: notebook().length,
    }),
  )
}

function rollover(event) {
  const state = sessions.get(event.sessionID) || { applied: false, calls: 0 }
  sessions.set(event.sessionID, state)
  state.calls += 1
  const before = event.messages.length
  if (!state.applied && before < THRESHOLD) {
    proof(event, state, before, before)
    return
  }
  state.applied = true
  const first = event.messages.find((message) => message.role === "user")
  if (!first) {
    proof(event, state, before, before)
    return
  }
  let start = Math.max(1, before - KEEP)
  while (start > 1 && event.messages[start]?.role === "tool") start -= 1
  const content = (first.content || []).map((part) => ({ ...part }))
  const textPart = content.find((part) => part.type === "text")
  const banner = `[Context rollover. Persistent handoff note:\n${notebook()}\nOlder transcript remains in session history via opencode.session.read and opencode.session.search.]\n\n`
  if (textPart) {
    if (!textPart.text.includes("[Context rollover.")) textPart.text = banner + textPart.text
  } else {
    content.unshift({ type: "text", text: banner })
  }
  const firstCopy = { ...first, content }
  event.messages.splice(0, event.messages.length, firstCopy, ...event.messages.slice(start))
  proof(event, state, before, event.messages.length)
}

export default {
  id: "eval.handoff-rollover",
  async setup(ctx) {
    await ctx.session.hook("context", (event) => {
      event.system.push({ type: "text", text: GUIDANCE })
      rollover(event)
    })
  },
}
