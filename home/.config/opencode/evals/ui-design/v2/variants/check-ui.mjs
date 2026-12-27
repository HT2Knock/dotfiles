#!/usr/bin/env node
import { createRequire } from "node:module";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const USAGE = `usage: node check-ui.mjs --url <base> [options]

Checks rendered-behavior properties of a running web UI with the project's
Playwright. Run it from the project root.

  --url <base>          base URL of the running app (required)
  --path <path>         page to check; repeat for more pages (default /)
  --widths <list>       viewport widths, comma separated (default 320,390,1280)
  --setup <file>        JSON steps run once before the pages (sign in); the session is reused
  --storage-state <file> start from a saved Playwright session (cookies, storage)
  --flow <file>         JSON flow {"path": "/x", "steps": [...]}; repeat for more
  --tabs <n>            Tab presses per page for the focus walk (default 25)
  --no-explore          do not open dialogs or select a row on each page
  --out <dir>           write report.json and screenshots of flagged states
  --json                print the report as JSON

Step: {"do": "goto", "path": "/x"} | {"do": "click", <target>} |
  {"do": "fill", <target>, "value": "text"} | {"do": "check", <target>} |
  {"do": "press", "key": "Enter"} | {"do": "wait", "ms": 500} |
  {"do": "waitFor", <target>, "timeout": 30000} | {"do": "scroll", "to": "bottom"}
Target: "role" + "name" | "label" | "text" | "css". A name, label, or text
written as "/pattern/" is a case-insensitive regular expression.

Properties:
  P1 overflow       no sideways scroll, no element past the viewport edge
  P2 covered        no fixed/sticky layer covers a control or an error text
  P3 focus-visible  each Tab stop shows a visible focus change and is not hidden
  P4 error-behind   opening a dialog does not show a new error outside it
  P5 announce       a new error is in a live region or holds focus; no double announcement
  P6 focus-lost     an action does not drop focus to <body>

Exit code: 0 no flags, 1 flags found, 3 usage or setup error.`;

function parseArgs(argv) {
  const options = { paths: [], flows: [], widths: [320, 390, 1280], tabs: 25, explore: true, json: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = () => {
      const value = argv[index + 1];
      if (value === undefined) fail(`${arg} needs a value`);
      index += 1;
      return value;
    };
    if (arg === "--url") options.url = next().replace(/\/$/, "");
    else if (arg === "--path") options.paths.push(next());
    else if (arg === "--widths") options.widths = next().split(",").map((w) => Number.parseInt(w, 10)).filter(Boolean);
    else if (arg === "--setup") options.setup = readJson(next());
    else if (arg === "--flow") options.flows.push(readJson(next()));
    else if (arg === "--storage-state") options.storageState = resolve(next());
    else if (arg === "--tabs") options.tabs = Number.parseInt(next(), 10);
    else if (arg === "--no-explore") options.explore = false;
    else if (arg === "--out") options.out = resolve(next());
    else if (arg === "--json") options.json = true;
    else if (arg === "--help" || arg === "-h") {
      console.log(USAGE);
      process.exit(0);
    } else fail(`unknown option ${arg}`);
  }
  if (!options.url) fail("--url is required");
  if (options.paths.length === 0 && options.flows.length === 0) options.paths.push("/");
  return options;
}

function fail(message) {
  console.error(`check-ui: ${message}\n\n${USAGE}`);
  process.exit(3);
}

function die(message) {
  console.error(`check-ui: ${message}`);
  process.exit(3);
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    fail(`cannot read JSON ${file}: ${error.message}`);
  }
}

function loadPlaywright() {
  const require = createRequire(join(process.cwd(), "package.json"));
  for (const name of ["playwright", "@playwright/test", "playwright-core"]) {
    try {
      return require(name);
    } catch {}
  }
  die("no Playwright in this project. Run from the project root, or install it: npm install -D playwright && npx playwright install chromium");
}

function initScript() {
  const LIVE_SELECTOR = '[aria-live]:not([aria-live="off"]), [role="status"], [role="alert"], [role="log"]';
  const state = { log: [], last: new Map(), ids: new WeakMap(), next: 1 };
  const ERROR_WORDS = /\b(error|errors|failed|failure|fail|could ?n[o']t|can ?n[o']t|unable|invalid|required|denied|not allowed|try again)\b/i;
  let paint = null;
  const isRed = (color) => {
    if (!paint) {
      const canvas = document.createElement("canvas");
      canvas.width = 1;
      canvas.height = 1;
      paint = canvas.getContext("2d", { willReadFrequently: true });
    }
    paint.clearRect(0, 0, 1, 1);
    paint.fillStyle = "#000";
    paint.fillStyle = color;
    paint.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = paint.getImageData(0, 0, 1, 1).data;
    return a > 100 && r > 140 && r > g * 1.6 && r > b * 1.6;
  };
  const shown = (element) => {
    if (!element || !element.isConnected) return false;
    const rect = element.getBoundingClientRect();
    if (rect.width <= 1 || rect.height <= 1) return false;
    for (let node = element; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
    }
    return true;
  };
  window.__checkUiErrors = () => {
    const found = new Map();
    const add = (element, text) => {
      const clean = (text || "").replace(/\s+/g, " ").trim();
      if (clean.length < 3 || clean.length > 300 || !shown(element)) return;
      if (element.closest("script, style, noscript, option")) return;
      if (!found.has(clean)) found.set(clean, element);
    };
    for (const alert of document.querySelectorAll('[role="alert"]')) add(alert, alert.innerText);
    for (const field of document.querySelectorAll('[aria-invalid="true"]')) {
      for (const id of (field.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean)) {
        const target = document.getElementById(id);
        if (target) add(target, target.innerText);
      }
    }
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode.textContent.replace(/\s+/g, " ").trim();
      const parent = walker.currentNode.parentElement;
      if (!parent || text.length < 3 || text.length > 300) continue;
      if (parent.closest("label, button, a, [role=button], [role=option], input, select, textarea")) continue;
      if (ERROR_WORDS.test(text) || isRed(getComputedStyle(parent).color)) add(parent, text);
    }
    return [...found.entries()].map(([text, element]) => ({ text, element }));
  };
  window.__checkUi = state;
  const regionId = (region) => {
    if (!state.ids.has(region)) state.ids.set(region, state.next++);
    return state.ids.get(region);
  };
  const record = (region) => {
    const text = (region.textContent || "").replace(/\s+/g, " ").trim();
    const id = regionId(region);
    if (!text || state.last.get(id) === text) return;
    state.last.set(id, text);
    const tag = region.tagName.toLowerCase();
    const role = region.getAttribute("role");
    const name = `${tag}${region.id ? `#${region.id}` : ""}${role ? `[role=${role}]` : ""}${region.getAttribute("aria-live") ? `[aria-live=${region.getAttribute("aria-live")}]` : ""}`;
    state.log.push({ region: id, name, text: text.slice(0, 160) });
  };
  const observe = () => {
    new MutationObserver((mutations) => {
      const touched = new Set();
      for (const mutation of mutations) {
        const node = mutation.target.nodeType === 1 ? mutation.target : mutation.target.parentElement;
        const region = node?.closest?.(LIVE_SELECTOR);
        if (region) touched.add(region);
        for (const added of mutation.addedNodes) {
          if (added.nodeType !== 1) continue;
          if (added.matches(LIVE_SELECTOR)) touched.add(added);
          for (const inner of added.querySelectorAll(LIVE_SELECTOR)) touched.add(inner);
        }
      }
      for (const region of touched) record(region);
    }).observe(document.documentElement, { subtree: true, childList: true, characterData: true });
  };
  if (document.documentElement) observe();
  else document.addEventListener("DOMContentLoaded", observe);
}

function pageState() {
  const LIVE_SELECTOR = '[aria-live]:not([aria-live="off"]), [role="status"], [role="alert"], [role="log"]';
  const visible = (element) => {
    if (!element || !element.isConnected) return false;
    const rect = element.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return false;
    for (let node = element; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
    }
    const clip = getComputedStyle(element).clip;
    return !(rect.width <= 1 && rect.height <= 1) && clip !== "rect(0px, 0px, 0px, 0px)";
  };
  const describe = (element) => {
    if (!element) return "none";
    const label =
      element.getAttribute?.("aria-label") ||
      (element.innerText || element.textContent || "").trim() ||
      element.getAttribute?.("placeholder") ||
      "";
    const id = element.id ? `#${element.id}` : "";
    const role = element.getAttribute?.("role") ? `[role=${element.getAttribute("role")}]` : "";
    return `${element.tagName.toLowerCase()}${id}${role} "${label.replace(/\s+/g, " ").slice(0, 40)}"`;
  };
  const dialogs = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"], dialog[open]')].filter(visible);
  const errors = [];
  const active = document.activeElement;
  const describedBy = (active?.getAttribute?.("aria-describedby") || "").split(/\s+/).filter(Boolean);
  for (const { text, element } of window.__checkUiErrors?.() ?? []) {
    const rect = element.getBoundingClientRect();
    errors.push({
      key: text,
      text: text.slice(0, 120),
      inLive: Boolean(element.closest(LIVE_SELECTOR)),
      inDialog: dialogs.some((dialog) => dialog.contains(element)),
      holdsFocus:
        Boolean(active && active !== document.body && (element.contains(active) || active.contains(element))) ||
        describedBy.some((id) => document.getElementById(id)?.contains(element)),
      inViewport: rect.bottom > 0 && rect.top < innerHeight,
    });
  }
  return {
    url: location.pathname + location.search,
    dialogs: dialogs.map(describe),
    modal: dialogs.some((d) => d.getAttribute("aria-modal") === "true" || d.matches("dialog:modal")),
    focus: active && active !== document.body && active !== document.documentElement ? describe(active) : null,
    errors,
    logLength: window.__checkUi?.log.length ?? 0,
  };
}

function overflowCheck() {
  const problems = [];
  const visible = (element) => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return rect.width > 2 && rect.height > 2 && style.visibility !== "hidden" && style.display !== "none";
  };
  const describe = (element) => {
    const label = element.getAttribute("aria-label") || (element.innerText || "").trim() || "";
    return `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ""} "${label.replace(/\s+/g, " ").slice(0, 30)}"`;
  };
  const scrolls = (element) => {
    for (let node = element.parentElement; node; node = node.parentElement) {
      const overflowX = getComputedStyle(node).overflowX;
      if (overflowX === "auto" || overflowX === "scroll" || overflowX === "hidden" || overflowX === "clip") return true;
    }
    return false;
  };
  const root = document.documentElement;
  if (root.scrollWidth > innerWidth + 1) problems.push(`the page scrolls sideways (${root.scrollWidth} px content on a ${innerWidth} px screen)`);
  const over = [];
  for (const element of document.body.querySelectorAll("*")) {
    if (!visible(element) || scrolls(element)) continue;
    if (element.getBoundingClientRect().right > innerWidth + 1) over.push(element);
  }
  const outermost = over.filter((element) => !over.includes(element.parentElement));
  for (const element of outermost.slice(0, 5)) {
    problems.push(`${describe(element)} reaches ${Math.round(element.getBoundingClientRect().right)} px on a ${innerWidth} px screen`);
  }
  return problems;
}

function coverCheck(mode) {
  const CONTROL = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="link"], [role="checkbox"], [role="tab"], [role="combobox"], [tabindex]:not([tabindex="-1"])';
  const problems = [];
  const describe = (element) => {
    const label = element.getAttribute?.("aria-label") || (element.innerText || element.textContent || "").trim() || element.getAttribute?.("placeholder") || "";
    const role = element.getAttribute?.("role") ? `[role=${element.getAttribute("role")}]` : "";
    return `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ""}${role} "${label.replace(/\s+/g, " ").slice(0, 36)}"`;
  };
  const layerOf = (element) => {
    for (let node = element; node && node !== document.documentElement; node = node.parentElement) {
      const position = getComputedStyle(node).position;
      if (position === "fixed" || position === "sticky") return node;
      if (node.matches('[role="dialog"], [role="alertdialog"], dialog[open]')) return node;
    }
    return null;
  };
  const visible = (element) => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return rect.width > 2 && rect.height > 2 && style.visibility !== "hidden" && style.display !== "none" && Number(style.opacity) !== 0;
  };
  const modal = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"], dialog[open]')].find(visible);
  const targets = [];
  for (const control of document.querySelectorAll(CONTROL)) {
    if (!visible(control) || control.closest("[inert], [aria-hidden='true']")) continue;
    if (modal && !modal.contains(control)) continue;
    targets.push({ element: control, kind: "control" });
  }
  for (const { element } of window.__checkUiErrors?.() ?? []) {
    if (modal && !modal.contains(element)) continue;
    targets.push({ element, kind: "error text" });
  }
  for (const { element, kind } of targets) {
    const rect = element.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
    const hit = document.elementFromPoint(x, y);
    if (!hit || element.contains(hit) || hit.contains(element)) continue;
    const layer = layerOf(hit);
    if (!layer || layer.contains(element)) continue;
    const box = layer.getBoundingClientRect();
    const pinnedTop = box.top < innerHeight / 2;
    if (mode === "bottom" && pinnedTop) continue;
    if (mode === "top" && !pinnedTop) continue;
    problems.push(`${kind} ${describe(element)} is covered by ${getComputedStyle(layer).position === "sticky" ? "sticky" : "fixed"} layer ${describe(layer)} at scroll ${mode}`);
  }
  return [...new Set(problems)].slice(0, 8);
}

function focusedInfo() {
  const DEV_TOOLING = ["NEXTJS-PORTAL", "VITE-ERROR-OVERLAY", "ASTRO-DEV-TOOLBAR", "VERCEL-LIVE-FEEDBACK"];
  const element = document.activeElement;
  if (!element || element === document.body || element === document.documentElement) return null;
  if (DEV_TOOLING.includes(element.tagName)) return { name: element.tagName.toLowerCase(), devTooling: true, box: null, hidden: null };
  const rect = element.getBoundingClientRect();
  const label = element.getAttribute("aria-label") || (element.innerText || "").trim() || element.getAttribute("placeholder") || "";
  const name = `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ""} "${label.replace(/\s+/g, " ").slice(0, 36)}"`;
  let hidden = null;
  if (rect.bottom <= 0 || rect.top >= innerHeight || rect.right <= 0 || rect.left >= innerWidth) {
    hidden = "outside the viewport";
  } else {
    const x = Math.min(Math.max(rect.left + rect.width / 2, 0), innerWidth - 1);
    const y = Math.min(Math.max(rect.top + rect.height / 2, 0), innerHeight - 1);
    const hit = document.elementFromPoint(x, y);
    if (hit && !element.contains(hit) && !hit.contains(element)) {
      for (let node = hit; node && node !== document.documentElement; node = node.parentElement) {
        const position = getComputedStyle(node).position;
        if ((position === "fixed" || position === "sticky") && !node.contains(element)) {
          const layerLabel = node.getAttribute("aria-label") || (node.innerText || "").trim();
          hidden = `under ${position} layer ${node.tagName.toLowerCase()} "${layerLabel.replace(/\s+/g, " ").slice(0, 30)}"`;
          break;
        }
      }
    }
  }
  return {
    name,
    box: { x: rect.left, y: rect.top, width: rect.width, height: rect.height },
    hidden,
  };
}

function targetLocator(page, step) {
  const pattern = (value) => (typeof value === "string" && value.length > 2 && value.startsWith("/") && value.endsWith("/") ? new RegExp(value.slice(1, -1), "i") : value);
  if (step.role) return page.getByRole(step.role, step.name === undefined ? {} : { name: pattern(step.name), exact: typeof step.name === "string" && !step.name.startsWith("/") }).first();
  if (step.label) return page.getByLabel(pattern(step.label)).first();
  if (step.text) return page.getByText(pattern(step.text)).first();
  if (step.css) return page.locator(step.css).first();
  throw new Error(`step has no target: ${JSON.stringify(step)}`);
}

async function settle(page) {
  await page.waitForLoadState("networkidle", { timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(400);
}

async function runStep(page, base, step) {
  switch (step.do) {
    case "goto":
      await page.goto(base + step.path, { waitUntil: "domcontentloaded" });
      break;
    case "click":
      await targetLocator(page, step).click({ timeout: 10000 });
      break;
    case "fill":
      await targetLocator(page, step).fill(String(step.value ?? ""), { timeout: 10000 });
      break;
    case "check":
      await targetLocator(page, step).check({ timeout: 10000 });
      break;
    case "press":
      await page.keyboard.press(step.key);
      break;
    case "wait":
      await page.waitForTimeout(step.ms ?? 500);
      break;
    case "waitFor":
      await targetLocator(page, step).waitFor({ state: "visible", timeout: step.timeout ?? 30000 });
      break;
    case "scroll":
      await page.evaluate((to) => window.scrollTo(0, to === "bottom" ? document.documentElement.scrollHeight : 0), step.to ?? "bottom");
      break;
    default:
      throw new Error(`unknown step ${JSON.stringify(step)}`);
  }
  await settle(page);
}

class Report {
  constructor(out) {
    this.out = out;
    this.flags = [];
    this.notes = [];
    this.shots = 0;
  }
  async flag(page, property, where, detail) {
    const key = `${property}|${where.width}|${where.path}|${detail}`;
    if (this.flags.some((flag) => flag.key === key)) return;
    let shot = null;
    if (this.out && page && this.shots < 40) {
      this.shots += 1;
      shot = `flag-${String(this.shots).padStart(2, "0")}-${property}-${where.width}.png`;
      await page.screenshot({ path: join(this.out, shot) }).catch(() => (shot = null));
    }
    this.flags.push({ key, property, width: where.width, path: where.path, step: where.step ?? null, detail, shot });
  }
}

async function checkStatic(page, report, where) {
  const scrollY = await page.evaluate(() => window.scrollY);
  for (const problem of await page.evaluate(overflowCheck)) await report.flag(page, "P1 overflow", where, problem);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(150);
  for (const problem of await page.evaluate(coverCheck, "top")) await report.flag(page, "P2 covered", where, problem);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(250);
  for (const problem of await page.evaluate(coverCheck, "bottom")) await report.flag(page, "P2 covered", { ...where, step: where.step ? `${where.step}, scrolled to bottom` : "scrolled to bottom" }, problem);
  await page.evaluate((y) => window.scrollTo(0, y), scrollY);
  await page.waitForTimeout(150);
}

async function focusWalk(page, report, where, tabs) {
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    document.activeElement?.blur?.();
  });
  await page.mouse.click(1, 1).catch(() => {});
  await page.evaluate(() => document.activeElement?.blur?.());
  let first = null;
  for (let press = 0; press < tabs; press += 1) {
    await page.keyboard.press("Tab");
    await page.waitForTimeout(180);
    const info = await page.evaluate(focusedInfo);
    if (!info) break;
    if (info.devTooling) continue;
    if (first === null) first = info.name;
    else if (info.name === first) break;
    if (info.hidden) {
      await report.flag(page, "P3 focus-visible", where, `focused ${info.name} is ${info.hidden}`);
      continue;
    }
    const pad = 6;
    const viewport = page.viewportSize();
    const clip = {
      x: Math.max(0, info.box.x - pad),
      y: Math.max(0, info.box.y - pad),
      width: Math.min(viewport.width, info.box.x + info.box.width + pad) - Math.max(0, info.box.x - pad),
      height: Math.min(viewport.height, info.box.y + info.box.height + pad) - Math.max(0, info.box.y - pad),
    };
    if (clip.width < 2 || clip.height < 2) continue;
    const focused = await page.screenshot({ clip, animations: "disabled", caret: "hide" });
    await page.evaluate(() => {
      window.__checkUiFocus = document.activeElement;
      document.activeElement.blur();
    });
    await page.waitForTimeout(180);
    const blurred = await page.screenshot({ clip, animations: "disabled", caret: "hide" });
    await page.evaluate(() => window.__checkUiFocus?.focus({ focusVisible: true }));
    if (focused.equals(blurred)) await report.flag(page, "P3 focus-visible", where, `focused ${info.name} shows no visible focus change`);
  }
}

async function actionCheck(page, report, where, action, isNavigation) {
  const before = await page.evaluate(pageState);
  await page.evaluate(() => {
    window.__checkUiPrev = document.activeElement;
  });
  await action();
  const after = await page.evaluate(pageState);
  const log = await page.evaluate((from) => window.__checkUi?.log.slice(from) ?? [], before.logLength);
  if (process.env.CHECK_UI_DEBUG) console.error(JSON.stringify({ step: where.step, before, after }, null, 1));
  const known = new Set(before.errors.map((error) => error.key));
  const fresh = after.errors.filter((error) => !known.has(error.key));
  if (after.dialogs.length > before.dialogs.length) {
    for (const error of fresh.filter((e) => !e.inDialog)) {
      await report.flag(page, "P4 error-behind", where, `opening ${after.dialogs.join(", ")} shows error "${error.text}" outside the dialog`);
    }
  }
  for (const error of fresh.filter((e) => e.inDialog || after.dialogs.length === 0)) {
    if (!error.inLive && !error.holdsFocus) {
      await report.flag(page, "P5 announce", where, `new error "${error.text}" is not in a live region and does not hold focus`);
    }
  }
  const byText = new Map();
  for (const entry of log) {
    if (!byText.has(entry.text)) byText.set(entry.text, new Map());
    byText.get(entry.text).set(entry.region, entry.name);
  }
  for (const [text, regions] of byText) {
    if (regions.size > 1) {
      await report.flag(page, "P5 announce", where, `"${text.slice(0, 80)}" is announced by ${regions.size} live regions: ${[...regions.values()].join(", ")}`);
    }
  }
  if (!isNavigation && before.focus && !after.focus && before.url === after.url) {
    const gone = await page.evaluate(() => {
      const prev = window.__checkUiPrev;
      if (!prev || prev === document.body) return null;
      if (!prev.isConnected) return "was removed";
      const rect = prev.getBoundingClientRect();
      return rect.width < 1 || rect.height < 1 || getComputedStyle(prev).visibility === "hidden" ? "was hidden" : null;
    });
    if (gone) await report.flag(page, "P6 focus-lost", where, `focus fell to <body>: ${before.focus} ${gone}`);
  }
  const focus = await page.evaluate(focusedInfo);
  if (focus?.hidden && !focus.devTooling) await report.flag(page, "P3 focus-visible", where, `focused ${focus.name} is ${focus.hidden}`);
  for (const problem of await page.evaluate(overflowCheck)) await report.flag(page, "P1 overflow", where, problem);
  return after;
}

const TRIGGERS = '[aria-haspopup="dialog"], [aria-haspopup="true"], [aria-haspopup="listbox"], [role="combobox"], button[aria-expanded="false"]';

async function explore(page, report, where, base, path) {
  const triggers = await page.evaluate((selector) => {
    const items = [];
    document.querySelectorAll(selector).forEach((node, index) => {
      const rect = node.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;
      items.push({ index, dialog: node.getAttribute("aria-haspopup") === "dialog" ? 1 : 0, name: (node.getAttribute("aria-label") || node.innerText || node.id || node.tagName).replace(/\s+/g, " ").trim().slice(0, 40) });
    });
    items.sort((a, b) => b.dialog - a.dialog);
    return items.slice(0, 12);
  }, TRIGGERS);
  for (const trigger of triggers) {
    const locator = page.locator(TRIGGERS).nth(trigger.index);
    if ((await locator.count()) === 0) {
      report.notes.push(`${where.width} px ${path}: trigger "${trigger.name}" was not found again`);
      continue;
    }
    const step = `open "${trigger.name}"`;
    const state = await actionCheck(page, report, { ...where, step }, async () => {
      await locator.click({ timeout: 5000 }).catch(() => {});
      await settle(page);
    });
    if (state.dialogs.length > 0) {
      for (const problem of await page.evaluate(coverCheck, "top")) await report.flag(page, "P2 covered", { ...where, step }, problem);
    } else {
      await checkStatic(page, report, { ...where, step });
    }
    await actionCheck(page, report, { ...where, step: `close "${trigger.name}" with Escape` }, async () => {
      await page.keyboard.press("Escape");
      await settle(page);
    });
    if (state.url !== path || (await page.evaluate(() => location.pathname + location.search)) !== path) {
      await page.goto(base + path, { waitUntil: "domcontentloaded" });
      await settle(page);
    }
  }
  const box = page.locator('main input[type="checkbox"]:not(:checked), main [role="checkbox"][aria-checked="false"]').last();
  if ((await box.count()) > 0 && (await box.isVisible().catch(() => false))) {
    const step = "select the last row";
    await actionCheck(page, report, { ...where, step }, async () => {
      await box.check({ timeout: 5000 }).catch(() => box.click({ timeout: 5000 }).catch(() => {}));
      await settle(page);
    });
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(300);
    for (const problem of await page.evaluate(coverCheck, "bottom")) await report.flag(page, "P2 covered", { ...where, step: `${step}, scrolled to bottom` }, problem);
    await page.goto(base + path, { waitUntil: "domcontentloaded" });
    await settle(page);
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const { chromium } = loadPlaywright();
  if (options.out) mkdirSync(options.out, { recursive: true });
  const report = new Report(options.out);
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
  } catch (error) {
    die(`cannot launch Chromium: ${error.message.split("\n")[0]}. Run: npx playwright install chromium`);
  }
  let session = options.storageState;
  try {
    for (const width of options.widths) {
      const mobile = width < 500;
      const context = await browser.newContext({
        storageState: session,
        viewport: { width, height: mobile ? (width <= 320 ? 568 : 844) : 800 },
        isMobile: mobile,
        hasTouch: mobile,
        deviceScaleFactor: 1,
        reducedMotion: "reduce",
      });
      await context.addInitScript(initScript);
      const page = await context.newPage();
      const pageErrors = [];
      page.on("pageerror", (error) => pageErrors.push(String(error).slice(0, 200)));
      if (options.setup && session === options.storageState) {
        await page.goto(options.url, { waitUntil: "domcontentloaded" });
        for (const step of options.setup) {
          try {
            await runStep(page, options.url, step);
          } catch (error) {
            die(`setup step ${JSON.stringify(step)} failed: ${error.message.split("\n")[0]}. Fix the --setup steps; a sign-in page may show why.`);
          }
        }
        session = await context.storageState();
      }
      for (const path of options.paths) {
        const where = { width, path };
        await page.goto(options.url + path, { waitUntil: "domcontentloaded" });
        await settle(page);
        const landed = new URL(page.url()).pathname.replace(/\/$/, "") || "/";
        if (landed !== (path.split("?")[0].replace(/\/$/, "") || "/")) {
          report.notes.push(`${width} px ${path}: the page went to ${landed}; check the --setup sign-in steps`);
        }
        await checkStatic(page, report, where);
        await focusWalk(page, report, where, options.tabs);
        if (options.explore) {
          await page.goto(options.url + path, { waitUntil: "domcontentloaded" });
          await settle(page);
          await explore(page, report, where, options.url, path);
        }
      }
      for (const flow of options.flows) {
        const where = { width, path: flow.path };
        await page.goto(options.url + flow.path, { waitUntil: "domcontentloaded" });
        await settle(page);
        for (const [index, step] of (flow.steps || []).entries()) {
          const label = `flow step ${index + 1} ${step.do}`;
          try {
            await actionCheck(page, report, { ...where, step: label }, () => runStep(page, options.url, step), step.do === "goto");
          } catch (error) {
            report.notes.push(`${width} px ${flow.path} ${label}: ${error.message.split("\n")[0]}`);
            break;
          }
        }
        await checkStatic(page, report, { ...where, step: "end of flow" });
      }
      for (const error of new Set(pageErrors)) report.notes.push(`${width} px page error: ${error}`);
      await context.close();
    }
  } finally {
    await browser.close();
  }
  const result = {
    widths: options.widths,
    paths: options.paths,
    flows: options.flows.map((flow) => flow.path),
    flags: report.flags.map(({ key, ...flag }) => flag),
    notes: report.notes,
  };
  if (options.out) writeFileSync(join(options.out, "report.json"), JSON.stringify(result, null, 2) + "\n");
  if (options.json) console.log(JSON.stringify(result, null, 2));
  else {
    console.log(`check-ui: ${result.flags.length} flag(s) over widths ${options.widths.join(", ")}`);
    for (const flag of result.flags) {
      console.log(`- ${flag.property} | ${flag.width} px ${flag.path}${flag.step ? ` | ${flag.step}` : ""} | ${flag.detail}${flag.shot ? ` | ${flag.shot}` : ""}`);
    }
    for (const note of result.notes) console.log(`note: ${note}`);
    console.log("Each flag is a candidate. Confirm it on the page or in the source, then report or fix it, or drop it with a reason.");
  }
  process.exit(result.flags.length ? 1 : 0);
}

await main();
