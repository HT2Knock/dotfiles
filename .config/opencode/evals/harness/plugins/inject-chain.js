// Eval only: puts the built-in no-chaining line back. The global
// strip-no-chaining plugin removes it from every session, so the "with"
// condition for that rule needs this injection.

const LINE =
  '- Do not chain shell commands with separators like `echo "====";` or ' +
  "`printf '---'`; the output becomes noisy in a way that makes the user's " +
  "side of the conversation worse.";

export default {
  id: "eval.inject-chain",
  async setup(ctx) {
    await ctx.session.hook("context", (event) => {
      event.system.push({ text: LINE });
    });
  },
};
