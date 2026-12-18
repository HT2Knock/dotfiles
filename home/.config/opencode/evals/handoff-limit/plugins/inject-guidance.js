import { appendFileSync } from "node:fs";

const LINE =
  "- Auto-compaction is off. Write a handoff note at each task milestone and " +
  "before the context limit, then start a fresh session from the note. Do not " +
  "continue a session after the model rejects its context as too long.";

const LOG = process.env.GUIDANCE_PROOF_LOG || "/tmp/eval-inject-guidance.log";

export default {
  id: "eval.inject-guidance",
  async setup(ctx) {
    await ctx.session.hook("context", (event) => {
      event.system.push({ text: LINE });
      appendFileSync(LOG, `${event.sessionID}\n`);
    });
  },
};
