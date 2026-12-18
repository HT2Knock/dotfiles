const MARKER = "5. **Stop waiting on a blank or login page.**";

export function strip_rule(text) {
  const at = text.indexOf(MARKER);
  if (at === -1) return text;
  let end = text.indexOf("\n\n", at);
  end = end === -1 ? text.length : end + 2;
  return text.slice(0, at) + text.slice(end);
}

export default {
  id: "eval.strip-browse-stop",
  async setup(ctx) {
    await ctx.tool.hook("execute.after", (event) => {
      if (event.status !== "completed" || event.tool !== "skill") return;
      if (event.input?.id !== "browse") return;
      for (const part of event.result?.content ?? []) {
        if (typeof part?.text !== "string") continue;
        part.text = strip_rule(part.text);
      }
    });
  },
};
