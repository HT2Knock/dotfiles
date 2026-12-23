import { appendFileSync } from "node:fs";

const LOG = process.env.UI_DESIGN_PROOF_LOG || "/tmp/ui-design-condition.log";
const CONDITION = process.env.UI_DESIGN_CONDITION || "with";
const SKILL_BLOCK = /<skill>\s*<id>ui-design<\/id>[\s\S]*?<\/skill>\n?/;

export function stripUiDesign(text) {
  return text.replace(SKILL_BLOCK, "");
}

export default {
  id: "eval.ui-design-condition",
  async setup(ctx) {
    await ctx.session.hook("context", (event) => {
      let had = false;
      let stripped = false;
      let before = 0;
      let after = 0;
      for (let i = 0; i < (event.system?.length ?? 0); i += 1) {
        const part = event.system[i];
        if (typeof part?.text !== "string" || !part.text.includes("<id>ui-design</id>")) {
          continue;
        }
        had = true;
        before += part.text.length;
        let text = part.text;
        if (CONDITION === "without") {
          text = stripUiDesign(text);
          if (text !== part.text) {
            stripped = true;
            event.system[i] = { ...part, text };
          }
        }
        after += text.length;
      }
      appendFileSync(
        LOG,
        JSON.stringify({
          sessionID: event.sessionID,
          condition: CONDITION,
          had,
          stripped,
          before,
          after,
        }) + "\n",
      );
    });
  },
};
