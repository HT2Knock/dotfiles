import { appendFileSync } from "node:fs";

// Eval only: removes the global AGENTS.md block from the system context.
const MARKER =
  "Instructions from: /Users/ht2knock/dotfiles/home/.config/opencode/AGENTS.md";

export default {
  id: "eval.strip-global",
  async setup(ctx) {
    await ctx.session.hook("context", (event) => {
      for (let i = 0; i < event.system.length; i += 1) {
        const part = event.system[i];
        if (typeof part?.text !== "string") continue;
        const at = part.text.indexOf(MARKER);
        if (at === -1) continue;
        const rest = part.text.slice(at + MARKER.length);
        const next = rest.search(/\nInstructions from: |\nToday's date: /);
        const end = next === -1 ? part.text.length : at + MARKER.length + next;
        const before = part.text.length;
        event.system[i] = {
          ...part,
          text: part.text.slice(0, at) + part.text.slice(end),
        };
        appendFileSync(
          "/tmp/eval-strip-global.log",
          `${before} -> ${event.system[i].text.length}\n`,
        );
      }
    });
  },
};
