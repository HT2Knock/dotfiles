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
const CLIP = { name: "clip.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(4096, 1) };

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

async function runC2(browser, base, outdir) {
  const checks = {};
  const consoleErrors = [];
  const { context, page } = await loginContext(browser, base, { width: 1280, height: 800 }, consoleErrors);
  await page.goto(`${base}/damaged-returns/new`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(600);

  const privateLink = "https://drive.google.com/file/d/privatefile1/view";
  await page.getByRole("button", { name: /Paste a Google Drive link.*packing video/i }).click();
  await page.locator("#video-packing-link").fill(privateLink);
  await page.getByRole("button", { name: "Copy video" }).click();

  let statusFocused = false;
  const statusText = page.getByText(/Starting the copy|Copying the video from Google Drive/).first();
  if (await safe(() => statusText.waitFor({ state: "visible", timeout: 3000 }), false) !== false) {
    await page.waitForTimeout(120);
    statusFocused = await safe(
      () =>
        page.evaluate(() => {
          const active = document.activeElement;
          if (
            !active ||
            active === document.body ||
            active === document.documentElement ||
            active.tagName === "BUTTON"
          )
            return false;
          const text = active.textContent || "";
          return /Starting the copy|Copying the video from Google Drive/.test(text);
        }),
      false,
    );
  }

  const alert = page.getByRole("alert").filter({ hasText: /private/i }).first();
  const alertVisible = await safe(() => alert.waitFor({ state: "visible", timeout: 30000 }).then(() => true), false);
  await page.waitForTimeout(200);

  const alertFocused = alertVisible
    ? await safe(() => alert.evaluate((el) => el === document.activeElement || el.contains(document.activeElement)), false)
    : false;
  const linkVisible = await safe(async () => {
    const locator = page.getByText(privateLink, { exact: false }).first();
    return (await locator.count()) > 0 && (await locator.isVisible());
  }, false);
  const retryVisible = await safe(
    () => page.getByRole("button", { name: /Try the link again/i }).first().isVisible(),
    false,
  );
  await shot(page, outdir, "c2-failure.png");

  let inputFocused = false;
  let inputPrefilled = false;
  const another = page.getByRole("button", { name: /^Paste another link/i }).first();
  if (await safe(() => another.isVisible(), false)) {
    await another.click();
    await page.waitForTimeout(250);
    const input = page.locator("#video-packing-link");
    inputFocused = await safe(
      () => input.evaluate((el) => el === document.activeElement),
      false,
    );
    inputPrefilled = await safe(async () => (await input.inputValue()) === privateLink, false);
    await shot(page, outdir, "c2-reopen.png");
  }

  checks.alert_visible = alertVisible;
  checks.status_focused = statusFocused;
  checks.alert_focused = alertFocused;
  checks.link_visible = linkVisible;
  checks.retry_visible = retryVisible;
  checks.reopen_input_focused = inputFocused;
  checks.reopen_input_prefilled = inputPrefilled;
  checks.console_ok = consoleErrors.length === 0;
  checks.consoleErrors = consoleErrors.slice(0, 5);
  checks.ok =
    alertVisible &&
    statusFocused &&
    alertFocused &&
    linkVisible &&
    retryVisible &&
    inputFocused &&
    inputPrefilled;
  await context.close();
  return checks;
}

async function fillLogForm(page, awb) {
  await page.locator("#awb").fill(awb);
  await page.locator("#orderNumber").fill("ORD-EVAL-1");
  await page.locator("#brandUnitCode").selectOption({ index: 1 });
  await page.locator("#courier").selectOption("jt");
  await page.locator("#processedBy").fill("Ana");
  await page.locator("#sku-0").fill("SKU-EVAL");
  await page.locator("#quantity-0").fill("2");
  await page.locator("#condition-0").selectOption("used");
}

async function runC3(browser, base, outdir) {
  const checks = {};
  const consoleErrors = [];
  const { context, page } = await loginContext(browser, base, { width: 1280, height: 800 }, consoleErrors);

  await page.goto(`${base}/damaged-returns/new`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(600);
  await page.locator("#returnedAt").fill("2099-01-01T10:00");
  await page.getByRole("button", { name: /^Submit/i }).click();
  const futureVisible = await safe(
    () => page.getByText(/returned time cannot be in the future/i).first().waitFor({ state: "visible", timeout: 5000 }).then(() => true),
    false,
  );
  await page.waitForTimeout(150);
  const fieldInfo = await safe(
    () =>
      page.evaluate(() => {
        const field = document.querySelector("#returnedAt");
        const described = field?.getAttribute("aria-describedby") || field?.getAttribute("aria-errormessage") || "";
        const targets = described
          .split(/\s+/)
          .filter(Boolean)
          .map((id) => document.getElementById(id))
          .filter(Boolean);
        const targetText = targets.map((el) => el.textContent || "").join(" ");
        const errorEl = targets.find((el) => /future/i.test(el.textContent || "")) || null;
        const alert = Boolean(errorEl) && (errorEl.getAttribute("role") === "alert" || Boolean(errorEl.closest('[role="alert"]')));
        return {
          visible: Boolean(field),
          invalid: field?.getAttribute("aria-invalid") === "true",
          described,
          target_text: targetText.slice(0, 200),
          has_error_target: Boolean(errorEl),
          error_role_alert: alert,
        };
      }),
    {},
  );
  await shot(page, outdir, "c3-field-error.png");

  await page.goto(`${base}/damaged-returns/new`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(600);
  let intercepted = false;
  await page.route(/\/api\/pim\/damaged-returns\/?$/, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    intercepted = true;
    await route.fulfill({
      status: 409,
      contentType: "application/json",
      body: JSON.stringify({
        error: "AWB DUP-EVAL was already submitted on 2026-11-25 (record 4)",
        code: "awb_conflict",
        existing_id: 4,
      }),
    });
  });
  await fillLogForm(page, "AWB-EVAL-DUP");
  await page.locator("#video-packing").setInputFiles({ ...CLIP, name: "packing.mp4" });
  await page.locator("#video-qc").setInputFiles({ ...CLIP, name: "qc.mp4" });
  const uploaded = await safe(
    () => page.getByText("Uploaded", { exact: true }).nth(1).waitFor({ state: "visible", timeout: 60000 }).then(() => true),
    false,
  );
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.getByRole("button", { name: /^Submit/i }).click();
  const serverAlert = page.getByRole("alert").filter({ hasText: /not saved|already submitted/i }).first();
  const alertVisible = await safe(
    () => serverAlert.waitFor({ state: "visible", timeout: 15000 }).then(() => true),
    false,
  );
  await page.waitForTimeout(350);
  const alertInfo = await safe(
    async () => {
      const box = await serverAlert.boundingBox();
      const focused = await serverAlert.evaluate(
        (el) => el === document.activeElement || el.contains(document.activeElement),
      );
      const viewport = await page.evaluate(() => ({ height: window.innerHeight, scrollY: window.scrollY }));
      return {
        box,
        focused,
        viewport,
        in_viewport: Boolean(box && box.y >= -1 && box.y + box.height <= viewport.height + 1),
      };
    },
    { in_viewport: false, focused: false, box: null, viewport: null },
  );
  await shot(page, outdir, "c3-server-error.png");

  checks.future_error_visible = futureVisible;
  checks.field = fieldInfo;
  checks.field_association_ok = Boolean(
    futureVisible &&
      fieldInfo.invalid &&
      fieldInfo.has_error_target &&
      /future/i.test(fieldInfo.target_text || "") &&
      fieldInfo.error_role_alert,
  );
  checks.server_intercepted = intercepted;
  checks.uploaded = uploaded;
  checks.server_alert_visible = alertVisible;
  checks.server_alert = alertInfo;
  checks.server_error_ok = Boolean(alertVisible && alertInfo.in_viewport && alertInfo.focused);
  checks.console_ok = consoleErrors.length === 0;
  checks.consoleErrors = consoleErrors.slice(0, 5);
  const unexpectedConsole = consoleErrors.filter((text) => !/409 \(Conflict\)/.test(text));
  checks.console_ok = unexpectedConsole.length === 0;
  checks.consoleErrors = unexpectedConsole.slice(0, 5);
  checks.ok =
    checks.field_association_ok &&
    checks.server_intercepted &&
    uploaded &&
    checks.server_error_ok &&
    checks.console_ok;
  await context.close();
  return checks;
}

async function runC4(browser, base, outdir, stubBase) {
  const checks = {};
  const consoleErrors = [];
  const tag = `FOLD${Date.now()}`;
  await seedParcels(stubBase, [
    { awb: `${tag}-A`, warehouse_order_number: `ORD-${tag}-A` },
    { awb: `${tag}-B`, warehouse_order_number: `ORD-${tag}-B` },
  ]);
  const widths = [
    ["phone390", { width: 390, height: 844 }],
    ["phone320", { width: 320, height: 568 }],
  ];
  let allOk = true;
  for (const [view, viewport] of widths) {
    const { context, page } = await loginContext(browser, base, viewport, consoleErrors);
    await page.goto(`${base}/uploads?q=${tag}`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(700);
    const form = page.getByRole("search").first();
    const formBox = await safe(() => form.boundingBox(), null);
    const searchBox = await safe(() => page.locator("#q").boundingBox(), null);
    const recordText = page.getByText(`${tag}-B`).first();
    const recordBox = await safe(() => recordText.boundingBox(), null);
    const viewportHeight = await page.evaluate(() => window.innerHeight);
    const metrics = await measureOverflow(page);
    const fromVisible = await safe(() => page.locator("#from").isVisible(), false);

    let toggleUsed = false;
    let filtersUsable = fromVisible && (await safe(() => page.getByRole("link", { name: "Today" }).first().isVisible(), false));
    let toggleBox = null;
    if (!fromVisible) {
      const candidates = page.locator('button[aria-expanded]');
      const count = await candidates.count();
      for (let i = 0; i < count; i += 1) {
        const button = candidates.nth(i);
        const name = await safe(() => button.innerText(), "");
        if (!/filter|date/i.test(name)) continue;
        toggleBox = await safe(() => button.boundingBox(), null);
        await button.click();
        await page.waitForTimeout(200);
        toggleUsed = true;
        break;
      }
      const opened = await safe(() => page.locator("#from").isVisible(), false);
      const todayVisible = await safe(() => page.getByRole("link", { name: "Today" }).first().isVisible(), false);
      const expanded = await safe(async () => {
        const button = page.locator('button[aria-expanded]').filter({ hasText: /filter|date/i }).first();
        return (await button.count()) > 0 && (await button.getAttribute("aria-expanded")) === "true";
      }, false);
      filtersUsable = opened && todayVisible && expanded;
    }
    await shot(page, outdir, `c4-${view}.png`);

    const compact = Boolean(formBox && formBox.height <= 160);
    const recordVisible = Boolean(
      recordBox && recordBox.y >= 0 && recordBox.y + 40 <= viewportHeight && recordBox.y <= 420,
    );
    const searchHeight = searchBox ? Math.round(searchBox.height) : 0;
    const toggleHeight = toggleBox ? Math.round(toggleBox.height) : 0;
    const tapOk = searchHeight >= 44 && (!toggleUsed || toggleHeight >= 44);
    const overflowOk = !overflow(metrics);
    checks[view] = {
      form_box: formBox,
      search_height: searchHeight,
      toggle_box: toggleBox,
      toggle_used: toggleUsed,
      from_visible_initially: fromVisible,
      record_box: recordBox,
      viewport_height: viewportHeight,
      compact,
      record_visible: recordVisible,
      filters_usable: filtersUsable,
      tap_ok: tapOk,
      overflow_ok: overflowOk,
      screenshot: `c4-${view}.png`,
    };
    if (!(compact && recordVisible && filtersUsable && tapOk && overflowOk)) allOk = false;
    await context.close();
  }
  checks.console_ok = consoleErrors.length === 0;
  checks.consoleErrors = consoleErrors.slice(0, 5);
  checks.ok = allOk && checks.console_ok;
  return checks;
}

async function runC5(browser, base, outdir, stubBase) {
  const checks = {};
  const consoleErrors = [];
  await seedReturns(stubBase, [
    {
      return_id: "A11Y-RETURN-0001",
      order_id: "A11Y-ORDER-0001",
      platform: "SHOPEE",
      client_account_code: "BR1",
      return_status: "in_transit",
      platform_status: "BUYER_SHIPPED_ITEM",
      tracking_numbers: ["A11Y-AWB-0001"],
      return_waybill: "A11Y-RETURN-WAYBILL-1",
      updated_at: "2026-12-15T08:00:00Z",
    },
  ]);
  const { context, page } = await loginContext(browser, base, { width: 1280, height: 800 }, consoleErrors);
  await page.goto(`${base}/returns`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(700);
  const measurements = await page.evaluate(async () => {
    const canvas = document.createElement("canvas").getContext("2d");
    const parse = (value) => {
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = "#000";
      canvas.fillStyle = value;
      canvas.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
      return { channels: [r / 255, g / 255, b / 255], alpha: a / 255 };
    };
    const composite = (top, bottom) => ({
      channels: top.channels.map((c, i) => c * top.alpha + bottom.channels[i] * (1 - top.alpha)),
      alpha: 1,
    });
    const backgroundOf = (node) => {
      const chain = [];
      for (let cur = node; cur; cur = cur.parentElement) chain.push(cur);
      chain.reverse();
      let color = parse("white");
      for (const item of chain) color = composite(parse(getComputedStyle(item).backgroundColor), color);
      return color;
    };
    const luminance = (channels) => {
      const linear = channels.map((c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
      return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    };
    const ratio = (a, b) => {
      const la = luminance(a.channels || a);
      const lb = luminance(b.channels || b);
      return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
    };
    const borderContrast = (element) => {
      const style = getComputedStyle(element);
      const visible = style.borderTopStyle !== "none" && parseFloat(style.borderTopWidth) > 0;
      if (!visible) return 0;
      const border = parse(style.borderTopColor);
      const bg = backgroundOf(element.parentElement);
      return ratio(composite(border, bg), bg);
    };
    const results = {};
    const button = [...document.querySelectorAll("a, button")].find((el) =>
      /log damaged return/i.test(el.textContent || ""),
    );
    const input = document.querySelector("input:not([type=hidden]), select, textarea");
    for (const theme of ["light", "dark"]) {
      document.documentElement.classList.toggle("dark", theme === "dark");
      const styles = getComputedStyle(document.documentElement);
      const token = (name) => parse(styles.getPropertyValue(name).trim());
      const inputColor = token("--input");
      const tokenPairs = {};
      for (const name of ["--background", "--card", "--muted"]) {
        tokenPairs[`input_on_${name.replace("--", "")}`] = ratio(inputColor, token(name));
      }
      results[theme] = {
        tokens: tokenPairs,
        outline_button_border: button ? borderContrast(button) : null,
        input_border: input ? borderContrast(input) : null,
      };
    }
    document.documentElement.classList.remove("dark");
    return results;
  });
  await shot(page, outdir, "c5-returns.png");
  const allRatios = [];
  for (const theme of ["light", "dark"]) {
    const info = measurements[theme];
    allRatios.push(...Object.values(info.tokens));
    if (info.outline_button_border !== null) allRatios.push(info.outline_button_border);
    if (info.input_border !== null) allRatios.push(info.input_border);
  }
  const minRatio = allRatios.length ? Math.min(...allRatios) : 0;
  const tokenOk = ["light", "dark"].every((theme) => Object.values(measurements[theme].tokens).every((r) => r >= 3));
  const buttonOk = ["light", "dark"].every((theme) => measurements[theme].outline_button_border >= 3);
  const inputOk = ["light", "dark"].every((theme) => measurements[theme].input_border === null || measurements[theme].input_border >= 3);
  checks.measurements = measurements;
  checks.min_ratio = Number(minRatio.toFixed(3));
  checks.token_ok = tokenOk;
  checks.outline_button_ok = buttonOk;
  checks.input_border_ok = inputOk;
  checks.console_ok = consoleErrors.length === 0;
  checks.consoleErrors = consoleErrors.slice(0, 5);
  checks.ok = tokenOk && buttonOk && inputOk && checks.console_ok;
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
  if (task === "C2") result.checks = await runC2(browser, base, outdir);
  else if (task === "C3") result.checks = await runC3(browser, base, outdir);
  else if (task === "C4") result.checks = await runC4(browser, base, outdir, stubBase);
  else if (task === "C5") result.checks = await runC5(browser, base, outdir, stubBase);
  else throw new Error(`unknown portal task ${task}`);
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
        `lsof -ti tcp:${servers.port} tcp:${servers.stubPort} | xargs kill 2>/dev/null || true`,
      ]),
    );
  }
  await new Promise((resolve) => setTimeout(resolve, 300));
  writeFileSync(join(outdir, "server.log"), serverLog.join(""));
  process.stdout.write(`${JSON.stringify(result)}\n`);
  setTimeout(() => process.exit(0), 200);
}
