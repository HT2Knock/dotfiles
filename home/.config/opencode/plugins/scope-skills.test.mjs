import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import plugin, {
  detect_stacks,
  filter_available_skills,
  hidden_skills,
  self_test,
} from "./scope-skills.js";

function temp_project(files) {
  const root = mkdtempSync(path.join(os.tmpdir(), "scope-skills-test-"));
  for (const [name, content] of Object.entries(files)) {
    const target = path.join(root, name);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
  return root;
}

test("detects a Go module", () => {
  const root = temp_project({ "go.mod": "module example.com/x\n" });
  expect([...detect_stacks(root, root)].sort()).toEqual(["go"]);
  rmSync(root, { recursive: true, force: true });
});

test("detects a React project as js, react, and web", () => {
  const root = temp_project({
    "package.json": JSON.stringify({ dependencies: { react: "19.0.0" } }),
  });
  expect([...detect_stacks(root, root)].sort()).toEqual(["js", "react", "web"]);
  rmSync(root, { recursive: true, force: true });
});

test("detects a Vue project as js and web without react", () => {
  const root = temp_project({
    "package.json": JSON.stringify({ dependencies: { vue: "3.5.0" } }),
  });
  expect([...detect_stacks(root, root)].sort()).toEqual(["js", "web"]);
  rmSync(root, { recursive: true, force: true });
});

test("detects a Node backend as js only", () => {
  const root = temp_project({
    "package.json": JSON.stringify({ dependencies: { express: "5.0.0" } }),
  });
  expect([...detect_stacks(root, root)].sort()).toEqual(["js"]);
  rmSync(root, { recursive: true, force: true });
});

test("walks up from a subdirectory to the project root", () => {
  const root = temp_project({
    "go.mod": "module example.com/x\n",
    "services/api/main.go": "package main\n",
  });
  const sub = path.join(root, "services/api");
  expect([...detect_stacks(sub, root)].sort()).toEqual(["go"]);
  rmSync(root, { recursive: true, force: true });
});

test("hides skills that do not match the detected stacks", () => {
  const scopes = {
    "use-modern-go": ["go"],
    fallow: ["js"],
    "vercel-react-best-practices": ["react"],
  };
  expect([...hidden_skills(scopes, new Set(["go"]))].sort()).toEqual([
    "fallow",
    "vercel-react-best-practices",
  ]);
  expect([...hidden_skills(scopes, new Set(["js", "react", "web"]))].sort()).toEqual([
    "use-modern-go",
  ]);
});

test("removes only hidden skills from the available skills block", () => {
  const text = [
    "prefix",
    "<available_skills>",
    "  <skill>",
    "    <id>keep-me</id>",
    "    <description>keep</description>",
    "  </skill>",
    "  <skill>",
    "    <id>drop-me</id>",
    "    <description>drop</description>",
    "  </skill>",
    "</available_skills>",
    "suffix",
  ].join("\n");

  const out = filter_available_skills(text, new Set(["drop-me"]));

  expect(out).not.toContain("drop-me");
  expect(out).toContain("keep-me");
  expect(out).toContain("prefix");
  expect(out).toContain("suffix");
});

test("leaves text without a skill block unchanged", () => {
  const text = "plain system text";
  expect(filter_available_skills(text, new Set(["drop-me"]))).toBe(text);
});

test("self test passes", () => {
  expect(() => self_test()).not.toThrow();
});

test("plugin exposes the expected id", () => {
  expect(plugin.id).toBe("personal.scope-skills");
});
