import { existsSync, readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

const SCOPE_FILE = process.env.SKILL_STACKS_FILE || join(homedir(), ".config/opencode/skill-stacks.json");

const REACT_DEPS = new Set([
  "react",
  "react-dom",
  "next",
  "@remix-run/react",
  "@vitejs/plugin-react",
  "@vitejs/plugin-react-swc",
]);

const WEB_DEPS = new Set([
  ...REACT_DEPS,
  "vue",
  "nuxt",
  "svelte",
  "@sveltejs/kit",
  "solid-js",
  "@angular/core",
  "astro",
  "vite",
  "webpack",
  "parcel",
  "tailwindcss",
]);

const WEB_CONFIG = /^(next|vite|tailwind|astro|svelte|nuxt|remix|gatsby)\.config\./;

export function load_scopes(file = SCOPE_FILE) {
  try {
    const data = JSON.parse(readFileSync(file, "utf8"));
    const skills = data?.skills;
    if (!skills || typeof skills !== "object" || Array.isArray(skills)) return {};
    const out = {};
    for (const [id, stacks] of Object.entries(skills)) {
      if (Array.isArray(stacks) && stacks.every((stack) => typeof stack === "string")) {
        out[id] = stacks;
      }
    }
    return out;
  } catch (error) {
    console.error("scope-skills: cannot read scope file", error);
    return {};
  }
}

function dependencies(dir) {
  const file = join(dir, "package.json");
  if (!existsSync(file)) return [];
  try {
    const pkg = JSON.parse(readFileSync(file, "utf8"));
    return Object.keys({
      ...pkg.dependencies,
      ...pkg.devDependencies,
      ...pkg.peerDependencies,
    });
  } catch {
    return [];
  }
}

function scan_dir(dir, stacks) {
  if (existsSync(join(dir, "go.mod")) || existsSync(join(dir, "go.work"))) {
    stacks.add("go");
  }
  const deps = dependencies(dir);
  if (
    deps.length > 0 ||
    existsSync(join(dir, "tsconfig.json")) ||
    existsSync(join(dir, "jsconfig.json"))
  ) {
    stacks.add("js");
  }
  if (deps.some((dep) => REACT_DEPS.has(dep))) {
    stacks.add("react");
    stacks.add("web");
  }
  if (deps.some((dep) => WEB_DEPS.has(dep))) stacks.add("web");
  let names = [];
  try {
    names = readdirSync(dir);
  } catch {
    names = [];
  }
  if (names.some((name) => WEB_CONFIG.test(name) || name.endsWith(".html"))) {
    stacks.add("web");
  }
}

export function detect_stacks(directory, root) {
  const stacks = new Set();
  if (!directory) return stacks;
  let dir = resolve(directory);
  const project = root ? resolve(root) : null;
  while (true) {
    scan_dir(dir, stacks);
    if (existsSync(join(dir, ".git"))) break;
    if (project && dir === project) break;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return stacks;
}

export function hidden_skills(scopes, stacks) {
  const found = stacks instanceof Set ? stacks : new Set(stacks);
  const hidden = new Set();
  for (const [id, allowed] of Object.entries(scopes)) {
    if (!allowed.some((stack) => found.has(stack))) hidden.add(id);
  }
  return hidden;
}

export function filter_available_skills(text, hidden) {
  if (!hidden || hidden.size === 0 || !text.includes("<available_skills>")) return text;
  return text.replace(/<available_skills>[\s\S]*?<\/available_skills>/g, (block) =>
    block.replace(/\s*<skill>[\s\S]*?<\/skill>/g, (entry) => {
      const match = entry.match(/<id>([^<]+)<\/id>/);
      return match && hidden.has(match[1].trim()) ? "" : entry;
    }),
  );
}

export function self_test() {
  const sample = [
    "<available_skills>",
    "  <skill>",
    "    <id>keep-me</id>",
    "  </skill>",
    "  <skill>",
    "    <id>drop-me</id>",
    "  </skill>",
    "</available_skills>",
  ].join("\n");
  const out = filter_available_skills(sample, new Set(["drop-me"]));
  if (out.includes("<id>drop-me</id>") || !out.includes("<id>keep-me</id>")) {
    throw new Error("scope-skills: self test failed to filter the skill block");
  }
  const hidden = hidden_skills({ "keep-me": ["go"], "drop-me": ["web"] }, new Set(["go"]));
  if (hidden.has("keep-me") || !hidden.has("drop-me")) {
    throw new Error("scope-skills: self test failed to match stacks");
  }
}

let warned_missing = false;

export default {
  id: "personal.scope-skills",
  async setup(ctx) {
    self_test();
    if (!existsSync(SCOPE_FILE) && !warned_missing) {
      warned_missing = true;
      console.error(`scope-skills: scope file not found: ${SCOPE_FILE}`);
      return;
    }
    const scopes = load_scopes();
    const stacks = detect_stacks(ctx.location?.directory, ctx.location?.project?.directory);
    const hidden = hidden_skills(scopes, stacks);
    if (hidden.size === 0) return;

    await ctx.session.hook("context", (event) => {
      try {
        for (let i = 0; i < event.system.length; i += 1) {
          const part = event.system[i];
          if (typeof part?.text !== "string" || !part.text.includes("<available_skills>")) {
            continue;
          }
          const text = filter_available_skills(part.text, hidden);
          if (text !== part.text) event.system[i] = { ...part, text };
        }
      } catch (error) {
        console.error("scope-skills failed", error);
      }
    });
  },
};
