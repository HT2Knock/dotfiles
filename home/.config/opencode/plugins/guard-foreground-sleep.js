const MIN_SLEEP_SECONDS = 5

const UNITS = { "": 1, s: 1, m: 60, h: 3600, d: 86400 }

function parse_duration(token) {
  const match = /^(\d+(?:\.\d+)?)([smhd]?)$/.exec(token)
  if (!match) return 0
  return Number(match[1]) * UNITS[match[2]]
}

export function foreground_sleep_seconds(command) {
  if (typeof command !== "string") return 0
  let longest = 0
  const pattern = /(?:^|[\n;|&($])\s*sleep\s+((?:\d+(?:\.\d+)?[smhd]?\s*)+)/g
  for (const match of command.matchAll(pattern)) {
    const total = match[1]
      .trim()
      .split(/\s+/)
      .reduce((sum, token) => sum + parse_duration(token), 0)
    if (total > longest) longest = total
  }
  return longest
}

export function block_message(seconds) {
  return `Foreground shell sleep of ${seconds} s is blocked. Retry with background: true if the wait is needed, or use an automation or notification instead of polling.`
}

export default {
  id: "personal.guard-foreground-sleep",
  async setup(ctx) {
    await ctx.tool.hook("execute.before", (event) => {
      if (event.tool !== "shell") return
      const input = event.input
      if (!input || typeof input !== "object" || input.background === true) return
      const seconds = foreground_sleep_seconds(input.command)
      if (seconds >= MIN_SLEEP_SECONDS) throw new Error(block_message(seconds))
    })
  },
}
