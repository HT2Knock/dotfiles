import { writeFileSync } from "node:fs"

export default {
  id: "eval.handoff-budget-condition",
  async setup(ctx) {
    await ctx.tool.transform((tools) => {
      const list = typeof tools.list === "function" ? tools.list() : []
      const tool = list.find((item) => String(item.description ?? "").includes("Durable handoff note"))
      const target = new URL("../handoff-budget-condition.json", import.meta.url)
      const proof = {
        found: Boolean(tool),
        description: tool?.description ?? null,
        inputs: Object.keys(tool?.input?.properties ?? tool?.parameters?.properties ?? {}),
      }
      writeFileSync(target, JSON.stringify(proof))
    })
  },
}
