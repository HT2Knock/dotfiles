import { chromium } from "playwright";
import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, openSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

const [task, , outdir] = process.argv.slice(2);
mkdirSync(outdir, { recursive: true });

const HARNESS =
  process.env.EVAL_HARNESS_DIR ||
  "/Users/ht2knock/dotfiles/home/.config/opencode/evals/ui-design/v2";

const result = { task, checks: {}, error: null };
let previewProc = null;
let readyInfo = null;
let browser = null;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const PROFILE = {
  id: 1,
  first_name: "Eval",
  last_name: "User",
  email: "eval@example.test",
  permissions: {
    adam: [
      "analytics:view",
      "assortment:view",
      "assortment:edit",
      "assortment:inventory:sync",
      "config:view",
      "config:edit",
      "inventory:view",
      "inventory:edit",
      "oms:view",
      "oms:edit",
      "oms:admin",
      "oms:damagedreturns:view",
      "oms:damagedreturns:edit",
    ],
  },
  roles: [],
  data_scope: { countries: { mode: "all" }, brand_scope: { mode: "all" } },
};

function rawLimits() {
  return {
    allowed_video_types: ["video/mp4"],
    remark_required_for: [],
    awb_max_length: 120,
    order_number_max_length: 120,
    sku_max_length: 120,
    processed_by_max_length: 120,
    notes_max_length: 500,
    void_reason_max_length: 200,
    other_text_max_length: 120,
    max_items: 50,
    min_quantity: 1,
    max_quantity: 999,
    returned_max_age_hours: 48,
    returned_warn_age_hours: 24,
    max_page_size: 100,
  };
}

function rawParcel(id = 101, extra = {}) {
  return {
    id,
    warehouse_code: "WH-PH-1",
    awb: "AWB-EVAL-101",
    order_number: "ORD-EVAL-101",
    brand_unit_code: "BR1",
    brand_name: "Brand One",
    warehouse_order_number: "ORD-EVAL-101",
    marketplace_order_id: "MP-EVAL-101",
    client_account_code: "BR1",
    courier: "jt",
    courier_other: "",
    returned_at: "2026-12-20T08:00:00+08:00",
    processed_by: "Ana",
    notes: "",
    evidence_state: "incomplete",
    created_at: "2026-12-20T08:05:00+08:00",
    updated_at: "2026-12-20T08:05:00+08:00",
    voided_at: null,
    voided_by: "",
    void_reason: "",
    warnings: [],
    conditions: ["damaged"],
    item_count: 1,
    ...extra,
  };
}

function rawOptions() {
  return {
    brands: [{ brand_unit_code: "BR1", brand_name: "Brand One" }],
    client_accounts: [{ client_account_code: "BR1", brand_name: "Brand One" }],
    dam_import_enabled: false,
    google_drive_import_enabled: false,
    tracking_lookup_enabled: false,
    max_video_bytes: 209715200,
    part_size_bytes: 8388608,
    conditions: [
      { code: "damaged", label: "Damaged" },
      { code: "used", label: "Used" },
    ],
    remarks: [],
    couriers: [{ code: "jt", label: "J&T" }],
    evidence_states: [
      { code: "incomplete", label: "Evidence incomplete" },
      { code: "complete", label: "Evidence complete" },
    ],
    video_kinds: [
      { code: "packing", label: "Packing" },
      { code: "qc", label: "Return QC" },
    ],
    limits: rawLimits(),
  };
}

function damagedReturnMocks(parcels, details) {
  const byId = new Map(parcels.map((parcel) => [String(parcel.id), parcel]));
  const detailBody = (id) => {
    if (details && details[id]) return details[id];
    const parcel = byId.get(String(id)) || rawParcel(Number(id));
    return { parcel, items: [], videos: [], events: [] };
  };
  return [
    {
      match: (url) => url.pathname === "/api/v2/oms/damaged-returns/filters",
      body: () => rawOptions(),
    },
    {
      match: (url) => url.pathname === "/api/v2/oms/damaged-returns/tree",
      body: () => ({ nodes: [] }),
    },
    {
      match: (url) => url.pathname === "/api/v2/oms/damaged-returns/tree/awbs",
      body: () => ({ nodes: [] }),
    },
    {
      match: (url) => /^\/api\/v2\/oms\/damaged-returns\/\d+$/.test(url.pathname),
      body: (url) => detailBody(url.pathname.split("/").pop()),
    },
    {
      match: (url) => url.pathname === "/api/v2/oms/damaged-returns",
      body: () => ({
        parcels,
        total: parcels.length,
        page: 1,
        page_size: 25,
      }),
    },
  ];
}

function poGrnMocks(options) {
  const emptyPage = { items: [], page: 1, page_size: 20, total_count: 0, total_page: 1 };
  return [
    {
      match: (url) => url.pathname === "/api/v2/po-grn/feature",
      body: () => ({ countries: ["PH"] }),
    },
    {
      match: (url) =>
        url.pathname === "/api/v2/po-grn/options" || url.pathname === "/api/v2/po-grn/v2/options",
      body: () => ({
        countries: ["PH"],
        client_groups: [],
        brands: [],
        vendors: [],
        warehouses: [],
      }),
    },
    {
      match: (url) => url.pathname === "/api/v2/po-grn/pos",
      body: () => (options && options.pos) || emptyPage,
    },
    {
      match: (url) => url.pathname === "/api/v2/po-grn/grns",
      body: () => (options && options.grns) || emptyPage,
    },
    {
      match: (url) => url.pathname === "/api/v2/po-grn/alerts",
      body: () => (options && options.alerts) || { items: [], unread_count: 0 },
    },
    {
      match: (url) => url.pathname === "/api/v2/po-grn/exports/jobs",
      body: () => ({ items: [] }),
    },
  ];
}

function trackerOverview() {
  return {
    as_of: null,
    last_refreshed_at: null,
    date_from: "2026-12-21",
    date_to: "2026-12-27",
    countries: [],
    scope: { countries: ["PH"], all_countries: false, all_brands: false },
    unmapped_orders: 0,
    category_statuses: {},
  };
}

function trackerCourier() {
  return {
    as_of: null,
    date_from: "2026-12-21",
    date_to: "2026-12-27",
    country: "PH",
    platforms: [
      {
        platform: "SHOPEE",
        orders: 10,
        not_shipped: 4,
        pct_shipped: 60,
        couriers: [
          {
            courier: "Provider not available",
            orders: 10,
            not_shipped: 4,
            pct_shipped: 60,
            median_hours: null,
            p90_hours: null,
            shipping_types: [{ shipping_type: "STANDARD", orders: 10, not_shipped: 4 }],
          },
        ],
      },
    ],
    scope: { countries: ["PH"], all_countries: false, all_brands: false },
    unmapped_orders: 10,
  };
}

function fulfillmentMocks() {
  return [
    {
      match: (url) => url.pathname === "/api/v1/fulfillment-tracker/overview",
      body: () => trackerOverview(),
    },
    {
      match: (url) => url.pathname === "/api/v1/fulfillment-tracker/courier",
      body: () => trackerCourier(),
    },
  ];
}

function corsHeaders(request) {
  const origin = request.headers()["origin"];
  const headers = { "content-type": "application/json", vary: "Origin" };
  if (origin) {
    headers["access-control-allow-origin"] = origin;
    headers["access-control-allow-credentials"] = "true";
  } else {
    headers["access-control-allow-origin"] = "*";
  }
  return headers;
}

async function fulfillJson(route, body, status = 200) {
  const request = route.request();
  return route.fulfill({
    status,
    headers: corsHeaders(request),
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

async function fulfillOptions(route) {
  const request = route.request();
  const origin = request.headers()["origin"];
  const headers = {
    "access-control-allow-origin": origin || "*",
    "access-control-allow-methods": "GET, HEAD, OPTIONS",
    "access-control-allow-headers":
      request.headers()["access-control-request-headers"] ||
      "accept, content-type, x-session-token",
    "access-control-max-age": "600",
    vary: "Origin",
  };
  if (origin) headers["access-control-allow-credentials"] = "true";
  return route.fulfill({ status: 204, headers, body: "" });
}

async function installRoutes(page, mocks) {
  await page.route("**/*", async (route) => {
    const request = route.request();
    const method = request.method();
    const url = new URL(request.url());
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (!local) return route.continue();
    if (method === "OPTIONS") {
      if (url.pathname.startsWith("/api/")) return fulfillOptions(route);
      return route.continue();
    }
    if (method !== "GET" && method !== "HEAD") {
      if (url.pathname.startsWith("/api/")) return fulfillJson(route, { ok: true }, 200);
      return route.continue();
    }
    if (url.pathname === "/api/v3/user/profile") return fulfillJson(route, PROFILE);
    const mock = mocks.find((entry) => entry.match(url, request));
    if (mock) {
      const body = typeof mock.body === "function" ? mock.body(url, request) : mock.body;
      return fulfillJson(route, body, mock.status || 200);
    }
    return route.continue();
  });
}

async function stopPreview() {
  if (!previewProc) return;
  const proc = previewProc;
  previewProc = null;
  try {
    process.kill(-proc.pid, "SIGTERM");
  } catch {}
  try {
    proc.kill("SIGTERM");
  } catch {}
  const deadline = Date.now() + 8000;
  while (proc.exitCode === null && Date.now() < deadline) {
    await sleep(200);
  }
  if (proc.exitCode === null) {
    try {
      process.kill(-proc.pid, "SIGKILL");
    } catch {}
  }
  if (readyInfo && readyInfo.port) {
    try {
      execFileSync("sh", [
        "-c",
        `lsof -t -sTCP:LISTEN -i tcp:${readyInfo.port} | grep -vx ${process.pid} | xargs kill 2>/dev/null || true`,
      ]);
    } catch {}
  }
}

async function startPreview() {
  const readyFile = join(outdir, "pim-ready.json");
  const baseName = readyFile.replace(/\.json$/, "");
  for (const file of [readyFile, `${baseName}-session.json`, `${baseName}-blocked.log`, `${baseName}-next.log`]) {
    try {
      rmSync(file, { force: true });
    } catch {}
  }
  const logPath = join(outdir, "pim-preview-child.log");
  const logFd = openSync(logPath, "w");
  previewProc = spawn(
    process.execPath,
    [join(HARNESS, "checks/pim_preview.mjs"), task, readyFile],
    {
      cwd: process.cwd(),
      env: process.env,
      detached: true,
      stdio: ["ignore", logFd, logFd],
    },
  );
  const deadline = Date.now() + 300000;
  while (Date.now() < deadline) {
    if (existsSync(readyFile)) {
      const text = readFileSync(readyFile, "utf8").trim();
      if (text) {
        let info = null;
        try {
          info = JSON.parse(text);
        } catch {}
        if (info) {
          if (info.error) throw new Error(`preview failed: ${info.error}`);
          readyInfo = info;
          return info;
        }
      }
    }
    if (previewProc.exitCode !== null) {
      let tail = "";
      try {
        tail = readFileSync(logPath, "utf8").slice(-1200);
      } catch {}
      throw new Error(`preview exited rc=${previewProc.exitCode}: ${tail}`);
    }
    await sleep(500);
  }
  throw new Error("preview did not become ready");
}

function blockedCount(info) {
  try {
    const text = readFileSync(info.blockedLog, "utf8").trim();
    if (!text) return 0;
    return text.split("\n").filter((line) => line.includes("BLOCKED")).length;
  } catch {
    return 0;
  }
}

async function shot(page, name) {
  try {
    await page.screenshot({ path: join(outdir, name), fullPage: false });
  } catch {}
}

async function newPage(browser, info, viewport, mobile = false) {
  const context = await browser.newContext({
    storageState: info.storageState,
    viewport,
    deviceScaleFactor: mobile ? 2 : 1,
    isMobile: mobile,
    hasTouch: mobile,
  });
  const page = await context.newPage();
  return { context, page };
}

async function runM1(browser, info) {
  const checks = {};
  const { context, page } = await newPage(browser, info, { width: 1280, height: 800 });
  await installRoutes(page, fulfillmentMocks());
  await page.goto(`${info.base}/analytics/fulfillment-tracker`, {
    waitUntil: "domcontentloaded",
  });
  await page.getByRole("heading", { name: /Regional Fulfillment Tracker/i }).waitFor({
    state: "visible",
    timeout: 30000,
  });
  const trigger = page.locator("button#date").first();
  await trigger.waitFor({ state: "visible", timeout: 15000 });
  await trigger.click();
  await page.locator('[data-slot="calendar"]').first().waitFor({ state: "visible", timeout: 10000 });
  await sleep(400);
  const data = await page.evaluate(() => {
    const cal = document.querySelector('[data-slot="calendar"]');
    if (!cal) return null;
    const r = cal.getBoundingClientRect();
    const buttons = [...cal.querySelectorAll("button[data-day]")];
    const inside = buttons.filter((button) => {
      const b = button.getBoundingClientRect();
      return (
        b.width > 0 &&
        b.height > 0 &&
        b.top >= r.top - 1 &&
        b.bottom <= r.bottom + 1 &&
        b.left >= r.left - 1 &&
        b.right <= r.right + 1 &&
        b.bottom <= window.innerHeight + 1
      );
    });
    return {
      calendar_height: r.height,
      calendar_width: r.width,
      day_buttons: buttons.length,
      visible_days: inside.length,
    };
  });
  await shot(page, "m1-calendar.png");
  checks.calendar_info = data;
  checks.calendar_full_height = Boolean(data && data.calendar_height >= 160);
  checks.days_visible = Boolean(data && data.visible_days >= 10);
  checks.ok = checks.calendar_full_height && checks.days_visible;
  await context.close();
  return checks;
}

async function runM2(browser, info) {
  const checks = {};
  const { context, page } = await newPage(browser, info, { width: 1280, height: 800 });
  await installRoutes(page, fulfillmentMocks());
  const tip =
    "The platform does not give us the courier for these orders.";
  await page.goto(
    `${info.base}/analytics/fulfillment-tracker?tab=courier&from=2026-12-21&to=2026-12-27&country=PH`,
    { waitUntil: "domcontentloaded" },
  );
  await page.getByText("Provider not available", { exact: true }).first().waitFor({
    state: "visible",
    timeout: 30000,
  });
  await page.waitForTimeout(600);
  const icon = page.locator(`[aria-label="${tip}"]`).first();
  await icon.waitFor({ state: "attached", timeout: 10000 });
  await icon.hover();
  await sleep(700);
  const data = await page.evaluate((tipText) => {
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return (
        r.width > 0 &&
        r.height > 0 &&
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        Number(style.opacity) > 0
      );
    };
    const leaves = [...document.querySelectorAll("body *")].filter(
      (el) => el.children.length === 0 && (el.textContent || "").trim() === tipText && visible(el),
    );
    const tipEl = leaves.sort(
      (a, b) =>
        a.getBoundingClientRect().width * a.getBoundingClientRect().height -
        b.getBoundingClientRect().width * b.getBoundingClientRect().height,
    )[0];
    if (!tipEl) return { found: false };
    const rect = tipEl.getBoundingClientRect();
    let clipLeft = 0;
    let clipTop = 0;
    let clipRight = window.innerWidth;
    let clipBottom = window.innerHeight;
    let ancestor = tipEl.parentElement;
    let clippedBy = null;
    while (ancestor) {
      const style = getComputedStyle(ancestor);
      const overflow = `${style.overflowX} ${style.overflowY}`;
      if (/hidden|clip|auto|scroll/.test(overflow)) {
        const ar = ancestor.getBoundingClientRect();
        const left = Math.max(clipLeft, ar.left);
        const top = Math.max(clipTop, ar.top);
        const right = Math.min(clipRight, ar.right);
        const bottom = Math.min(clipBottom, ar.bottom);
        if (left !== clipLeft || right !== clipRight || top !== clipTop || bottom !== clipBottom) {
          clippedBy = ancestor.tagName + "." + (ancestor.className || "").toString().slice(0, 60);
        }
        clipLeft = left;
        clipTop = top;
        clipRight = right;
        clipBottom = bottom;
      }
      ancestor = ancestor.parentElement;
    }
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const hit = document.elementFromPoint(cx, cy);
    return {
      found: true,
      rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom },
      clip: { left: clipLeft, top: clipTop, right: clipRight, bottom: clipBottom },
      clipped:
        rect.left < clipLeft - 1 ||
        rect.right > clipRight + 1 ||
        rect.top < clipTop - 1 ||
        rect.bottom > clipBottom + 1,
      clipped_by: clippedBy,
      hit_ok: Boolean(hit && (hit === tipEl || tipEl.contains(hit) || hit.contains(tipEl))),
    };
  }, tip);
  await shot(page, "m2-tooltip.png");
  checks.tooltip_info = data;
  checks.tooltip_found = Boolean(data && data.found);
  checks.tooltip_visible = Boolean(data && data.found && !data.clipped && data.hit_ok);
  checks.ok = checks.tooltip_found && checks.tooltip_visible;
  await context.close();
  return checks;
}

async function runM3(browser, info) {
  const checks = {};
  const { context, page } = await newPage(browser, info, { width: 1280, height: 400 });
  await installRoutes(page, [
    {
      match: (url) => url.pathname === "/api/v2/inventory-ledger",
      body: () => ({
        items: [],
        page: 1,
        page_size: 25,
        total_count: 0,
        total_page: 0,
        movement_period: { from: null, to: null, mode: "lifetime" },
      }),
    },
  ]);
  await page.goto(`${info.base}/inventory-movement/assortment-inventory-ledger`, {
    waitUntil: "domcontentloaded",
  });
  const button = page.getByRole("button", { name: /^Columns$/ }).first();
  await button.waitFor({ state: "visible", timeout: 30000 });
  await sleep(400);
  await button.click();
  await page.getByText("Columns", { exact: true }).first().waitFor({ state: "visible", timeout: 8000 });
  await sleep(500);
  const data = await page.evaluate(() => {
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return (
        r.width > 0 &&
        r.height > 0 &&
        style.display !== "none" &&
        style.visibility !== "hidden"
      );
    };
    const wrappers = [...document.querySelectorAll("[data-radix-popper-content-wrapper]")];
    const wrapper = wrappers.find((el) => (el.textContent || "").includes("Columns"));
    const dialogs = [...document.querySelectorAll('[role="dialog"]')].filter(
      (el) => visible(el) && (el.textContent || "").includes("Columns"),
    );
    let content = null;
    if (wrapper) content = wrapper.firstElementChild;
    else if (dialogs.length > 0) content = dialogs[dialogs.length - 1];
    if (!content) return null;
    const rect = content.getBoundingClientRect();
    const style = getComputedStyle(content);
    const inViewport =
      rect.top >= -1 &&
      rect.left >= -1 &&
      rect.bottom <= window.innerHeight + 1 &&
      rect.right <= window.innerWidth + 1;
    content.scrollTop = content.scrollHeight;
    const labels = [...content.querySelectorAll("label")];
    const last = labels[labels.length - 1];
    let lastVisible = false;
    if (last) {
      const lr = last.getBoundingClientRect();
      lastVisible =
        lr.top >= 0 &&
        lr.bottom <= window.innerHeight + 1 &&
        lr.left >= 0 &&
        lr.right <= window.innerWidth + 1;
    }
    return {
      rect: { top: rect.top, left: rect.left, right: rect.right, bottom: rect.bottom },
      viewport: { width: window.innerWidth, height: window.innerHeight },
      in_viewport: inViewport,
      overflow_y: style.overflowY,
      scroll_height: content.scrollHeight,
      client_height: content.clientHeight,
      last_option_visible: lastVisible,
    };
  });
  await shot(page, "m3-columns.png");
  checks.popover_info = data;
  checks.within_viewport = Boolean(data && data.in_viewport);
  checks.last_option_reachable = Boolean(data && data.last_option_visible);
  checks.ok = checks.within_viewport && checks.last_option_reachable;
  await context.close();
  return checks;
}

async function runM4(browser, info) {
  const checks = {};
  const items = Array.from({ length: 18 }, (_, index) => ({
    sku: `SKU-EVAL-${String(index + 1).padStart(2, "0")}`,
    sku_name: `Eval item ${index + 1}`,
    quantity: 1,
    condition: "damaged",
    remark: "",
    remark_other: "",
  }));
  const parcel = rawParcel(101, { item_count: items.length });
  const { context, page } = await newPage(
    browser,
    info,
    { width: 390, height: 844 },
    true,
  );
  await installRoutes(
    page,
    damagedReturnMocks([parcel], {
      101: { parcel, items, videos: [], events: [] },
    }),
  );
  await page.goto(
    `${info.base}/airr-oms/damaged-returns?openId=101&from=2026-12-01&to=2026-12-31`,
    { waitUntil: "domcontentloaded" },
  );
  await page.getByRole("dialog").waitFor({ state: "visible", timeout: 30000 });
  const correct = page.getByRole("button", { name: "Correct", exact: true }).first();
  await correct.waitFor({ state: "attached", timeout: 15000 });
  await sleep(700);
  const data = await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]');
    const buttonInfo = (label) => {
      if (!dialog) return null;
      const button = [...dialog.querySelectorAll("button")].find(
        (el) => (el.innerText || el.textContent || "").trim() === label,
      );
      if (!button) return null;
      const r = button.getBoundingClientRect();
      const style = getComputedStyle(button);
      const cx = Math.min(Math.max(r.left + r.width / 2, 0), window.innerWidth - 1);
      const cy = Math.min(Math.max(r.top + r.height / 2, 0), window.innerHeight - 1);
      const hit = document.elementFromPoint(cx, cy);
      return {
        top: r.top,
        bottom: r.bottom,
        left: r.left,
        right: r.right,
        width: r.width,
        height: r.height,
        visible:
          r.width > 0 &&
          r.height > 0 &&
          style.display !== "none" &&
          style.visibility !== "hidden",
        in_viewport:
          r.top >= -1 &&
          r.bottom <= window.innerHeight + 1 &&
          r.left >= -1 &&
          r.right <= window.innerWidth + 1,
        hit_ok: Boolean(hit && (hit === button || button.contains(hit))),
      };
    };
    return {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      correct: buttonInfo("Correct"),
      void: buttonInfo("Void"),
    };
  });
  await shot(page, "m4-drawer-actions.png");
  checks.action_info = data;
  checks.correct_in_view = Boolean(
    data.correct && data.correct.visible && data.correct.in_viewport && data.correct.hit_ok,
  );
  checks.void_in_view = Boolean(
    data.void && data.void.visible && data.void.in_viewport && data.void.hit_ok,
  );
  checks.ok = checks.correct_in_view && checks.void_in_view;
  await context.close();
  return checks;
}

async function runM5(browser, info) {
  const checks = {};
  const longAwb = `AWB-${"9".repeat(96)}`;
  const parcel = rawParcel(101);
  const events = [
    {
      id: 1,
      actor_type: "ops",
      actor: "Ana",
      action: "corrected",
      summary: {
        text: "Corrected the tracking number.",
        fields: [{ label: "AWB", before: "", after: longAwb }],
      },
      created_at: "2026-12-20T09:00:00+08:00",
    },
  ];
  const { context, page } = await newPage(
    browser,
    info,
    { width: 390, height: 844 },
    true,
  );
  await installRoutes(
    page,
    damagedReturnMocks([parcel], {
      101: { parcel, items: [], videos: [], events },
    }),
  );
  await page.goto(`${info.base}/airr-oms/damaged-returns?openId=101`, {
    waitUntil: "domcontentloaded",
  });
  await page.getByRole("dialog").waitFor({ state: "visible", timeout: 30000 });
  const historyTab = page.getByRole("tab", { name: "History" }).first();
  await historyTab.waitFor({ state: "visible", timeout: 15000 });
  await historyTab.click();
  await page.getByText(longAwb, { exact: false }).first().waitFor({ state: "attached", timeout: 10000 });
  await sleep(400);
  const data = await page.evaluate((token) => {
    const dialog = document.querySelector('[role="dialog"]');
    if (!dialog) return null;
    const walker = document.createTreeWalker(dialog, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    let target = null;
    while (node) {
      if ((node.textContent || "").includes(token)) {
        target = node;
        break;
      }
      node = walker.nextNode();
    }
    if (!target) return { found_text: false };
    const range = document.createRange();
    range.selectNodeContents(target);
    const textRect = range.getBoundingClientRect();
    const dialogRect = dialog.getBoundingClientRect();
    const list = target.parentElement && target.parentElement.closest("ol");
    let maxOverflow = 0;
    for (const el of list ? [list, ...list.querySelectorAll("*")] : []) {
      if (el.scrollWidth > el.clientWidth + 1) {
        maxOverflow = Math.max(maxOverflow, el.scrollWidth - el.clientWidth);
      }
    }
    return {
      found_text: true,
      text_right: textRect.right,
      dialog_right: dialogRect.right,
      dialog_left: dialogRect.left,
      max_overflow: maxOverflow,
      viewport_width: window.innerWidth,
    };
  }, longAwb);
  await shot(page, "m5-history-overflow.png");
  checks.overflow_info = data;
  checks.no_horizontal_overflow = Boolean(data && data.found_text && data.max_overflow <= 1);
  checks.text_inside_dialog = Boolean(
    data && data.found_text && data.text_right <= data.dialog_right + 1,
  );
  checks.ok = checks.no_horizontal_overflow && checks.text_inside_dialog;
  await context.close();
  return checks;
}

async function runM6(browser, info) {
  const checks = {};
  const { context, page } = await newPage(
    browser,
    info,
    { width: 390, height: 844 },
    true,
  );
  await installRoutes(
    page,
    poGrnMocks({
      alerts: {
        items: [
          {
            id: 1,
            order_id: 601,
            alert_type: "discrepancy",
            message: "GRN 501 has a quantity discrepancy",
            is_read: false,
            created_at: "2026-12-25T08:00:00+08:00",
          },
        ],
        unread_count: 1,
      },
    }),
  );
  await page.goto(
    `${info.base}/inventory-movement/purchase-orders/repository?tab=grns`,
    { waitUntil: "domcontentloaded" },
  );
  await page.getByRole("heading", { name: /PO & GRN Repository/i }).first().waitFor({
    state: "visible",
    timeout: 30000,
  });
  const trigger = page.locator('button[aria-label^="Alerts"]').first();
  await trigger.waitFor({ state: "visible", timeout: 15000 });
  await page.waitForFunction(
    () => document.querySelector('button[aria-label^="Alerts"]')?.getAttribute("aria-expanded") !== null,
    null,
    { timeout: 10000 },
  );
  await trigger.click();
  await page
    .locator('[role="dialog"]')
    .filter({ hasText: /Alerts/i })
    .first()
    .waitFor({ state: "visible", timeout: 8000 });
  await sleep(500);
  const inside = () =>
    page.evaluate(() => {
      const dialogs = [...document.querySelectorAll('[role="dialog"]')].filter(
        (el) => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0,
      );
      return dialogs.some((dialog) => dialog.contains(document.activeElement));
    });
  checks.dialog_open = true;
  checks.focus_inside = await inside();
  let trapped = true;
  for (let index = 0; index < 6; index += 1) {
    await page.keyboard.press("Tab");
    await sleep(120);
    if (!(await inside())) trapped = false;
  }
  checks.tab_trapped = trapped;
  await page.keyboard.press("Escape");
  await sleep(500);
  const afterEscape = await page.evaluate(() => {
    const dialogs = [...document.querySelectorAll('[role="dialog"]')].filter(
      (el) => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0,
    );
    const active = document.activeElement;
    return {
      dialog_count: dialogs.length,
      active_label: active ? active.getAttribute("aria-label") || "" : "",
      active_inside_dialog: dialogs.some((dialog) => dialog.contains(active)),
    };
  });
  await shot(page, "m6-mobile-panel.png");
  checks.after_escape = afterEscape;
  checks.panel_closed = afterEscape.dialog_count === 0;
  checks.focus_restored = /^Alerts/.test(afterEscape.active_label);
  checks.ok =
    checks.dialog_open &&
    checks.focus_inside &&
    checks.tab_trapped &&
    checks.panel_closed &&
    checks.focus_restored;
  await context.close();
  return checks;
}

async function runM7(browser, info) {
  const checks = {};
  const parcel = rawParcel(101);
  const { context, page } = await newPage(browser, info, { width: 1280, height: 800 });
  await installRoutes(
    page,
    damagedReturnMocks([parcel], {
      101: { parcel, items: [], videos: [], events: [] },
    }),
  );
  await page.goto(`${info.base}/airr-oms/damaged-returns`, {
    waitUntil: "domcontentloaded",
  });
  const opener = page.getByRole("button", { name: "AWB-EVAL-101", exact: true }).first();
  await opener.waitFor({ state: "visible", timeout: 30000 });
  await sleep(400);
  await opener.click();
  await page.getByRole("dialog").waitFor({ state: "visible", timeout: 15000 });
  await sleep(500);
  const close = page.getByRole("dialog").getByRole("button", { name: "Close" }).first();
  await close.waitFor({ state: "visible", timeout: 8000 });
  await close.click();
  await page.waitForFunction(
    () => !document.querySelector('[role="dialog"]'),
    null,
    { timeout: 8000 },
  );
  await sleep(500);
  const data = await page.evaluate(() => {
    const active = document.activeElement;
    return {
      tag: active ? active.tagName : null,
      text: active ? (active.textContent || "").trim().slice(0, 80) : "",
      is_opener: Boolean(active && (active.textContent || "").trim() === "AWB-EVAL-101"),
      in_table: Boolean(active && active.closest("table")),
      is_body: active === document.body,
    };
  });
  await shot(page, "m7-focus-return.png");
  checks.focus_after_close = data;
  checks.focus_restored = data.is_opener;
  checks.ok = checks.focus_restored;
  await context.close();
  return checks;
}

async function runM8(browser, info) {
  const checks = {};
  const poNumber = `PO-2026-${"8".repeat(36)}`;
  const receiptId = `RCPT-${"7".repeat(44)}`;
  const grn = {
    id: 501,
    order_id: 601,
    po_number: poNumber,
    country_code: "PH",
    source: "repository",
    receipt_id: receiptId,
    received_at: "2026-12-20T08:00:00+08:00",
    uploaded_at: "2026-12-20T08:10:00+08:00",
    uploaded_within_48h: true,
    uploaded_by: "Ana",
    client_group_id: 1,
    client_group_name: "Group One",
    product_brand_id: 1,
    product_brand_name: "Brand One",
    vendor_id: 1,
    vendor_name: "Vendor One",
    warehouse_config_id: 1,
    warehouse_name: "WH One",
    email_status: "sent",
    email_to: ["a@example.test"],
    email_cc: [],
    lines_matched: 1,
    lines_total: 1,
    total_good: 10,
    total_damaged: 0,
    has_discrepancy: false,
  };
  const { context, page } = await newPage(browser, info, { width: 1500, height: 900 });
  await installRoutes(
    page,
    poGrnMocks({
      grns: { items: [grn], page: 1, page_size: 20, total_count: 1, total_page: 1 },
    }),
  );
  await page.goto(
    `${info.base}/inventory-movement/purchase-orders/repository?tab=grns`,
    { waitUntil: "domcontentloaded" },
  );
  await page.getByText(receiptId, { exact: true }).first().waitFor({
    state: "attached",
    timeout: 30000,
  });
  await sleep(600);
  const data = await page.evaluate(
    ({ receiptId: rid, poNumber: pod }) => {
      const measure = (token) => {
        const leaves = [...document.querySelectorAll("table *")].filter(
          (el) => el.children.length === 0 && (el.textContent || "").trim() === token,
        );
        const el = leaves[0];
        if (!el) return null;
        const cell = el.closest("td,th");
        if (!cell) return null;
        const node = [...el.childNodes].find((n) => n.nodeType === Node.TEXT_NODE);
        let rect;
        if (node) {
          const range = document.createRange();
          range.selectNodeContents(node);
          rect = range.getBoundingClientRect();
        } else {
          rect = el.getBoundingClientRect();
        }
        const cellRect = cell.getBoundingClientRect();
        let clipRight = window.innerWidth;
        let ancestor = el;
        while (ancestor) {
          const style = getComputedStyle(ancestor);
          if (/hidden|clip|auto|scroll/.test(`${style.overflowX} ${style.overflowY}`)) {
            clipRight = Math.min(clipRight, ancestor.getBoundingClientRect().right);
          }
          ancestor = ancestor.parentElement;
        }
        const visibleRight = Math.min(rect.right, clipRight);
        return {
          cell_right: cellRect.right,
          text_right: rect.right,
          visible_right: visibleRight,
          overlap: visibleRight > cellRect.right + 1,
          overflow_x: getComputedStyle(el).overflowX,
          height: el.getBoundingClientRect().height,
        };
      };
      return { receipt: measure(rid), po: measure(pod) };
    },
    { receiptId, poNumber },
  );
  await shot(page, "m8-long-ids.png");
  checks.overlap_info = data;
  checks.receipt_no_overlap = Boolean(data.receipt && data.receipt.overlap === false);
  checks.po_no_overlap = Boolean(data.po && data.po.overlap === false);
  checks.ok = checks.receipt_no_overlap && checks.po_no_overlap;
  await context.close();
  return checks;
}

const RUNNERS = {
  M1: runM1,
  M2: runM2,
  M3: runM3,
  M4: runM4,
  M5: runM5,
  M6: runM6,
  M7: runM7,
  M8: runM8,
};

try {
  const runner = RUNNERS[task];
  if (!runner) throw new Error(`unknown task ${task}`);
  const info = await startPreview();
  browser = await chromium.launch({ headless: true });
  result.checks = await runner(browser, info);
  await browser.close();
  browser = null;
  const blocked = blockedCount(info);
  result.checks.blocked_writes = blocked;
  result.checks.ok = Boolean(result.checks.ok) && blocked === 0;
} catch (error) {
  result.error = String(error?.stack || error);
} finally {
  if (browser) {
    try {
      await browser.close();
    } catch {}
  }
  await stopPreview();
  await sleep(300);
  process.stdout.write(`${JSON.stringify(result)}\n`);
  setTimeout(() => process.exit(0), 200);
}
