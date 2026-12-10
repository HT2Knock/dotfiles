// Drops the built-in "do not chain shell commands" line from the model system
// context. The eval in JT-notes/tech/opencode-harness-audit.md shows the line
// changes formatting only, and the model chains commands anyway.
//
// The line lives in OpenCode's own prompt, not in AGENTS.md, so a plugin is
// the only way to remove it. The wording can change between releases: when the
// Harness section is present without the line, the plugin warns once.

const NEEDLE = "Do not chain shell commands with separators";

const SECTION = "## Harness";

// Returns the text without the lines that contain the needle.
export function strip_line(text) {
  return text
    .split("\n")
    .filter((line) => !line.includes(NEEDLE))
    .join("\n");
}

export default {
  id: "personal.strip-no-chaining",
  async setup(ctx) {
    let stripped = false;
    let warned = false;

    await ctx.session.hook("context", (event) => {
      try {
        for (let i = 0; i < event.system.length; i += 1) {
          const part = event.system[i];
          if (typeof part?.text !== "string") continue;

          if (part.text.includes(NEEDLE)) {
            event.system[i] = { ...part, text: strip_line(part.text) };
            stripped = true;
            continue;
          }

          if (!stripped && !warned && part.text.includes(SECTION)) {
            warned = true;
            console.error(
              "strip-no-chaining: the Harness section has no chaining line; check the prompt wording",
            );
          }
        }
      } catch (error) {
        console.error("strip-no-chaining failed", error);
      }
    });
  },
};
