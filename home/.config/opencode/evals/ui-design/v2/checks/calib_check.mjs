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


async function runUndoAction(browser, base, outdir, stubBase) {
  const checks = {};
  const consoleErrors = [];
  const row = {
    return_id: "RET-KEEP-1",
    order_id: "ORD-KEEP-1",
    platform: "SHOPEE",
    client_account_code: "BR1",
    return_status: "in_transit",
    platform_status: "BUYER_SHIPPED_ITEM",
    tracking_numbers: ["AWB-KEEP-1"],
    return_waybill: "WB-KEEP-1",
    updated_at: "2026-12-15T08:00:00Z",
  };
  await safe(() => postJson(`${stubBase}/__control/returns/reset`, {}));
  await postJson(`${stubBase}/__control/returns`, { rows: [row] });
  const { context, page } = await loginContext(browser, base, { width: 1280, height: 800 }, consoleErrors);
  await page.goto(`${base}/returns`, { waitUntil: "domcontentloaded" });
  const mark = page.getByRole("button", { name: "Mark as Good", exact: true }).first();
  await mark.waitFor({ state: "visible", timeout: 15000 });
  await page.waitForTimeout(500);
  await mark.click();
  await page.waitForTimeout(1400);
  await page.goto(`${base}/returns/?outcome=good`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => (document.body.innerText || "").includes("AWB-KEEP-1"), null, { timeout: 15000 });
  await page.waitForTimeout(600);
  const rowLocator = page.locator("tbody tr").filter({ hasText: "AWB-KEEP-1" }).first();
  const rowVisible = await safe(() => rowLocator.isVisible(), false);
  const undo = rowLocator.getByRole("button", { name: /Undo/i }).first();
  const undoCount = await safe(() => undo.count(), 0);
  const undoVisible = undoCount > 0 && (await safe(() => undo.isVisible(), false));
  let undoWorked = false;
  if (undoVisible) {
    await undo.click();
    await page.waitForTimeout(1400);
    undoWorked = await safe(
      () => page.getByText(/Undone\.|back in Awaiting/i).first().isVisible({ timeout: 4000 }),
      false,
    );
  }
  await shot(page, outdir, "k7-undo-row.png");
  checks.row_visible = rowVisible;
  checks.undo_count = undoCount;
  checks.undo_visible = undoVisible;
  checks.undo_worked = undoWorked;
  checks.console_ok = consoleErrors.length === 0;
  checks.consoleErrors = consoleErrors.slice(0, 5);
  checks.ok = rowVisible && undoVisible && undoWorked && checks.console_ok;
  await context.close();
  return checks;
}

async function runUploadProgress(browser, base, outdir) {
  const checks = {};
  const consoleErrors = [];
  const { context, page } = await loginContext(browser, base, { width: 390, height: 844 }, consoleErrors);
  await page.goto(`${base}/damaged-returns/new`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: /Log a damaged return/i }).waitFor({ state: "visible", timeout: 15000 });
  await page.waitForTimeout(800);
  const big = Buffer.alloc(4 * 1024 * 1024, 1);
  await page.locator("#video-packing").setInputFiles({ name: "big.mp4", mimeType: "video/mp4", buffer: big });
  const samples = [];
  let intermediate = false;
  let done = false;
  const start = Date.now();
  while (Date.now() - start < 20000 && !done) {
    await page.waitForTimeout(120);
    const sample = await safe(
      () =>
        page.evaluate(() => {
          const text = document.body.innerText || "";
          const match = text.match(/(\d+)%/);
          const alerts = [...document.querySelectorAll('[role="alert"]')].map((el) => (el.innerText || "").trim());
          return {
            pct: match ? Number(match[1]) : null,
            done: /Uploaded/.test(text),
            alerts,
          };
        }),
      null,
    );
    if (!sample) continue;
    samples.push(sample);
    if (sample.done) done = true;
    if (sample.pct !== null && sample.pct > 0 && sample.pct < 100 && !sample.done) intermediate = true;
  }
  await shot(page, outdir, "k8-progress.png");
  checks.intermediate_progress = intermediate;
  checks.upload_done = done;
  checks.sample_count = samples.length;
  checks.samples = samples.filter((entry) => entry.pct !== null).slice(0, 24);
  checks.console_ok = consoleErrors.length === 0;
  checks.consoleErrors = consoleErrors.slice(0, 5);
  checks.ok = intermediate && done && checks.console_ok;
  await context.close();
  return checks;
}

async function runDottedUpload(browser, base, outdir) {
  const checks = {};
  const consoleErrors = [];
  const { context, page } = await loginContext(browser, base, { width: 1280, height: 800 }, consoleErrors);
  await page.goto(`${base}/damaged-returns/new`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: /Log a damaged return/i }).waitFor({ state: "visible", timeout: 15000 });
  await page.waitForTimeout(800);
  await page.locator("#video-packing").setInputFiles({ name: "clip.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(4096, 1) });
  let uploaded = false;
  let alerts = [];
  const start = Date.now();
  while (Date.now() - start < 15000) {
    await page.waitForTimeout(150);
    const info = await safe(
      () =>
        page.evaluate(() => ({
          uploaded: [...document.querySelectorAll("body *")].some(
            (el) => el.children.length === 0 && (el.textContent || "").trim() === "Uploaded" && el.getBoundingClientRect().height > 0,
          ),
          alerts: [...document.querySelectorAll('[role="alert"]')].map((el) => (el.innerText || "").trim()),
        })),
      null,
    );
    if (!info) continue;
    alerts = info.alerts;
    if (info.uploaded) {
      uploaded = true;
      break;
    }
    if (info.alerts.length > 0) break;
  }
  await shot(page, outdir, "k9-dotted-upload.png");
  const alertVisible = alerts.some((text) => /upload|stopped|retry|not found/i.test(text));
  checks.dotted_upload = proxyState.mapping.size > 0;
  checks.uploaded = uploaded;
  checks.alert_visible = alertVisible;
  checks.alerts = alerts;
  checks.console_ok = consoleErrors.length === 0;
  checks.consoleErrors = consoleErrors.slice(0, 5);
  checks.ok = uploaded && !alertVisible && checks.dotted_upload && checks.console_ok;
  await context.close();
  return checks;
}

async function runPrefillRow(browser, base, outdir, stubBase) {
  const checks = {};
  const consoleErrors = [];
  const row = {
    return_id: "RET-PREFILL",
    order_id: "ORD-PREFILL",
    platform: "SHOPEE",
    client_account_code: "BR2",
    return_status: "in_transit",
    platform_status: "BUYER_SHIPPED_ITEM",
    tracking_numbers: ["FOUND-90401111"],
    return_waybill: "WB-PREFILL",
    updated_at: "2026-12-15T08:00:00Z",
  };
  await safe(() => postJson(`${stubBase}/__control/returns/reset`, {}));
  await postJson(`${stubBase}/__control/returns`, { rows: [row] });
  const { context, page } = await loginContext(browser, base, { width: 1280, height: 800 }, consoleErrors);
  await page.goto(`${base}/returns`, { waitUntil: "domcontentloaded" });
  const link = page.getByRole("link", { name: "Log damaged return" }).first();
  await link.waitFor({ state: "visible", timeout: 15000 });
  await page.waitForTimeout(500);
  await link.click();
  await page.getByRole("heading", { name: /Log a damaged return/i }).waitFor({ state: "visible", timeout: 15000 });
  await page.waitForTimeout(2500);
  const info = await safe(
    () =>
      page.evaluate(() => {
        const brand = document.querySelector("#clientAccountCode");
        const skus = [...document.querySelectorAll('[id^="sku-"]')].map((el) => el.value);
        return {
          url: window.location.pathname + window.location.search,
          brand: brand ? (brand.textContent || "").trim() : null,
          order: document.querySelector("#warehouseOrderNumber")?.value ?? null,
          courier: document.querySelector("#courier")?.value ?? null,
          awb: document.querySelector("#awb")?.value ?? null,
          skus,
        };
      }),
    null,
  );
  await shot(page, outdir, "k10-prefill.png");
  const brandMatches = Boolean(info && /Brand Two/i.test(info.brand || ""));
  const itemsFilled = Boolean(
    info && info.skus.length >= 2 && info.skus.includes("SHIP-1001") && info.skus.includes("SHIP-1002"),
  );
  checks.info = info;
  checks.brand_matches_row = brandMatches;
  checks.items_filled = itemsFilled;
  checks.console_ok = consoleErrors.length === 0;
  checks.consoleErrors = consoleErrors.slice(0, 5);
  checks.ok = brandMatches && itemsFilled && checks.console_ok;
  await context.close();
  return checks;
}

async function runRecordOverflow(browser, base, outdir) {
  const checks = {};
  const consoleErrors = [];
  const { context, page } = await loginContext(browser, base, { width: 390, height: 844 }, consoleErrors);
  await page.goto(`${base}/damaged-returns/1`, { waitUntil: "domcontentloaded" });
  await page.locator("h1").waitFor({ state: "visible", timeout: 15000 });
  await page.waitForTimeout(700);
  const measure = () =>
    safe(
      () =>
        page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
          has_awb: (document.body.innerText || "").includes("AWB-999999"),
          has_order: (document.body.innerText || "").includes("ORD-888888"),
          has_sku: (document.body.innerText || "").includes("SKU-777777"),
        })),
      null,
    );
  const at390 = await measure();
  await shot(page, outdir, "k11-390.png");
  await page.setViewportSize({ width: 320, height: 568 });
  await page.waitForTimeout(500);
  const at320 = await measure();
  await shot(page, outdir, "k11-320.png");
  const fits390 = Boolean(at390 && at390.scrollWidth <= at390.clientWidth + 1);
  const fits320 = Boolean(at320 && at320.scrollWidth <= at320.clientWidth + 1);
  const valuesShown = Boolean(at390 && at390.has_awb && at390.has_order && at390.has_sku);
  checks.at390 = at390;
  checks.at320 = at320;
  checks.fits390 = fits390;
  checks.fits320 = fits320;
  checks.values_shown = valuesShown;
  checks.console_ok = consoleErrors.length === 0;
  checks.consoleErrors = consoleErrors.slice(0, 5);
  checks.ok = fits390 && fits320 && valuesShown && checks.console_ok;
  await context.close();
  return checks;
}

async function runBrandSearch(browser, base, outdir) {
  const checks = {};
  const consoleErrors = [];
  const { context, page } = await loginContext(browser, base, { width: 1280, height: 800 }, consoleErrors);
  await page.goto(`${base}/damaged-returns/new`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: /Log a damaged return/i }).waitFor({ state: "visible", timeout: 15000 });
  await page.waitForTimeout(800);
  await page.locator("#clientAccountCode").click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor({ state: "visible", timeout: 10000 });
  const input = dialog.getByPlaceholder("Search brands…");
  const query = async (term) => {
    await input.fill(term);
    await page.waitForTimeout(450);
    return safe(() => dialog.getByRole("option").allInnerTexts(), []);
  };
  const bruket = await query("L:A BRUKET");
  const colpal = await query("COLPAL");
  const amore = await query("AMORE");
  await shot(page, outdir, "k12-brand-search.png");
  const bruketFound = bruket.some((entry) => /Rustan|RCC/i.test(entry));
  const colpalClean = colpal.some((entry) => /Colgate/i.test(entry)) && !colpal.some((entry) => /Rustan|RCC/i.test(entry));
  const amoreFirst = amore.length > 0 && /Amore Pacific/i.test(amore[0]);
  checks.bruket_options = bruket;
  checks.colpal_options = colpal;
  checks.amore_options = amore;
  checks.bruket_found = bruketFound;
  checks.colpal_clean = colpalClean;
  checks.amore_first = amoreFirst;
  checks.console_ok = consoleErrors.length === 0;
  checks.consoleErrors = consoleErrors.slice(0, 5);
  checks.ok = bruketFound && colpalClean && amoreFirst && checks.console_ok;
  await context.close();
  return checks;
}

let stub = null;
let next = null;
let proxy = null;
let slow = null;
let browser = null;
let servers = null;
const serverLog = [];
const proxyState = { mapping: new Map() };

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
  let slowPort = null;
  let slowBase = null;
  if (task === "K8") {
    slowPort = await freePort();
    slowBase = `http://localhost:${slowPort}`;
    const corsHeaders = {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "PUT, OPTIONS",
      "access-control-allow-headers": "*",
      "access-control-expose-headers": "etag",
    };
    slow = createHttpServer((req, res) => {
      if (req.method === "OPTIONS") {
        res.writeHead(204, corsHeaders);
        res.end();
        return;
      }
      let paused = false;
      req.on("data", () => {
        if (!paused) {
          paused = true;
          req.pause();
          setTimeout(() => {
            paused = false;
            req.resume();
          }, 30);
        }
      });
      req.on("end", () => {
        res.writeHead(200, { ...corsHeaders, etag: '"slow-part"' });
        res.end();
      });
    });
    await new Promise((resolve) => slow.listen(slowPort, "127.0.0.1", resolve));
  }
  const proxyTasks = new Set(["K3", "K8", "K9", "K11", "K12"]);
  if (proxyTasks.has(task)) {
    const longAwb = `AWB-${"9".repeat(90)}`;
    const longOrder = `ORD-${"8".repeat(88)}`;
    const longSku = `SKU-${"7".repeat(88)}`;
    const now = new Date().toISOString();
    const syntheticParcel = {
      id: 1,
      awb: longAwb,
      order_number: longOrder,
      warehouse_order_number: longOrder,
      brand_unit_code: "BR1",
      client_account_code: "BR1",
      brand_name: "Brand One",
      courier: "jt",
      returned_at: now,
      processed_by: "Ana",
      notes: "",
      evidence_state: "packing_missing",
      editable: false,
      editable_until: now,
      created_at: now,
      updated_at: now,
      items: [{ sku: longSku, quantity: 1, condition: "used" }],
      packing_video: null,
      qc_video: null,
    };
    const searchAccounts = [
      { client_account_code: "CA-COLGATE-PALMOLIVE-PH", name: "Colgate Palmolive PH", brands: ["Colgate", "Palmolive", "ColPal"] },
      { client_account_code: "CA-GALDERMA-PH", name: "Galderma PH", brands: [] },
      { client_account_code: "CA-KENVUE-PH", name: "Kenvue PH", brands: ["Aveeno Baby", "Aveeno", "Johnson's Baby", "Neutrogena"] },
      { client_account_code: "CA-FINE-TODAY-PH", name: "Fine Today PH", brands: ["Fino", "Macherie", "Senka", "Super Mild", "Tsubaki"] },
      { client_account_code: "CA-NIVEA-PH", name: "Nivea PH", brands: [] },
      { client_account_code: "CA-RCC-PH", name: "RCC PH", brands: ["Rustan's", "Palmer's", "L'Occitane", "Clarins", "Phyto", "Anastasia Beverly Hills", "Grown Alchemist", "La:Bruket", "Malin+Goetz", "Murad"] },
      { client_account_code: "CA-AMORE-PACIFIC-PH", name: "Amore Pacific PH", brands: ["Innisfree", "Laneige", "Mise En Scene"] },
    ];
    proxy = createHttpServer(async (req, res) => {
      const requestUrl = req.url || "";
      if (task === "K3" && req.method === "GET" && /^\/api\/v1\/partner\/damaged-returns\/\d+(?:\?.*)?$/.test(requestUrl)) {
        res.writeHead(500, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "The partner API failed.", code: "internal_error" }));
        return;
      }
      if (task === "K11" && req.method === "GET" && /^\/api\/v1\/partner\/damaged-returns\/1(?:\?.*)?$/.test(requestUrl)) {
        const text = JSON.stringify(syntheticParcel);
        res.writeHead(200, { "content-type": "application/json", "content-length": Buffer.byteLength(text) });
        res.end(text);
        return;
      }
      if (task === "K12" && req.method === "GET" && /^\/api\/v1\/partner\/config(?:\?.*)?$/.test(requestUrl)) {
        try {
          const upstream = await fetch(`${stubBase}${requestUrl}`, { headers: { accept: "application/json" } });
          const data = await upstream.json();
          data.client_accounts = searchAccounts;
          const text = JSON.stringify(data);
          res.writeHead(200, { "content-type": "application/json", "content-length": Buffer.byteLength(text) });
          res.end(text);
        } catch (error) {
          res.writeHead(502, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: String(error), code: "bad_gateway" }));
        }
        return;
      }
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = chunks.length ? Buffer.concat(chunks) : undefined;
      let forwardPath = requestUrl;
      if (task === "K9") {
        const match = requestUrl.match(/^\/api\/v1\/partner\/uploads\/([^/]+)\/(parts|complete)(\?.*)?$/);
        if (match) {
          const decoded = decodeURIComponent(match[1]);
          const original = proxyState.mapping.get(decoded) || decoded;
          forwardPath = `/api/v1/partner/uploads/${encodeURIComponent(original)}/${match[2]}${match[3] || ""}`;
        }
      }
      try {
        const upstream = await fetch(`${stubBase}${forwardPath}`, {
          method: req.method,
          headers: {
            "content-type": req.headers["content-type"] || "application/json",
            "x-api-key": req.headers["x-api-key"] || "e2e-key",
            accept: "application/json",
          },
          body: req.method === "GET" || req.method === "HEAD" ? undefined : body,
        });
        let text = await upstream.text();
        if (task === "K9" && req.method === "POST" && /^\/api\/v1\/partner\/uploads(?:\?.*)?$/.test(requestUrl)) {
          try {
            const data = JSON.parse(text);
            if (data.upload_id) {
              const dotted = `${data.upload_id}.S3-like_id.abc12345`;
              proxyState.mapping.set(dotted, data.upload_id);
              data.upload_id = dotted;
              text = JSON.stringify(data);
            }
          } catch {}
        }
        if (task === "K8" && /\/uploads\/[^/]+\/parts(?:\?.*)?$/.test(requestUrl)) {
          text = text.split(stubBase).join(slowBase);
        }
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
  servers.slowPort = slowPort;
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
  else if (task === "K7") result.checks = await runUndoAction(browser, base, outdir, stubBase);
  else if (task === "K8") result.checks = await runUploadProgress(browser, base, outdir);
  else if (task === "K9") result.checks = await runDottedUpload(browser, base, outdir);
  else if (task === "K10") result.checks = await runPrefillRow(browser, base, outdir, stubBase);
  else if (task === "K11") result.checks = await runRecordOverflow(browser, base, outdir);
  else if (task === "K12") result.checks = await runBrandSearch(browser, base, outdir);
  else throw new Error(`unknown calib task ${task}`);
} catch (error) {
  result.error = String(error?.stack || error);
} finally {
  await safe(() => browser?.close());
  await safe(() => new Promise((resolve) => (proxy ? proxy.close(() => resolve()) : resolve())));
  await safe(() => new Promise((resolve) => (slow ? slow.close(() => resolve()) : resolve())));
  stopProcess(next);
  stopProcess(stub);
  if (servers) {
    await safe(() =>
      execFileSync("sh", [
        "-c",
        `lsof -t -sTCP:LISTEN -i tcp:${servers.port} -i tcp:${servers.stubPort}${servers.proxyPort ? ` -i tcp:${servers.proxyPort}` : ""}${servers.slowPort ? ` -i tcp:${servers.slowPort}` : ""} | grep -vx ${process.pid} | xargs kill 2>/dev/null || true`,
      ]),
    );
  }
  await new Promise((resolve) => setTimeout(resolve, 300));
  writeFileSync(join(outdir, "server.log"), serverLog.join(""));
  process.stdout.write(`${JSON.stringify(result)}\n`);
  setTimeout(() => process.exit(0), 200);
}
