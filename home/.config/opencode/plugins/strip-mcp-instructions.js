// Removes the instruction block that an MCP server injects into the model
// context. Tool definitions stay; only the server's prose goes.
//
// A server's instructions arrive as one section:
//
//   <server name="library_docs">
//   ...prose...
//   </server>
//
// Some servers ship a blanket MUST rule ("call this before any code"), which
// is the booster anti-pattern in JT-notes/tech/opencode-harness-audit.md. The
// namespace name carries the offer instead.

const STRIPPED = ["library_docs", "context7", "reverse_engineer"];

export function strip_server(text, name) {
  const open = `<server name="${name}">`;
  const close = "</server>";
  let at = text.indexOf(open);
  while (at !== -1) {
    const end = text.indexOf(close, at);
    if (end === -1) break;
    text = text.slice(0, at) + text.slice(end + close.length);
    at = text.indexOf(open);
  }
  return text;
}

export function has_server(text, name) {
  return text.includes(`<server name="${name}">`);
}

export function self_test() {
  const sample = [
    "<mcp_instructions>",
    '<server name="keep_me">',
    "keep this prose",
    "</server>",
    '<server name="library_docs">',
    "MUST call before ANY code",
    "</server>",
    "</mcp_instructions>",
  ].join("\n");

  const out = strip_server(sample, "library_docs");

  if (out.includes("MUST call")) {
    throw new Error("strip-mcp-instructions: self test did not strip the block");
  }
  if (!out.includes("keep this prose") || has_server(out, "library_docs")) {
    throw new Error("strip-mcp-instructions: self test broke another block");
  }
}

export default {
  id: "personal.strip-mcp-instructions",
  async setup(ctx) {
    self_test();

    let warned = false;
    await ctx.session.hook("context", (event) => {
      try {
        for (let i = 0; i < event.system.length; i += 1) {
          const part = event.system[i];
          if (typeof part?.text !== "string" || !part.text.includes("<server name="))
            continue;

          let text = part.text;
          for (const name of STRIPPED) {
            if (has_server(text, name)) text = strip_server(text, name);
          }
          if (text !== part.text) event.system[i] = { ...part, text };
        }

        if (!warned) {
          const joined = event.system
            .map((part) => part?.text)
            .filter((text) => typeof text === "string")
            .join("\n");
          const left = STRIPPED.find((name) => has_server(joined, name));
          if (left) {
            warned = true;
            console.error(
              `strip-mcp-instructions: server block still in context: ${left}`,
            );
          }
        }
      } catch (error) {
        console.error("strip-mcp-instructions failed", error);
      }
    });
  },
};
