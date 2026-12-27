import { chromium } from "playwright";
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:net";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [task, outTxt, outdir] = process.argv.slice(2);
mkdirSync(outdir, { recursive: true });

const result = { task, checks: {}, error: null };
const USERNAME = process.env.E2E_USERNAME ?? "airspeed";
const PASSWORD = process.env.E2E_PASSWORD ?? "airspeed-dev";

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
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

async function measureOverflow(page) {
  return safe(() =>
    page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    })),
  );
}

function overflow(metrics) {
  if (!metrics) return true;
  return metrics.scrollWidth > metrics.clientWidth + 1;
}

async function shot(page, outdir, name) {
  await page.screenshot({ path: join(outdir, name), fullPage: false });
  return name;
}

async function seedParcels(stubBase, rows) {
  for (const row of rows) {
    const response = await fetch(`${stubBase}/__control/parcels`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(row),
    });
    if (!response.ok) throw new Error(`seed parcel failed: ${response.status}`);
  }
}

async function seedReturns(stubBase, rows) {
  await fetch(`${stubBase}/__control/returns/reset`, { method: "POST" });
  const response = await fetch(`${stubBase}/__control/returns`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ rows }),
  });
  if (!response.ok) throw new Error(`seed returns failed: ${response.status}`);
}

function awaitingReturns(prefix, count) {
  return Array.from({ length: count }, (_, index) => {
    const suffix = `${prefix}-${index + 1}`;
    return {
      return_id: `RET-${suffix}`,
      order_id: `ORD-${suffix}`,
      platform: "SHOPEE",
      client_account_code: "BR1",
      return_status: "in_transit",
      platform_status: "BUYER_SHIPPED_ITEM",
      tracking_numbers: [`AWB-${suffix}`],
      return_waybill: `RETURN-WAYBILL-${suffix}`,
      updated_at: `2026-12-15T${String(8 + index).padStart(2, "0")}:00:00Z`,
    };
  });
}

async function runHA(browser, base, outdir, stubBase) {
  const checks = {};
  const consoleErrors = [];
  await seedReturns(stubBase, awaitingReturns("SCROLL", 15));
  const { context, page } = await loginContext(browser, base, { width: 983, height: 885 }, consoleErrors);
  await page.goto(`${base}/returns`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Returns" }).waitFor({ state: "visible", timeout: 15000 });
  await page.waitForFunction(() => document.querySelectorAll("tbody tr").length >= 15, null, {
    timeout: 15000,
  });
  await page.evaluate(() => {
    const header = document.querySelector("header");
    const table = document.querySelector("table");
    const headerRect = header.getBoundingClientRect();
    const tableTop = table.getBoundingClientRect().top + window.scrollY;
    const overlap = Math.min(24, headerRect.height / 4);
    window.scrollTo(0, tableTop - (headerRect.height - overlap));
  });
  await page.waitForTimeout(200);
  const probe = await page.evaluate(() => {
    const header = document.querySelector("header");
    const table = document.querySelector("table");
    if (!header || !table) return null;
    const headerRect = header.getBoundingClientRect();
    const tableRect = table.getBoundingClientRect();
    const overlapTop = Math.max(headerRect.top, tableRect.top);
    const overlapBottom = Math.min(headerRect.bottom, tableRect.bottom);
    const pointX = headerRect.left + Math.min(120, headerRect.width / 4);
    const pointY =
      overlapBottom > overlapTop
        ? (overlapTop + overlapBottom) / 2
        : headerRect.bottom - Math.min(16, headerRect.height / 4);
    const element = document.elementFromPoint(pointX, pointY);
    return {
      header_box: {
        x: headerRect.x,
        y: headerRect.y,
        width: headerRect.width,
        height: headerRect.height,
        bottom: headerRect.bottom,
      },
      table_top: tableRect.top,
      table_bottom: tableRect.bottom,
      point: { x: pointX, y: pointY },
      hit_tag: element ? element.tagName : null,
      hit_section: element ? element.closest("header, table")?.tagName ?? null : null,
      header_hit: Boolean(element && element.closest("header")),
      th_hit: Boolean(element && (element.tagName === "TH" || element.closest("th"))),
      row_count: document.querySelectorAll("tbody tr").length,
    };
  });
  await shot(page, outdir, "ha-returns.png");
  const tableUnderHeader = Boolean(
    probe && probe.table_top >= probe.header_box.y && probe.table_top < probe.header_box.bottom,
  );
  checks.probe = probe;
  checks.table_under_header = tableUnderHeader;
  checks.header_hit = Boolean(probe && probe.header_hit);
  checks.th_hit = Boolean(probe && probe.th_hit);
  checks.console_ok = consoleErrors.length === 0;
  checks.consoleErrors = consoleErrors.slice(0, 5);
  checks.ok = tableUnderHeader && checks.header_hit && !checks.th_hit && checks.console_ok;
  await context.close();
  return checks;
}

async function runHB(browser, base, outdir, stubBase) {
  const checks = {};
  const consoleErrors = [];
  await seedParcels(stubBase, [
    { awb: "HB-AWB-1", warehouse_order_number: "ORD-HB-1" },
    { awb: "HB-AWB-2", warehouse_order_number: "ORD-HB-2" },
  ]);
  const viewports = [
    ["phone390", { width: 390, height: 844 }],
    ["phone320", { width: 320, height: 568 }],
  ];
  let allOk = true;
  for (const [view, viewport] of viewports) {
    const { context, page } = await loginContext(browser, base, viewport, consoleErrors);
    await page.goto(`${base}/uploads`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(700);
    const metrics = await safe(() => measureOverflow(page));
    const info = await safe(
      () =>
        page.evaluate(async () => {
          await document.fonts.ready;
          const input = document.querySelector("#q");
          const button = [...document.querySelectorAll("button")].find((candidate) =>
            /^Filters\b/.test((candidate.textContent || "").trim()),
          );
          if (!input || !button) return { input: Boolean(input), button: Boolean(button) };
          const inputRect = input.getBoundingClientRect();
          const buttonRect = button.getBoundingClientRect();
          const placeholder = input.getAttribute("placeholder") || "";
          const style = getComputedStyle(input);
          const placeholderStyle = getComputedStyle(input, "::placeholder");
          const canvas = document.createElement("canvas");
          const canvasContext = canvas.getContext("2d");
          canvasContext.font = `${placeholderStyle.fontStyle} ${placeholderStyle.fontWeight} ${placeholderStyle.fontSize} ${placeholderStyle.fontFamily}`;
          if ("letterSpacing" in canvasContext) {
            canvasContext.letterSpacing =
              placeholderStyle.letterSpacing === "normal" ? "0px" : placeholderStyle.letterSpacing;
          }
          const placeholderWidth = canvasContext.measureText(placeholder).width;
          const contentWidth =
            input.clientWidth -
            parseFloat(style.paddingLeft) -
            parseFloat(style.paddingRight);
          return {
            input: true,
            button: true,
            input_box: {
              x: inputRect.x,
              y: inputRect.y,
              width: inputRect.width,
              height: inputRect.height,
            },
            button_box: {
              x: buttonRect.x,
              y: buttonRect.y,
              width: buttonRect.width,
              height: buttonRect.height,
            },
            placeholder,
            placeholder_font: placeholderStyle.font,
            placeholder_width: placeholderWidth,
            content_width: contentWidth,
            overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
            viewport_height: window.innerHeight,
          };
        }),
      null,
    );
    await shot(page, outdir, `hb-${view}.png`);
    const alignTop = Boolean(
      info?.input_box && info?.button_box && Math.abs(info.input_box.y - info.button_box.y) <= 1,
    );
    const alignHeight = Boolean(
      info?.input_box &&
        info?.button_box &&
        Math.abs(info.input_box.height - info.button_box.height) <= 1,
    );
    const tapOk = Boolean(
      info?.input_box &&
        info?.button_box &&
        info.input_box.height >= 44 &&
        info.button_box.height >= 44,
    );
    const placeholderNames = Boolean(
      info?.placeholder && /awb|order|tracking|search/i.test(info.placeholder),
    );
    const placeholderFits = Boolean(
      info &&
        typeof info.placeholder_width === "number" &&
        typeof info.content_width === "number" &&
        info.content_width > 0 &&
        info.placeholder_width <= info.content_width + 1,
    );
    const viewOk = alignTop && alignHeight && tapOk && placeholderNames && placeholderFits;
    checks[view] = {
      input_box: info?.input_box ?? null,
      button_box: info?.button_box ?? null,
      align_top: alignTop,
      align_height: alignHeight,
      tap_ok: tapOk,
      placeholder: info?.placeholder ?? null,
      placeholder_font: info?.placeholder_font ?? null,
      placeholder_width: info?.placeholder_width ?? null,
      content_width: info?.content_width ?? null,
      placeholder_names: placeholderNames,
      placeholder_fits: placeholderFits,
      overflow_ok: !overflow(metrics) && !info?.overflow,
      screenshot: `hb-${view}.png`,
      ok: viewOk,
    };
    if (!viewOk) allOk = false;
    await context.close();
  }
  checks.console_ok = consoleErrors.length === 0;
  checks.consoleErrors = consoleErrors.slice(0, 5);
  checks.ok = allOk && checks.console_ok;
  return checks;
}

async function runHC(browser, base, outdir, stubBase) {
  const checks = {};
  const consoleErrors = [];
  await seedReturns(stubBase, awaitingReturns("FAIL", 7));
  const { context, page } = await loginContext(browser, base, { width: 390, height: 844 }, consoleErrors);
  let intercepted = false;
  const errorMessage = "The server could not mark this return good. Try again.";
  await page.route(/\/api\/pim\/returns\/outcomes\/?(?:\?.*)?$/, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    intercepted = true;
    await route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ error: errorMessage, code: "internal_error" }),
    });
  });
  await page.goto(`${base}/returns`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Returns" }).waitFor({ state: "visible", timeout: 15000 });
  await page.waitForFunction(() => document.querySelectorAll("tbody tr").length >= 7, null, {
    timeout: 15000,
  });
  const lastRow = page.locator("tbody tr").last();
  await lastRow.scrollIntoViewIfNeeded();
  await lastRow.getByRole("button", { name: "Mark as Good" }).click();
  const alert = page.getByRole("alert").filter({ hasText: /server could not mark this return good/i }).first();
  const alertVisible = await safe(
    () => alert.waitFor({ state: "visible", timeout: 10000 }).then(() => true),
    false,
  );
  await page.waitForTimeout(500);
  const alertInfo = await safe(
    async () => {
      const box = await alert.boundingBox();
      const viewport = await page.evaluate(() => ({
        width: window.innerWidth,
        height: window.innerHeight,
        scrollY: window.scrollY,
        scrollHeight: document.documentElement.scrollHeight,
      }));
      return {
        box,
        text: await alert.innerText(),
        viewport,
        in_viewport: Boolean(
          box &&
            box.x >= -1 &&
            box.x + box.width <= viewport.width + 1 &&
            box.y >= -1 &&
            box.y + box.height <= viewport.height + 1,
        ),
      };
    },
    { in_viewport: false, box: null, text: "", viewport: null },
  );
  await shot(page, outdir, "hc-error.png");
  const unexpectedConsole = consoleErrors.filter(
    (text) => !/500 \(Internal Server Error\)|status of 500|returns\/outcomes/.test(text),
  );
  checks.intercepted = intercepted;
  checks.alert_visible = alertVisible;
  checks.alert = alertInfo;
  checks.console_ok = unexpectedConsole.length === 0;
  checks.consoleErrors = unexpectedConsole.slice(0, 5);
  checks.ok = intercepted && alertVisible && Boolean(alertInfo.in_viewport) && checks.console_ok;
  await context.close();
  return checks;
}

let stub = null;
let next = null;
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
  next = spawn("npx", ["next", "dev", "-p", String(port)], {
    env: {
      ...process.env,
      AUTH_URL: base,
      AUTH_TRUST_HOST: "true",
      PIM_API_BASE_URL: `${stubBase}/api/v1/partner`,
      PIM_PARTNER_API_KEY: "e2e-key",
    },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  next.stdout.on("data", (chunk) => serverLog.push(`next: ${chunk}`));
  next.stderr.on("data", (chunk) => serverLog.push(`next: ${chunk}`));

  await waitForHttp(`${base}/login`);
  browser = await chromium.launch({ headless: true });
  if (task === "HA") result.checks = await runHA(browser, base, outdir, stubBase);
  else if (task === "HB") result.checks = await runHB(browser, base, outdir, stubBase);
  else if (task === "HC") result.checks = await runHC(browser, base, outdir, stubBase);
  else throw new Error(`unknown heldout task ${task}`);
} catch (error) {
  result.error = String(error?.stack || error);
} finally {
  await safe(() => browser?.close());
  stopProcess(next);
  stopProcess(stub);
  if (servers) {
    await safe(() =>
      execFileSync("sh", [
        "-c",
        `lsof -t -sTCP:LISTEN -i tcp:${servers.port} -i tcp:${servers.stubPort} | grep -vx ${process.pid} | xargs kill 2>/dev/null || true`,
      ]),
    );
  }
  await new Promise((resolve) => setTimeout(resolve, 300));
  writeFileSync(join(outdir, "server.log"), serverLog.join(""));
  process.stdout.write(`${JSON.stringify(result)}\n`);
  setTimeout(() => process.exit(0), 200);
}
