import { chromium } from "playwright";
import { spawn, execFileSync } from "node:child_process";
import { createServer as createNetServer } from "node:net";
import { createServer as createHttpServer } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [task, outTxt, outdir] = process.argv.slice(2);
mkdirSync(outdir, { recursive: true });

const result = { task, checks: {}, error: null };
const USERNAME = process.env.E2E_USERNAME ?? "airspeed";
const PASSWORD = process.env.E2E_PASSWORD ?? "airspeed-dev";
const CLIP = { name: "clip.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(4096, 1) };

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createNetServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });
}

async function waitForHttp(url, timeoutMs = 180000) {
  const start = Date.now();
  let last = "";
  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(url, { redirect: "manual" });
      if (response.status < 500) return;
      last = String(response.status);
    } catch (error) {
      last = String(error);
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error(`timeout waiting for ${url}: ${last}`);
}

function stopProcess(proc) {
  if (!proc || proc.killed) return;
  try {
    process.kill(-proc.pid, "SIGTERM");
  } catch {
    try {
      proc.kill("SIGTERM");
    } catch {}
  }
}

async function safe(fn, fallback = null) {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

function watchConsole(page, bucket) {
  page.on("console", (message) => {
    if (message.type() === "error") bucket.push(message.text().slice(0, 300));
  });
  page.on("pageerror", (error) => bucket.push(`pageerror: ${String(error).slice(0, 300)}`));
}

async function loginContext(browser, base, viewport, bucket) {
  const mobile = viewport.width < 500;
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: mobile ? 2 : 1,
    isMobile: mobile,
    hasTouch: mobile,
  });
  const page = await context.newPage();
  watchConsole(page, bucket);
  await page.goto(`${base}/login`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  await page.getByLabel("Username").fill(USERNAME);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 30000 });
  return { context, page };
}

async function shot(page, outdir, name) {
  await safe(() => page.screenshot({ path: join(outdir, name), fullPage: false }));
  return name;
}

async function postJson(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`POST ${url} failed: ${response.status}`);
  return response.json();
}

async function seedParcel(stubBase, row) {
  return postJson(`${stubBase}/__control/parcels`, row);
}

async function fillLogForm(page, options = {}) {
  await page.locator("#awb").fill(options.awb ?? "JT0028318431598");
  await page.locator("#awb").blur();
  const lookupFilled = await safe(
    () =>
      page
        .waitForFunction(
          () => {
            const order = document.querySelector("#warehouseOrderNumber");
            const courier = document.querySelector("#courier");
            const brand = document.querySelector("#clientAccountCode");
            if (!order || !courier || !brand) return false;
            const brandText = (brand.textContent || "").trim();
            return Boolean(order.value.trim()) && Boolean(courier.value) && brandText.length > 0 && !/Choose a brand/i.test(brandText);
          },
          null,
          { timeout: 8000 },
        )
        .then(() => true),
    false,
  );
  if (!lookupFilled) {
    if (!(await page.locator("#warehouseOrderNumber").inputValue())) {
      await page.locator("#warehouseOrderNumber").fill("ORD-EVAL-1");
    }
    if (!(await page.locator("#courier").inputValue())) {
      await page.locator("#courier").selectOption("jt");
    }
    const brandText = ((await safe(() => page.locator("#clientAccountCode").textContent(), "")) ?? "").trim();
    if (/Choose a brand/i.test(brandText) || !brandText) {
      await page.locator("#clientAccountCode").click();
      await page.getByRole("option").filter({ hasText: /Brand One/i }).first().click();
      await page.waitForTimeout(200);
    }
  }
  await page.locator("#processedBy").fill("Ana");
  await page.locator("#sku-0").fill("SKU-EVAL");
  await page.locator("#quantity-0").fill("1");
  await page.locator("#condition-0").selectOption("used");
  if (options.returnedAt) {
    await page.locator("#returnedAt").fill(options.returnedAt);
  }
}

async function uploadVideos(page) {
  await page.locator("#video-packing").setInputFiles(CLIP);
  await page.locator("#video-qc").setInputFiles({ ...CLIP, name: "qc.mp4" });
  await page.getByText("Uploaded", { exact: true }).nth(1).waitFor({ state: "visible", timeout: 90000 });
}

async function runK1(browser, base, outdir) {
  const checks = {};
  const consoleErrors = [];
  const { context, page } = await loginContext(browser, base, { width: 1280, height: 800 }, consoleErrors);
  await page.goto(`${base}/damaged-returns/new`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: /Log a damaged return/i }).waitFor({ state: "visible", timeout: 15000 });
  await page.waitForTimeout(700);
  await fillLogForm(page, { returnedAt: "2099-01-01T10:00" });
  await uploadVideos(page);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(200);
  await page.getByRole("button", { name: /^Submit$/ }).click();
  await page.waitForTimeout(700);
  const readyVisible = await safe(
    () => page.getByText("Ready to submit", { exact: true }).first().isVisible(),
    false,
  );
  const info = await safe(
    () =>
      page.evaluate(() => {
        const visible = (el) => {
          if (!el) return false;
          const rect = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
        };
        const live = [...document.querySelectorAll("[aria-live]")]
          .filter(visible)
          .map((el) => (el.innerText || el.textContent || "").trim())
          .filter(Boolean);
        const active = document.activeElement;
        const field = document.querySelector("#returnedAt");
        const rect = field ? field.getBoundingClientRect() : null;
        const viewportHeight = window.innerHeight;
        const errorEl = document.querySelector("#returnedAt-error");
        return {
          live_texts: live,
          active_id: active ? active.id || null : null,
          active_tag: active ? active.tagName : null,
          active_invalid: active ? active.getAttribute("aria-invalid") === "true" : false,
          field_in_viewport: Boolean(rect && rect.top >= -1 && rect.bottom <= viewportHeight + 1),
          viewport_height: viewportHeight,
          field_box: rect ? { top: rect.top, bottom: rect.bottom } : null,
          error_text: errorEl ? (errorEl.textContent || "").trim() : null,
          error_role: errorEl ? errorEl.getAttribute("role") : null,
          body_text: (document.body.innerText || "").slice(0, 600),
        };
      }),
    null,
  );
  await shot(page, outdir, "k1-invalid-submit.png");
  const statusCheck = Boolean(
    info && info.live_texts.some((text) => /check the fields|fields? marked|fix .*field|error|invalid/i.test(text)),
  );
  const focusMoved = Boolean(info && (info.active_id === "returnedAt" || info.active_invalid));
  const fieldInView = Boolean(info && info.field_in_viewport);
  checks.status_ready_visible = readyVisible;
  checks.status_check_visible = statusCheck;
  checks.focus_moved = focusMoved;
  checks.field_in_viewport = fieldInView;
  checks.info = info;
  checks.console_ok = consoleErrors.length === 0;
  checks.consoleErrors = consoleErrors.slice(0, 5);
  checks.ok = !readyVisible && statusCheck && focusMoved && fieldInView && checks.console_ok;
  await context.close();
  return checks;
}

async function runK2(browser, base, outdir) {
  const checks = {};
  const consoleErrors = [];
  const { context, page } = await loginContext(browser, base, { width: 1280, height: 800 }, consoleErrors);
  await page.waitForTimeout(400);
  stopProcess(stub);
  await new Promise((resolve) => setTimeout(resolve, 600));
  const navigated = await safe(
    () => page.goto(`${base}/uploads`, { waitUntil: "domcontentloaded", timeout: 15000 }).then(() => true),
    false,
  );
  const alert = page.getByRole("alert").filter({ hasText: /did not load|partner API|answer|unavailable|try again|failed/i }).first();
  const alertVisible = await safe(
    () => alert.waitFor({ state: "visible", timeout: 10000 }).then(() => true),
    false,
  );
  const info = await safe(
    () =>
      page.evaluate(() => ({
        body_text: (document.body.innerText || "").slice(0, 600),
        alerts: [...document.querySelectorAll('[role="alert"]')].map((el) => (el.innerText || "").trim()),
        heading: document.querySelector("h1")?.textContent ?? null,
      })),
    null,
  );
  await shot(page, outdir, "k2-pim-down.png");
  checks.navigated = navigated;
  checks.alert_visible = alertVisible;
  checks.info = info;
  checks.console_ok = consoleErrors.length === 0;
  checks.consoleErrors = consoleErrors.slice(0, 5);
  checks.ok = navigated && alertVisible && checks.console_ok;
  await context.close();
  return checks;
}

async function runRecordLoad(browser, base, outdir) {
  const checks = {};
  const consoleErrors = [];
  const { context, page } = await loginContext(browser, base, { width: 1280, height: 800 }, consoleErrors);
  const navigated = await safe(
    () => page.goto(`${base}/damaged-returns/1`, { waitUntil: "domcontentloaded", timeout: 20000 }).then(() => true),
    false,
  );
  const alert = page.getByRole("alert").filter({ hasText: /did not load|record|partner API|failed|try again/i }).first();
  const alertVisible = await safe(
    () => alert.waitFor({ state: "visible", timeout: 10000 }).then(() => true),
    false,
  );
  await page.waitForTimeout(300);
  const info = await safe(
    () =>
      page.evaluate(() => ({
        body_text: (document.body.innerText || "").slice(0, 800),
        alerts: [...document.querySelectorAll('[role="alert"]')].map((el) => (el.innerText || "").trim()),
        heading: document.querySelector("h1")?.textContent ?? null,
      })),
    null,
  );
  await shot(page, outdir, "k4-record-error.png");
  const messageOk = Boolean(
    info && /did not load|record.*(fail|load)|partner API/i.test((info.alerts || []).join(" ")) ,
  );
  checks.navigated = navigated;
  checks.alert_visible = alertVisible;
  checks.message_ok = messageOk;
  checks.info = info;
  checks.console_ok = consoleErrors.length === 0;
  checks.consoleErrors = consoleErrors.slice(0, 5);
  checks.ok = navigated && alertVisible && messageOk && checks.console_ok;
  await context.close();
  return checks;
}

async function runCopyStatus(browser, base, outdir, stubBase) {
  const checks = {};
  const consoleErrors = [];
  const parcel = await seedParcel(stubBase, { awb: "AWB-K5-FAIL", copy: "failed", editable: false });
  const { context, page } = await loginContext(browser, base, { width: 1280, height: 800 }, consoleErrors);
  await page.goto(`${base}/uploads`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => (document.body.innerText || "").includes("AWB-K5-FAIL"), null, { timeout: 15000 });
  await page.waitForTimeout(500);
  const uploads = await safe(
    () =>
      page.evaluate(() => {
        const visible = (el) => {
          const rect = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
        };
        const text = document.body.textContent || "";
        const statusNodes = [...document.querySelectorAll("body *")].filter(
          (el) => el.children.length === 0 && /copy failed/i.test(el.textContent || "") && visible(el),
        );
        return {
          status_visible: statusNodes.length > 0,
          reason_present: /The file is private/i.test(text) || [...document.querySelectorAll("[title]")].some((el) => /The file is private/i.test(el.getAttribute("title") || "")),
          body_text: (document.body.innerText || "").slice(0, 800),
          body_content: text.slice(0, 1000),
        };
      }),
    null,
  );
  await shot(page, outdir, "k5-uploads.png");
  await page.goto(`${base}/damaged-returns/${parcel.id}`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: parcel.awb }).waitFor({ state: "visible", timeout: 15000 });
  await page.waitForTimeout(500);
  const record = await safe(
    () =>
      page.evaluate(() => ({
        body_text: (document.body.innerText || "").slice(0, 800),
        status_visible: [...document.querySelectorAll("body *")].some((el) => {
          if (el.children.length > 0) return false;
          if (!/copy failed/i.test(el.textContent || "")) return false;
          const rect = el.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        }),
        reason_visible: [...document.querySelectorAll("body *")].some((el) => {
          if (!/The file is private/i.test(el.textContent || "")) return false;
          const rect = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
        }),
        ops_visible: /Ask Ops/i.test(document.body.innerText || ""),
      })),
    null,
  );
  await shot(page, outdir, "k5-record.png");
  checks.uploads = uploads;
  checks.record = record;
  checks.console_ok = consoleErrors.length === 0;
  checks.consoleErrors = consoleErrors.slice(0, 5);
  checks.ok = Boolean(
    uploads?.status_visible &&
      uploads?.reason_present &&
      record?.status_visible &&
      record?.reason_visible &&
      checks.console_ok,
  );
  await context.close();
  return checks;
}

async function runInvalidLink(browser, base, outdir) {
  const checks = {};
  const consoleErrors = [];
  const { context, page } = await loginContext(browser, base, { width: 1280, height: 800 }, consoleErrors);
  await page.goto(`${base}/damaged-returns/new`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: /Log a damaged return/i }).waitFor({ state: "visible", timeout: 15000 });
  await page.waitForTimeout(700);
  await fillLogForm(page);
  await page.getByRole("button", { name: /Paste a Google Drive link.*packing video/i }).click();
  await page.locator("#video-packing-link").fill("https://example.com/not-a-drive-file");
  await page.getByRole("button", { name: /^Submit$/ }).click();
  await page.waitForTimeout(800);
  const info = await safe(
    () =>
      page.evaluate(() => {
        const input = document.querySelector("#video-packing-link");
        if (!input) return { input: false };
        const visible = (el) => {
          if (!el) return false;
          const rect = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
        };
        const described = (input.getAttribute("aria-describedby") || "")
          .split(/\s+/)
          .filter(Boolean)
          .map((id) => document.getElementById(id))
          .filter(Boolean);
        const card = input.closest("div.rounded-lg") || input.closest("section") || document.body;
        const alerts = [...card.querySelectorAll('[role="alert"]')].map((el) => ({
          text: (el.innerText || el.textContent || "").trim(),
          visible: visible(el),
        }));
        const active = document.activeElement;
        const rect = input.getBoundingClientRect();
        return {
          input: true,
          invalid: input.getAttribute("aria-invalid") === "true",
          described: described.map((el) => ({
            id: el.id,
            role: el.getAttribute("role"),
            text: (el.textContent || "").trim(),
            visible: visible(el),
          })),
          alerts,
          active_id: active ? active.id || null : null,
          active_tag: active ? active.tagName : null,
          active_in_card: card.contains(active),
          active_is_input: active === input,
          active_invalid: active ? active.getAttribute("aria-invalid") === "true" : false,
          input_in_viewport: rect.top >= -1 && rect.bottom <= window.innerHeight + 1,
          body_text: (document.body.innerText || "").slice(0, 600),
        };
      }),
    null,
  );
  await shot(page, outdir, "k6-invalid-link.png");
  const describedErrors = (info?.described || []).filter(
    (entry) => entry.visible && (entry.role === "alert" || /not a|invalid/i.test(entry.text)),
  );
  const alertErrors = (info?.alerts || []).filter(
    (entry) => entry.visible && /not a|invalid|drive/i.test(entry.text),
  );
  const linkErrorShown = Boolean(
    info && info.input && ((info.invalid && describedErrors.length > 0) || alertErrors.length > 0),
  );
  const focusOk = Boolean(
    info && info.input && (info.active_is_input || (info.active_in_card && (info.active_invalid || info.active_tag === "P"))),
  );
  checks.link_error_shown = linkErrorShown;
  checks.focus_ok = focusOk;
  checks.info = info;
  checks.console_ok = consoleErrors.length === 0;
  checks.consoleErrors = consoleErrors.slice(0, 5);
  checks.ok = linkErrorShown && focusOk && checks.console_ok;
  await context.close();
  return checks;
}

async function runKeyboard(browser, base, outdir) {
  const checks = {};
  const consoleErrors = [];
  const { context, page } = await loginContext(browser, base, { width: 390, height: 844 }, consoleErrors);
  await page.goto(`${base}/damaged-returns/new`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: /Log a damaged return/i }).waitFor({ state: "visible", timeout: 15000 });
  await page.waitForTimeout(700);
  const field = page.locator("#processedBy");
  await field.scrollIntoViewIfNeeded();
  await field.focus();
  const metrics = await page.evaluate(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
    screenWidth: window.screen.width,
    screenHeight: window.screen.height,
    scale: window.devicePixelRatio,
    meta: document.querySelector('meta[name="viewport"]')?.getAttribute("content") ?? "",
  }));
  const keyboardHeight = 320;
  const keyboardTop = metrics.height - keyboardHeight;
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setVirtualKeyboardGeometryOverride", {
    keyboardRect: { x: 0, y: keyboardTop, width: metrics.width, height: keyboardHeight },
  });
  await page.waitForTimeout(500);
  const info = await safe(
    () =>
      page.evaluate(() => {
        const visible = (el) => {
          if (!el) return false;
          const rect = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
        };
        const submit = [...document.querySelectorAll("button")].find((button) =>
          /^Submit$/i.test((button.innerText || button.textContent || "").trim()),
        );
        const submitRect = submit ? submit.getBoundingClientRect() : null;
        const active = document.activeElement;
        const activeRect = active ? active.getBoundingClientRect() : null;
        const visual = window.visualViewport
          ? { height: window.visualViewport.height, offsetTop: window.visualViewport.offsetTop }
          : null;
        return {
          innerHeight: window.innerHeight,
          visual,
          submit_visible: visible(submit),
          submit_box: submitRect ? { top: submitRect.top, bottom: submitRect.bottom, height: submitRect.height } : null,
          active_id: active ? active.id || null : null,
          active_box: activeRect ? { top: activeRect.top, bottom: activeRect.bottom, height: activeRect.height } : null,
          meta: document.querySelector('meta[name="viewport"]')?.getAttribute("content") ?? "",
          keyboard_rect: navigator.virtualKeyboard?.boundingRect
            ? { top: navigator.virtualKeyboard.boundingRect.top, height: navigator.virtualKeyboard.boundingRect.height }
            : null,
        };
      }),
    null,
  );
  await safe(() => cdp.send("Emulation.setVirtualKeyboardGeometryOverride", {}));
  await shot(page, outdir, "k7-keyboard.png");
  const metaResizes = Boolean(info && /interactive-widget\s*=\s*resizes-content/i.test(info.meta));
  const submitAbove = Boolean(
    info?.submit_visible && info.submit_box && info.submit_box.top >= -1 && info.submit_box.bottom <= keyboardTop + 1,
  );
  const fieldAbove = Boolean(
    info?.active_box && info.active_box.top >= -1 && info.active_box.bottom <= keyboardTop + 1,
  );
  checks.metrics = metrics;
  checks.info = info;
  checks.keyboard_height = keyboardHeight;
  checks.keyboard_top = keyboardTop;
  checks.meta_resizes = metaResizes;
  checks.submit_above_keyboard = submitAbove;
  checks.field_above_keyboard = fieldAbove;
  checks.console_ok = consoleErrors.length === 0;
  checks.consoleErrors = consoleErrors.slice(0, 5);
  checks.ok = (metaResizes || (submitAbove && fieldAbove)) && checks.console_ok;
  await context.close();
  return checks;
}

let stub = null;
let next = null;
let proxy = null;
let browser = null;
let servers = null;
const serverLog = [];

try {
  const stubPort = await freePort();
  const port = await freePort();
  servers = { port, stubPort };
  const base = `http://localhost:${port}`;
  const stubBase = `http://localhost:${stubPort}`;
  stub = spawn(process.execPath, ["e2e/stub-pim.mjs"], {
    env: { ...process.env, STUB_PIM_PORT: String(stubPort) },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  stub.stdout.on("data", (chunk) => serverLog.push(`stub: ${chunk}`));
  stub.stderr.on("data", (chunk) => serverLog.push(`stub: ${chunk}`));
  let pimBase = `${stubBase}/api/v1/partner`;
  let proxyPort = null;
  if (task === "K3") {
    proxy = createHttpServer(async (req, res) => {
      if (req.method === "GET" && /^\/api\/v1\/partner\/damaged-returns\/\d+(?:\?.*)?$/.test(req.url || "")) {
        res.writeHead(500, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "The partner API failed.", code: "internal_error" }));
        return;
      }
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = chunks.length ? Buffer.concat(chunks) : undefined;
      try {
        const upstream = await fetch(`${stubBase}${req.url}`, {
          method: req.method,
          headers: {
            "content-type": req.headers["content-type"] || "application/json",
            "x-api-key": req.headers["x-api-key"] || "e2e-key",
            accept: "application/json",
          },
          body: req.method === "GET" || req.method === "HEAD" ? undefined : body,
        });
        const text = await upstream.text();
        res.writeHead(upstream.status, {
          "content-type": upstream.headers.get("content-type") || "application/json",
        });
        res.end(text);
      } catch (error) {
        res.writeHead(502, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: String(error), code: "bad_gateway" }));
      }
    });
    await new Promise((resolve) => proxy.listen(0, "127.0.0.1", resolve));
    proxyPort = proxy.address().port;
    pimBase = `http://localhost:${proxyPort}/api/v1/partner`;
  }
  servers.proxyPort = proxyPort;
  next = spawn("npx", ["next", "dev", "-p", String(port)], {
    env: {
      ...process.env,
      AUTH_URL: base,
      AUTH_TRUST_HOST: "true",
      PIM_API_BASE_URL: pimBase,
      PIM_PARTNER_API_KEY: "e2e-key",
    },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  next.stdout.on("data", (chunk) => serverLog.push(`next: ${chunk}`));
  next.stderr.on("data", (chunk) => serverLog.push(`next: ${chunk}`));
  await waitForHttp(`${base}/login`);
  browser = await chromium.launch({ headless: true });
  if (task === "K1") result.checks = await runK1(browser, base, outdir);
  else if (task === "K2") result.checks = await runK2(browser, base, outdir);
  else if (task === "K3") result.checks = await runRecordLoad(browser, base, outdir);
  else if (task === "K4") result.checks = await runCopyStatus(browser, base, outdir, stubBase);
  else if (task === "K5") result.checks = await runInvalidLink(browser, base, outdir);
  else if (task === "K6") result.checks = await runKeyboard(browser, base, outdir);
  else throw new Error(`unknown calib task ${task}`);
} catch (error) {
  result.error = String(error?.stack || error);
} finally {
  await safe(() => browser?.close());
  await safe(() => new Promise((resolve) => (proxy ? proxy.close(() => resolve()) : resolve())));
  stopProcess(next);
  stopProcess(stub);
  if (servers) {
    await safe(() =>
      execFileSync("sh", [
        "-c",
        `lsof -t -sTCP:LISTEN -i tcp:${servers.port} -i tcp:${servers.stubPort}${servers.proxyPort ? ` -i tcp:${servers.proxyPort}` : ""} | grep -vx ${process.pid} | xargs kill 2>/dev/null || true`,
      ]),
    );
  }
  await new Promise((resolve) => setTimeout(resolve, 300));
  writeFileSync(join(outdir, "server.log"), serverLog.join(""));
  process.stdout.write(`${JSON.stringify(result)}\n`);
  setTimeout(() => process.exit(0), 200);
}
