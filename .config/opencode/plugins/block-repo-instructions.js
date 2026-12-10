// Removes the project AGENTS.md instructions of the repositories listed below
// from the model system context. The global ~/.config/opencode/AGENTS.md and
// all other repositories keep their instructions.
//
// OpenCode V2 renders instructions as one system part:
//
//   Instructions from: <absolute path>
//   <content>
//
// The plugin matches each block by its file path and drops the blocked ones.
// Add or remove repository paths in BLOCKED_REPOS.
//
// A silent failure here costs about 3,000 tokens on every request, so setup
// runs a self test and the hook reports a leaked path once.

const MARKER = "Instructions from: ";

const BLOCKED_REPOS = ["/Users/ht2knock/work/airrlabs/adam/pim"];

function is_blocked(file_path) {
  return BLOCKED_REPOS.some(
    (repo) =>
      file_path === `${repo}/AGENTS.md` || file_path.startsWith(`${repo}/`),
  );
}

// Returns the text with every instruction block for a blocked repository removed.
// The text before the first block and every non-blocked block stay in order.
export function strip_blocked(text) {
  const starts = [];
  let at = text.indexOf(MARKER);
  while (at !== -1) {
    starts.push(at);
    at = text.indexOf(MARKER, at + MARKER.length);
  }
  if (starts.length === 0) return text;

  let result = text.slice(0, starts[0]);
  for (let i = 0; i < starts.length; i += 1) {
    const start = starts[i];
    const end = i + 1 < starts.length ? starts[i + 1] : text.length;
    const block = text.slice(start, end);
    const line_end = block.indexOf("\n");
    const file_path = block.slice(
      MARKER.length,
      line_end === -1 ? undefined : line_end,
    );
    if (!is_blocked(file_path)) result += block;
  }
  return result;
}

// Returns a blocked path that survived the strip, or null. A hit means the
// instruction format changed and the strip no longer matches.
export function find_leak(text) {
  return BLOCKED_REPOS.find((repo) => text.includes(repo)) ?? null;
}

// Fails setup when the strip logic breaks, instead of sending the blocked file
// to the model without a signal.
export function self_test() {
  const sample = [
    `${MARKER}/Users/ht2knock/.config/opencode/AGENTS.md`,
    "global rule",
    `${MARKER}${BLOCKED_REPOS[0]}/AGENTS.md`,
    "blocked rule",
    `${MARKER}${BLOCKED_REPOS[0]}/pkg/AGENTS.md`,
    "blocked sub rule",
    `${MARKER}/Users/ht2knock/dotfiles/AGENTS.md`,
    "other rule",
    "Today's date: test",
  ].join("\n");

  const out = strip_blocked(sample);

  if (out.includes("blocked rule") || out.includes("blocked sub rule")) {
    throw new Error("block-repo-instructions: self test did not strip the block");
  }
  if (!out.includes("global rule") || !out.includes("other rule")) {
    throw new Error("block-repo-instructions: self test removed a kept block");
  }
  if (!out.includes("Today's date: test")) {
    throw new Error("block-repo-instructions: self test lost the tail");
  }
  if (find_leak(out) !== null) {
    throw new Error("block-repo-instructions: self test reports a leak");
  }
  if (find_leak(`text with ${BLOCKED_REPOS[0]} inside`) === null) {
    throw new Error("block-repo-instructions: leak check did not fire");
  }
}

export default {
  id: "personal.block-repo-instructions",
  async setup(ctx) {
    self_test();

    let warned = false;
    await ctx.session.hook("context", (event) => {
      try {
        for (let i = 0; i < event.system.length; i += 1) {
          const part = event.system[i];
          if (typeof part?.text !== "string" || !part.text.includes(MARKER))
            continue;
          const text = strip_blocked(part.text);
          if (text !== part.text) event.system[i] = { ...part, text };
        }

        if (!warned) {
          const joined = event.system
            .map((part) => part?.text)
            .filter((text) => typeof text === "string")
            .join("\n");
          const leak = find_leak(joined);
          if (leak) {
            warned = true;
            console.error(
              `block-repo-instructions: blocked path still in context: ${leak}`,
            );
          }
        }
      } catch (error) {
        console.error("block-repo-instructions failed", error);
      }
    });
  },
};
