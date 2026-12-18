const RULE_START = "5. **Stop waiting on a blank or login page.**";

const OLD_RULE = `5. **Stop waiting on a blank or login page.** After two \`wait_for\` timeouts on
   the same tab, inspect the page state (URL, title, \`readyState\`, visible
   controls) and hand the tab to the user with \`handoff\`. Do not wait again on
   the same page.`;

export function restore_previous(text) {
  const at = text.indexOf(RULE_START);
  if (at === -1) return text;
  let end = text.indexOf("\n\n", at);
  end = end === -1 ? text.length : end;
  return text.slice(0, at) + OLD_RULE + text.slice(end);
}

export default {
  id: "eval.previous-browse-stop",
  async setup(ctx) {
    await ctx.tool.hook("execute.after", (event) => {
      if (event.status !== "completed" || event.tool !== "skill") return;
      if (event.input?.id !== "browse") return;
      for (const part of event.result?.content ?? []) {
        if (typeof part?.text !== "string") continue;
        part.text = restore_previous(part.text);
      }
    });
  },
};
