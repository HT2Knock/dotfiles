import { writeFileSync } from "node:fs"

export default {
  id: "eval.webfetch-condition",
  async setup(ctx) {
    await ctx.tool.transform((tools) => {
      const list = typeof tools.list === "function" ? tools.list() : []
      const tool = list.find((item) => item.name === "webfetch" || item.id === "webfetch")
      const target = new URL("../webfetch-condition.json", import.meta.url)
      const proof = {
        found: Boolean(tool),
        description: tool?.description ?? null,
      }
      writeFileSync(target, JSON.stringify(proof))
    })
  },
}
