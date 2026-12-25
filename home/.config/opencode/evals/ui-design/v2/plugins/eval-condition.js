import { appendFileSync } from "node:fs";

const LOG = process.env.EVAL_PROOF_LOG || "/tmp/ui-design-v2-proof.jsonl";
const ARM = process.env.EVAL_ARM || "none";
const UI_SKILLS = [
  "ui-design",
  "checklist-design",
  "web-design-guidelines",
  "modern-web-guidance",
  "impeccable",
  "ui-ux-pro-max",
];
const SESSION_TOOL_PREFIX = "opencode_session_";
const SESSION_POINTER = "tools.opencode.session.";

const logged = new Set();
let removed = new Set();
let pointerStripped = 0;

function proof(entry) {
  appendFileSync(LOG, JSON.stringify(entry) + "\n");
}

function skillIds(system) {
  const ids = new Set();
  const pattern = /<skill>\s*<id>([^<]+)<\/id>/g;
  for (const part of system ?? []) {
    if (typeof part?.text !== "string") continue;
    for (const match of part.text.matchAll(pattern)) ids.add(match[1].trim());
  }
  return [...ids];
}

export default {
  id: "eval.ui-design-condition",
  async setup(ctx) {
    await ctx.tool.transform((editor) => {
      for (const tool of editor.list()) {
        if (tool.id.startsWith(SESSION_TOOL_PREFIX)) {
          removed.add(tool.id);
          editor.remove(tool.id);
        }
      }
    });

    await ctx.session.hook("context", async (event) => {
      let stripped = 0;
      for (let i = 0; i < (event.system?.length ?? 0); i += 1) {
        const part = event.system[i];
        if (typeof part?.text !== "string" || !part.text.includes(SESSION_POINTER)) continue;
        const text = part.text
          .split("\n")
          .filter((line) => !line.includes(SESSION_POINTER))
          .join("\n");
        if (text !== part.text) {
          event.system[i] = { ...part, text };
          stripped += 1;
        }
      }
      pointerStripped += stripped;

      if (logged.has(event.sessionID)) return;
      logged.add(event.sessionID);
      const left = (await ctx.tool.list())
        .map((tool) => tool.id)
        .filter((id) => id.startsWith(SESSION_TOOL_PREFIX));
      const ids = skillIds(event.system);
      proof({
        sessionID: event.sessionID,
        arm: ARM,
        skill_ids: ids.filter((id) => UI_SKILLS.includes(id)),
        skill_ids_all: ids,
        ui_skills_found: ids.filter((id) => UI_SKILLS.includes(id)),
        skill_count: ids.length,
        session_tools_removed: [...removed].sort(),
        session_tools_left: left.sort(),
        pointer_stripped: pointerStripped,
      });
    });
  },
};
