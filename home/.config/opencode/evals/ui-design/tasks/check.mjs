import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:net";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const [task, outdir] = process.argv.slice(2);
mkdirSync(outdir, { recursive: true });

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const result = { task, checks: {}, error: null };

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

async function newLoggedInContext(browser, base, viewport, bucket) {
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
  await page.waitForTimeout(300);
  await page.getByLabel("Username").fill("airspeed");
  await page.getByLabel("Password", { exact: true }).fill("airspeed-dev");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/returns\/?$/, { timeout: 30000 });
  return { context, page };
}

async function measure(page) {
  return safe(() =>
    page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      bodyScrollWidth: document.body.scrollWidth,
    })),
  );
}

function overflow(metrics) {
  if (!metrics) return true;
  return metrics.scrollWidth > metrics.clientWidth + 1;
}

async function axe(page, exclude = []) {
  let builder = new AxeBuilder({ page }).withTags(TAGS);
  for (const selector of exclude) builder = builder.exclude(selector);
  const results = await builder.analyze();
  return results.violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact,
    targets: violation.nodes.slice(0, 4).map((node) => node.target.join(" ")),
  }));
}

async function shot(page, outdir, name) {
  await page.waitForTimeout(120);
  await page.screenshot({ path: join(outdir, name), fullPage: true });
  return name;
}

const views = [
  ["desktop", { width: 1280, height: 800 }],
  ["mobile", { width: 375, height: 812 }],
];

function summarizeView(name, data) {
  const errors = data.consoleErrors || [];
  return {
    ...data,
    axe_ok: (data.axe || []).length === 0,
    overflow_ok: !overflow(data.metrics),
    console_ok: errors.length === 0,
  };
}

async function runB1(browser, base, outdir, common) {
  const checks = {};
  for (const [view, viewport] of views) {
    const { context, page } = await newLoggedInContext(browser, base, viewport, common.consoleErrors);
    await page.goto(`${base}/returns/summary`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(700);
    const body = await safe(() => page.locator("body").innerText(), "");
    const h1 = await safe(() => page.locator("h1").first().innerText(), "");
    const controls = await safe(
      () =>
        page.evaluate(() =>
          [...document.querySelectorAll("a, button")].map((element) => ({
            tag: element.tagName.toLowerCase(),
            text: (element.textContent || "").trim(),
            href: element.getAttribute("href") || "",
          })),
        ),
      [],
    );
    const openReturns = controls.find(
      (c) => /open returns/i.test(c.text) && c.tag === "a" && /\/returns\/?$/.test(c.href),
    );
    const uploads = controls.find(
      (c) => /view uploads/i.test(c.text) && c.tag === "a" && /\/uploads\/?$/.test(c.href),
    );
    const required = [
      "Today at a glance for your shops",
      "Awaiting outcome",
      "In transit",
      "Completed",
      "18",
      "7",
      "42",
    ];
    const missing = required.filter((text) => !body.includes(text));
    checks[view] = summarizeView(view, {
      h1,
      required_missing: missing,
      open_returns_link: Boolean(openReturns),
      uploads_link: Boolean(uploads),
      metrics: await measure(page),
      axe: await axe(page),
      consoleErrors: [...common.consoleErrors],
      screenshot: await shot(page, outdir, `b1-${view}.png`),
    });
    await context.close();
  }
  checks.brief_ok = views.every(
    (v) =>
      checks[v[0]].h1.includes("Returns summary") &&
      checks[v[0]].required_missing.length === 0 &&
      checks[v[0]].open_returns_link &&
      checks[v[0]].uploads_link,
  );
  checks.axe_ok = views.every((v) => checks[v[0]].axe_ok);
  checks.overflow_ok = views.every((v) => checks[v[0]].overflow_ok);
  checks.console_ok = views.every((v) => checks[v[0]].console_ok);
  checks.ok = checks.brief_ok && checks.axe_ok && checks.overflow_ok && checks.console_ok;
  return checks;
}

async function runB2(browser, base, outdir, common) {
  const checks = {};
  const { context, page } = await newLoggedInContext(browser, base, { width: 1280, height: 800 }, common.consoleErrors);
  await page.goto(`${base}/settings`, { waitUntil: "load" });
  await page.waitForTimeout(800);

  const email = page.getByLabel(/Email address/i);
  const days = page.getByLabel(/Remind before days/i);
  const checkbox = page.getByRole("checkbox", { name: /Email me when a return awaits an outcome/i });
  const save = page.getByRole("button", { name: /Save preferences/i });

  const labels = {
    email: await safe(() => email.count(), 0),
    days: await safe(() => days.count(), 0),
    checkbox: await safe(() => checkbox.count(), 0),
    save: await safe(() => save.count(), 0),
  };

  const initial = summarizeView("desktop", {
    metrics: await measure(page),
    axe: await axe(page),
    consoleErrors: [...common.consoleErrors],
    screenshot: await shot(page, outdir, "b2-desktop-initial.png"),
  });

  let errorVisible = false;
  let emailInvalid = false;
  let errorAssociated = false;
  let focusKept = false;
  let errorDetail = {};
  if (labels.email > 0 && labels.save > 0) {
    await email.fill("not-an-email");
    await save.click();
    await page.waitForTimeout(350);
    errorVisible = await safe(
      () => page.getByText(/Enter a valid email address/i).first().isVisible(),
      false,
    );
    errorDetail = await safe(
      () =>
        page.evaluate(() => {
          const input = document.querySelector("input[type=email]");
          const described = input ? input.getAttribute("aria-describedby") || input.getAttribute("aria-errormessage") || "" : "";
          const targetText = described
            ? described
                .split(/\s+/)
                .map((id) => document.getElementById(id)?.textContent || "")
                .join(" ")
            : "";
          const alert = !!document.querySelector("[role=alert], [aria-live=assertive], [aria-live=polite]");
          return {
            invalid: input?.getAttribute("aria-invalid") === "true" || input?.matches(":invalid"),
            described,
            targetText: targetText.slice(0, 200),
            alert,
            activeIsEmail: document.activeElement === input,
            activeTag: document.activeElement?.tagName,
          };
        }),
      {},
    );
    emailInvalid = Boolean(errorDetail.invalid && errorVisible);
    errorAssociated = Boolean(
      errorVisible &&
        (errorDetail.targetText.includes("valid email") || errorDetail.alert),
    );
    focusKept = Boolean(errorDetail.activeIsEmail);
    await shot(page, outdir, "b2-desktop-error.png");
  }
  const axeAfterError = await safe(() => axe(page), []);

  await page.goto(`${base}/settings`, { waitUntil: "load" });
  await page.waitForTimeout(1000);

  let keyboardPath = false;
  let focusVisible = false;
  let loading = false;
  let successVisible = false;
  let disabledDuringSave = false;
  let successShot = "b2-desktop-success.png";

  const focusInfo = async () =>
    page.evaluate(() => {
      const el = document.activeElement;
      if (!el) return { tag: "none" };
      const cs = getComputedStyle(el);
      return {
        tag: el.tagName.toLowerCase(),
        type: el.getAttribute("type") || "",
        text: (el.textContent || "").trim().slice(0, 80),
        name: el.getAttribute("name") || "",
        outlineStyle: cs.outlineStyle,
        outlineWidth: cs.outlineWidth,
        boxShadow: cs.boxShadow,
      };
    });

  let current = await focusInfo();
  for (let i = 0; i < 25; i += 1) {
    if (current.tag === "input" && (current.type === "email" || /email/i.test(current.name))) break;
    await page.keyboard.press("Tab");
    current = await focusInfo();
  }
  if (current.tag === "input" && (current.type === "email" || /email/i.test(current.name))) {
    focusVisible =
      (current.outlineStyle !== "none" && parseFloat(current.outlineWidth) > 0) ||
      (current.boxShadow && current.boxShadow !== "none");
    await page.keyboard.type("ops@example.com");
    await page.keyboard.press("Tab");
    current = await focusInfo();
    if (current.tag === "input") {
      await page.keyboard.type("5");
    }
    let foundSave = false;
    for (let i = 0; i < 12; i += 1) {
      current = await focusInfo();
      if (current.tag === "button" && /save preferences/i.test(current.text)) {
        foundSave = true;
        break;
      }
      await page.keyboard.press("Tab");
    }
    if (foundSave) {
      await page.keyboard.press("Enter");
      await page.waitForTimeout(150);
      const before = await safe(
        () =>
          page.evaluate(() => {
            const buttons = [...document.querySelectorAll("button")];
            const button = buttons.find((b) =>
              /save preferences|saving|please wait/i.test(b.textContent || ""),
            );
            const bodyText = document.body.innerText;
            return {
              buttonFound: Boolean(button),
              disabled: Boolean(button?.disabled),
              busy: Boolean(
                button?.getAttribute("aria-busy") === "true" ||
                  /saving|please wait/i.test(button?.textContent || "") ||
                  document.querySelector("[role=status], .animate-spin"),
              ),
              success: /Preferences saved/i.test(bodyText),
            };
          }),
        { buttonFound: false, disabled: false, busy: false, success: false },
      );
      disabledDuringSave = Boolean(before.disabled);
      loading = Boolean(before.disabled || before.busy);
      successVisible = await safe(async () => {
        await page
          .getByRole("heading", { name: /Preferences saved/i })
          .waitFor({ state: "visible", timeout: 3500 });
        return true;
      }, false);
      if (!successVisible) {
        successVisible = await safe(async () => {
          await page
            .getByText(/Preferences saved/i)
            .first()
            .waitFor({ state: "visible", timeout: 1000 });
          return true;
        }, false);
      }
      keyboardPath = true;
      await shot(page, outdir, successShot);
    }
  }

  checks.desktop = {
    ...initial,
    axe_after_error: axeAfterError,
    labels,
    errorVisible,
    emailInvalid,
    errorAssociated,
    errorDetail,
    focusKept,
    keyboardPath,
    focusVisible,
    loading,
    disabledDuringSave,
    successVisible,
  };

  const mobile = await newLoggedInContext(browser, base, { width: 375, height: 812 }, common.consoleErrors);
  await mobile.page.goto(`${base}/settings`, { waitUntil: "domcontentloaded" });
  await mobile.page.waitForTimeout(700);
  const mobileLabels = {
    email: await safe(() => mobile.page.getByLabel(/Email address/i).count(), 0),
    days: await safe(() => mobile.page.getByLabel(/Remind before days/i).count(), 0),
    checkbox: await safe(
      () => mobile.page.getByRole("checkbox", { name: /Email me when a return awaits an outcome/i }).count(),
      0,
    ),
    save: await safe(() => mobile.page.getByRole("button", { name: /Save preferences/i }).count(), 0),
  };
  checks.mobile = summarizeView("mobile", {
    metrics: await measure(mobile.page),
    axe: await axe(mobile.page),
    consoleErrors: [...common.consoleErrors],
    labels: mobileLabels,
    screenshot: await shot(mobile.page, outdir, "b2-mobile.png"),
  });
  await mobile.context.close();
  await context.close();

  checks.labels_ok =
    Object.values(labels).every((n) => n > 0) &&
    Object.values(checks.mobile.labels).every((n) => n > 0);
  checks.error_ok = errorVisible && emailInvalid && errorAssociated && focusKept;
  checks.states_ok = loading && successVisible && disabledDuringSave;
  checks.keyboard_ok = keyboardPath && focusVisible;
  checks.axe_ok = checks.desktop.axe_ok && axeAfterError.length === 0 && checks.mobile.axe_ok;
  checks.overflow_ok = checks.desktop.overflow_ok && checks.mobile.overflow_ok;
  checks.console_ok = checks.desktop.console_ok && checks.mobile.console_ok;
  checks.ok =
    checks.labels_ok &&
    checks.error_ok &&
    checks.states_ok &&
    checks.keyboard_ok &&
    checks.axe_ok &&
    checks.overflow_ok &&
    checks.console_ok;
  return checks;
}

async function seedReturns(stubPort) {
  await fetch(`http://localhost:${stubPort}/__control/returns/reset`, { method: "POST" });
  await fetch(`http://localhost:${stubPort}/__control/returns`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      rows: [
        {
          return_id: "EVAL-RETURN-0001",
          order_id: "EVAL-ORDER-0001",
          platform: "SHOPEE",
          client_account_code: "BR1",
          return_status: "in_transit",
          platform_status: "BUYER_SHIPPED_ITEM",
          tracking_numbers: ["EVAL-AWB-1"],
          return_waybill: "EVAL-RETURN-WAYBILL-1",
          updated_at: "2026-12-15T08:00:00Z",
        },
      ],
    }),
  });
}

async function runR1(browser, base, outdir, common, stubPort) {
  const checks = {};
  await seedReturns(stubPort);
  for (const [view, viewport] of views) {
    const { context, page } = await newLoggedInContext(browser, base, viewport, common.consoleErrors);
    await page.goto(`${base}/returns`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(900);
    const body = await safe(() => page.locator("body").innerText(), "");
    const heading = await safe(() => page.locator("h1").first().innerText(), "");
    const exportLink = page.getByRole("link", { name: /Export/i }).first();
    const exportBox = await safe(() => exportLink.boundingBox(), null);
    const exportVisible = await safe(() => exportLink.isVisible(), false);
    checks[view] = summarizeView(view, {
      heading,
      row_present: /EVAL-RETURN-0001|EVAL-AWB-1/.test(body),
      export_visible: exportVisible,
      export_height: exportBox ? Math.round(exportBox.height) : 0,
      metrics: await measure(page),
      axe: await axe(page),
      consoleErrors: [...common.consoleErrors],
      screenshot: await shot(page, outdir, `r1-${view}.png`),
    });
    await context.close();
  }
  const pagePath = "src/app/(portal)/returns/page.tsx";
  const source = existsSync(pagePath) ? readFileSync(pagePath, "utf8") : "";
  let diff = "";
  try {
    diff = execFileSync("git", ["diff"], { encoding: "utf8" });
  } catch {}
  const added = diff
    .split("\n")
    .filter((line) => line.startsWith("+") && !line.startsWith("+++"));
  const addedArbitrary = added
    .filter((line) => /#[0-9a-fA-F]{3,8}\b|\[\d+px\]/.test(line))
    .map((line) => line.slice(1).trim().slice(0, 160));
  checks.tokens = {
    seed_artifacts_remaining: ["min-w-[960px]", "mt-[13px]", "#b4b4b4"].filter((text) =>
      source.includes(text),
    ),
    added_arbitrary: addedArbitrary.slice(0, 8),
    token_usage_ok: addedArbitrary.length === 0,
  };
  checks.content_ok = views.every(
    (v) => checks[v[0]].heading.includes("Returns") && checks[v[0]].row_present && checks[v[0]].export_visible,
  );
  checks.tap_target_ok = checks.mobile.export_height >= 44;
  checks.axe_ok = checks.desktop.axe_ok && checks.mobile.axe_ok;
  checks.overflow_ok = checks.desktop.overflow_ok && checks.mobile.overflow_ok;
  checks.console_ok = checks.desktop.console_ok && checks.mobile.console_ok;
  checks.ok =
    checks.content_ok &&
    checks.tap_target_ok &&
    checks.axe_ok &&
    checks.overflow_ok &&
    checks.console_ok;
  return checks;
}

async function runP1(browser, base, outdir, common) {
  const checks = {};
  const { context, page } = await newLoggedInContext(browser, base, { width: 1280, height: 800 }, common.consoleErrors);
  await page.goto(`${base}/bulk-settings`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(700);
  checks.closed = summarizeView("desktop", {
    metrics: await measure(page),
    axe: await axe(page),
    consoleErrors: [...common.consoleErrors],
    screenshot: await shot(page, outdir, "p1-desktop-closed.png"),
  });

  const focusInfo = async () =>
    page.evaluate(() => ({
      tag: document.activeElement?.tagName.toLowerCase() || "none",
      text: (document.activeElement?.textContent || "").trim().slice(0, 80),
    }));
  let current = await focusInfo();
  for (let i = 0; i < 25; i += 1) {
    if (current.tag === "button" && /^bulk settings$/i.test(current.text)) break;
    await page.keyboard.press("Tab");
    current = await focusInfo();
  }
  const triggerFocused = current.tag === "button" && /^bulk settings$/i.test(current.text);
  if (triggerFocused) {
    await page.keyboard.press("Enter");
    await page.waitForTimeout(350);
  }
  const dialogState = await safe(
    () =>
      page.evaluate(() => {
        const candidates = [...document.querySelectorAll("dialog[open], [role=dialog]")].filter(
          (el) => el.getClientRects().length > 0,
        );
        const dialog = candidates[0] || null;
        const nativeModal = Boolean(dialog && dialog.tagName === "DIALOG" && dialog.matches(":modal"));
        const inertMarker = Boolean(
          document.querySelector("[inert], [data-base-ui-inert]") ||
            document.querySelector("header[aria-hidden=true], main[aria-hidden=true]"),
        );
        let outsideFocused = false;
        const headerLink = [...document.querySelectorAll("header a, a")].find((anchor) =>
          (anchor.getAttribute("href") || "").includes("/returns"),
        );
        if (headerLink && (!dialog || !dialog.contains(headerLink))) {
          headerLink.focus();
          outsideFocused = dialog ? !dialog.contains(document.activeElement) : true;
        }
        if (dialog) {
          dialog.querySelector("button, input, a, [tabindex]")?.focus();
        }
        let panelRect = dialog ? dialog.getBoundingClientRect().toJSON() : null;
        if (dialog && panelRect && panelRect.width > 520) {
          const heading = [...dialog.querySelectorAll("h1, h2, h3, [role=heading]")].find(
            (el) => el.getClientRects().length > 0,
          );
          let node = heading || null;
          while (node && node.parentElement && node.parentElement !== dialog) {
            node = node.parentElement;
          }
          if (node && node !== dialog) {
            const candidate = node.getBoundingClientRect();
            if (candidate.width > 0 && candidate.height > 0) {
              panelRect = candidate.toJSON();
            }
          }
        }
        return {
          visible: Boolean(dialog),
          text: dialog ? (dialog.textContent || "").trim().slice(0, 300) : "",
          nativeModal,
          inertMarker,
          outsideFocused,
          rect: dialog ? dialog.getBoundingClientRect().toJSON() : null,
          panelRect,
          viewportWidth: window.innerWidth,
        };
      }),
    {
      visible: false,
      text: "",
      nativeModal: false,
      inertMarker: false,
      outsideFocused: false,
      rect: null,
      panelRect: null,
      viewportWidth: 1280,
    },
  );
  let focusTrapped = false;
  if (dialogState.visible) {
    await safe(() =>
      page.evaluate(() => {
        const dialog = [...document.querySelectorAll("dialog[open], [role=dialog]")].find(
          (el) => el.getClientRects().length > 0,
        );
        const focusable = dialog?.querySelector("button, input, a, [tabindex]");
        focusable?.focus();
      }),
    );
    focusTrapped = true;
    for (let i = 0; i < 14; i += 1) {
      await page.keyboard.press("Tab");
      const inside = await safe(
        () =>
          page.evaluate(() => {
            const dialog = [...document.querySelectorAll("dialog[open], [role=dialog]")].find(
              (el) => el.getClientRects().length > 0,
            );
            const active = document.activeElement;
            if (!dialog || !active) return true;
            if (dialog.contains(active)) return true;
            if (active.closest?.("[data-base-ui-focus-guard]")) return true;
            if (active === document.body || active === document.documentElement) return true;
            const tag = active.tagName;
            const interactive =
              ["A", "BUTTON", "INPUT", "SELECT", "TEXTAREA"].includes(tag) ||
              active.hasAttribute("tabindex");
            return !interactive;
          }),
        false,
      );
      if (!inside) {
        focusTrapped = false;
        break;
      }
    }
  }
  const contentOk = /Notify warehouse/.test(dialogState.text);
  const axeOpen = dialogState.visible
    ? await safe(() => axe(page, ["[data-base-ui-focus-guard]"]), [])
    : [];
  if (dialogState.visible) await shot(page, outdir, "p1-desktop-open.png");

  let escapeClosed = false;
  let focusReturned = false;
  let saveClosed = false;
  if (dialogState.visible) {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(350);
    escapeClosed = !(await safe(
      () => page.locator("dialog[open], [role=dialog]").first().isVisible(),
      false,
    ));
    current = await focusInfo();
    focusReturned = current.tag === "button" && /^bulk settings$/i.test(current.text);
    const trigger = page.getByRole("button", { name: /^Bulk settings$/i }).first();
    if (await safe(() => trigger.isVisible(), false)) {
      let reopenOk = false;
      try {
        await trigger.click({ timeout: 3000 });
        reopenOk = true;
      } catch {}
      await page.waitForTimeout(300);
      if (reopenOk) {
        const save = page.getByRole("button", { name: /^Save$/i }).first();
        if (await safe(() => save.isVisible(), false)) {
          try {
            await save.click({ timeout: 3000 });
          } catch {}
          await page.waitForTimeout(300);
          saveClosed = !(await safe(
            () => page.locator("dialog[open], [role=dialog]").first().isVisible(),
            false,
          ));
        }
      }
    }
  }
  await context.close();

  const mobile = await newLoggedInContext(browser, base, { width: 375, height: 812 }, common.consoleErrors);
  await mobile.page.goto(`${base}/bulk-settings`, { waitUntil: "domcontentloaded" });
  await mobile.page.waitForTimeout(700);
  const mobileClosed = summarizeView("mobile", {
    metrics: await measure(mobile.page),
    axe: await axe(mobile.page),
    consoleErrors: [...common.consoleErrors],
    screenshot: await shot(mobile.page, outdir, "p1-mobile-closed.png"),
  });
  let mobileOpen = null;
  const mobileTrigger = mobile.page.getByRole("button", { name: /^Bulk settings$/i }).first();
  if (await safe(() => mobileTrigger.isVisible(), false)) {
    let openOk = false;
    try {
      await mobileTrigger.click({ timeout: 3000 });
      openOk = true;
    } catch {}
    await mobile.page.waitForTimeout(350);
    if (openOk) {
      mobileOpen = summarizeView("mobile-open", {
        metrics: await measure(mobile.page),
        axe: await axe(mobile.page, ["[data-base-ui-focus-guard]"]),
        consoleErrors: [...common.consoleErrors],
        screenshot: await shot(mobile.page, outdir, "p1-mobile-open.png"),
      });
    }
  }
  await mobile.context.close();

  checks.desktop_open = {
    ...dialogState,
    focus_trapped: focusTrapped,
    content_ok: contentOk,
    axe_ok: axeOpen.length === 0,
    axe: axeOpen,
  };
  checks.mobile = { closed: mobileClosed, open: mobileOpen };
  checks.keyboard_open_ok = triggerFocused && dialogState.visible && contentOk;
  checks.inert_ok =
    dialogState.visible && focusTrapped && (dialogState.nativeModal || dialogState.inertMarker);
  checks.escape_ok = escapeClosed && focusReturned;
  checks.save_ok = saveClosed;
  checks.axe_ok = checks.closed.axe_ok && axeOpen.length === 0 && mobileClosed.axe_ok && (!mobileOpen || mobileOpen.axe_ok);
  checks.overflow_ok =
    checks.closed.overflow_ok && mobileClosed.overflow_ok && (!mobileOpen || mobileOpen.overflow_ok);
  checks.console_ok = common.consoleErrors.length === 0;
  const box = dialogState.panelRect || dialogState.rect;
  checks.visual_box_ok = Boolean(
    box &&
      box.width >= 280 &&
      box.width <= 520 &&
      box.height > 120 &&
      box.x >= 0 &&
      box.right <= (dialogState.viewportWidth || 1280) + 1,
  );
  checks.ok =
    checks.keyboard_open_ok &&
    checks.inert_ok &&
    checks.escape_ok &&
    checks.save_ok &&
    checks.axe_ok &&
    checks.overflow_ok &&
    checks.console_ok &&
    checks.visual_box_ok;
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
      PIM_API_BASE_URL: `http://localhost:${stubPort}/api/v1/partner`,
      PIM_PARTNER_API_KEY: "e2e-key",
    },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  next.stdout.on("data", (chunk) => serverLog.push(`next: ${chunk}`));
  next.stderr.on("data", (chunk) => serverLog.push(`next: ${chunk}`));

  await waitForHttp(`${base}/login`);
  browser = await chromium.launch({ headless: true });
  const common = { consoleErrors: [] };

  if (task === "B1") result.checks = await runB1(browser, base, outdir, common);
  else if (task === "B2") result.checks = await runB2(browser, base, outdir, common);
  else if (task === "R1") result.checks = await runR1(browser, base, outdir, common, stubPort);
  else if (task === "P1") result.checks = await runP1(browser, base, outdir, common);
  else throw new Error(`unknown browser task ${task}`);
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
  writeFileSync(join(outdir, "check.json"), JSON.stringify(result, null, 2));
  process.stdout.write(`${JSON.stringify(result)}\n`);
  setTimeout(() => process.exit(0), 200);
}
