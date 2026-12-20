import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderMermaidSVG, THEMES } from "beautiful-mermaid";
import { marked } from "marked";

const inputPath = process.argv[2];
if (!inputPath) {
  process.stderr.write("usage: preview.mjs MARKDOWN_FILE [--stdin]\n");
  process.exit(2);
}

const source = process.argv.includes("--stdin")
  ? readFileSync(0, "utf8")
  : readFileSync(inputPath, "utf8");
const mmdcPath = fileURLToPath(new URL("../../bin/mmdc-chrome.sh", import.meta.url));

function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}

function parseFrontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  if (!match) {
    return { body: text, meta: {} };
  }
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    const field = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line.trim());
    if (field) {
      meta[field[1]] = field[2].replace(/^['"]|['"]$/g, "");
    }
  }
  return { body: text.slice(match[0].length), meta };
}

function renderWithMmdc(text) {
  if (!existsSync(mmdcPath)) {
    return null;
  }
  const result = spawnSync(
    mmdcPath,
    ["-i", "-", "-o", "-", "-e", "svg", "-b", "transparent", "-t", "dark", "-q"],
    {
      input: text,
      encoding: "utf8",
      timeout: 30000,
      maxBuffer: 20 * 1024 * 1024,
    },
  );
  const svg = (result.stdout || "").trim();
  return result.status === 0 && svg.startsWith("<svg") ? svg : null;
}

function renderMermaidDiagram(text, index) {
  const { body, meta } = parseFrontmatter(text);
  const title = meta.accTitle || meta.title || "";
  const description = meta.accDescr || title || `Mermaid diagram ${index}`;

  let svg;
  try {
    svg = renderMermaidSVG(body, THEMES["tokyo-night"]);
  } catch (error) {
    svg = renderWithMmdc(text);
    if (!svg) {
      const message = error instanceof Error ? error.message : String(error);
      return [
        `<figure class="diagram diagram-failed" aria-label="${escapeHtml(description)}">`,
        `<pre><code>${escapeHtml(text)}</code></pre>`,
        `<figcaption>${escapeHtml(message)}</figcaption>`,
        "</figure>\n",
      ].join("");
    }
  }

  const caption = title ? `<figcaption>${escapeHtml(title)}</figcaption>` : "";
  return [
    `<figure class="diagram" role="img" aria-label="${escapeHtml(description)}" title="Click to zoom">`,
    svg,
    caption,
    "</figure>\n",
  ].join("");
}

let diagramIndex = 0;
marked.use({
  renderer: {
    code(token) {
      const language = (token.lang || "").trim().split(/\s+/)[0].toLowerCase();
      if (language === "mermaid") {
        diagramIndex += 1;
        return renderMermaidDiagram(token.text, diagramIndex);
      }
      const className = language ? ` class="language-${escapeHtml(language)}"` : "";
      return `<pre><code${className}>${escapeHtml(token.text)}</code></pre>\n`;
    },
  },
});

const body = marked.parse(source, { gfm: true });
const heading = source.match(/^#\s+(.+?)\s*#*\s*$/m);
const title = heading
  ? heading[1].replace(/[`*_]/g, "").trim()
  : basename(inputPath, extname(inputPath));

const cacheRoot = process.env.XDG_CACHE_HOME
  ? join(process.env.XDG_CACHE_HOME, "markdown-preview")
  : join(homedir(), ".cache", "markdown-preview");
mkdirSync(cacheRoot, { recursive: true });
const hash = createHash("sha256").update(inputPath).digest("hex").slice(0, 16);
const outputPath = join(cacheRoot, `${basename(inputPath, extname(inputPath))}-${hash}.html`);

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
:root { color-scheme: dark; }
html, body, *, *::before, *::after { box-sizing: border-box; }
body {
  margin: 0;
  background: #1a1b26;
  color: #c0caf5;
  font: 16px/1.7 Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
}
main {
  max-width: 860px;
  margin: 0 auto;
  padding: 48px 28px 96px;
}
h1, h2, h3, h4, h5, h6 {
  color: #7aa2f7;
  line-height: 1.3;
  margin-top: 1.8em;
  margin-bottom: 0.6em;
}
h1 { margin-top: 0; color: #c0caf5; font-size: 2rem; }
h2 { font-size: 1.45rem; border-bottom: 1px solid #3b4261; padding-bottom: 0.3em; }
a { color: #7dcfff; }
strong { color: #e0af68; }
code {
  padding: 0.15em 0.35em;
  border-radius: 4px;
  background: #24283b;
  color: #9ece6a;
  font: 0.9em ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
pre {
  padding: 16px;
  border: 1px solid #3b4261;
  border-radius: 8px;
  background: #24283b;
  overflow-x: auto;
}
pre code { padding: 0; background: none; color: inherit; }
blockquote {
  margin: 1.2em 0;
  padding: 0.4em 1em;
  border-left: 4px solid #7aa2f7;
  border-radius: 0 6px 6px 0;
  background: #1f2335;
  color: #a9b1d6;
}
table { width: 100%; border-collapse: collapse; margin: 1.2em 0; }
th, td { padding: 8px 12px; border: 1px solid #3b4261; text-align: left; }
th { background: #24283b; }
hr { margin: 2em 0; border: none; border-top: 1px solid #3b4261; }
img, svg { max-width: 100%; }
figure.diagram {
  width: min(1500px, calc(100vw - 32px));
  margin: 32px 0 40px 50%;
  transform: translateX(-50%);
  padding: 18px;
  border: 1px solid #3b4261;
  border-radius: 10px;
  background: #1a1b26;
  overflow-x: auto;
  cursor: zoom-in;
}
figure.diagram svg { display: block; width: auto; max-width: 100%; height: auto; margin: 0 auto; }
figure.diagram figcaption { margin-top: 12px; color: #a9b1d6; font-size: 0.9rem; text-align: center; }
figure.diagram.zoomed {
  position: fixed;
  inset: 0;
  z-index: 100;
  width: auto;
  height: auto;
  margin: 0;
  transform: none;
  border: 0;
  border-radius: 0;
  padding: 24px;
  background: #1a1b26;
  overflow: auto;
  cursor: zoom-out;
}
figure.diagram.zoomed svg { width: auto; max-width: none; margin: 0 auto; }
figure.diagram-failed { cursor: default; border-color: #f7768e; }
figure.diagram-failed figcaption { color: #f7768e; }
</style>
</head>
<body>
<main>
${body}</main>
<script>
for (const diagram of document.querySelectorAll('figure.diagram')) {
  if (!diagram.querySelector('svg')) continue;
  diagram.addEventListener('click', () => diagram.classList.toggle('zoomed'));
}
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  for (const diagram of document.querySelectorAll('figure.diagram.zoomed')) {
    diagram.classList.remove('zoomed');
  }
});
</script>
</body>
</html>
`;

writeFileSync(outputPath, html);
process.stdout.write(`${outputPath}\n`);
