import { chromium } from "playwright";
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:net";
import { mkdirSync } from "node:fs";

const outdir = process.argv[2];
mkdirSync(outdir, { recursive: true });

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
  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(url, { redirect: "manual" });
      if (response.status < 500) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error(`timeout ${url}`);
}
function stopProcess(proc) {
  if (!proc) return;
  try { process.kill(-proc.pid, "SIGTERM"); } catch {}
}
const DAY = "2026-12-15";
function awaitingRow(suffix, overrides = {}) {
  return {
    return_id: `RET-${suffix}`,
    order_id: `ORD-${suffix}`,
    platform: "SHOPEE",
    client_account_code: "BR1",
    return_status: "in_transit",
    platform_status: "BUYER_SHIPPED_ITEM",
    tracking_numbers: [`AWB-${suffix}`],
    return_waybill: `RETURN-WAYBILL-${suffix}`,
    updated_at: `${DAY}T08:00:00Z`,
    ...overrides,
  };
}
async function post(url, body) {
  await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}
async function login(browser, base, viewport) {
  const mobile = viewport.width < 500;
  const context = await browser.newContext({ viewport, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
  const page = await context.newPage();
  await page.goto(`${base}/login`, { waitUntil: "load" });
  await page.getByLabel("Username").fill("airspeed");
  await page.getByLabel("Password", { exact: true }).fill("airspeed-dev");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 30000 });
  return { context, page };
}

const stubPort = await freePort();
const port = await freePort();
const base = `http://localhost:${port}`;
const stubBase = `http://localhost:${stubPort}`;
const stub = spawn(process.execPath, ["e2e/stub-pim.mjs"], {
  env: { ...process.env, STUB_PIM_PORT: String(stubPort) },
  stdio: "ignore",
  detached: true,
});
const next = spawn("npx", ["next", "dev", "-p", String(port)], {
  env: { ...process.env, AUTH_URL: base, AUTH_TRUST_HOST: "true", PIM_API_BASE_URL: `${stubBase}/api/v1/partner`, PIM_PARTNER_API_KEY: "e2e-key" },
  stdio: "ignore",
  detached: true,
});
let browser;
try {
  await waitForHttp(`${base}/login`);
  browser = await chromium.launch({ headless: true });

  await post(`${stubBase}/__control/returns/reset`, {});
  await post(`${stubBase}/__control/returns`, {
    rows: [
      awaitingRow("PENDING", { return_status: "pending_refund", platform_status: "REFUND_PENDING", updated_at: `${DAY}T10:00:00Z` }),
      awaitingRow("STATUS", { platform_status: "BUYER_SHIPPED_ITEM", updated_at: `${DAY}T09:00:00Z` }),
    ],
  });
  {
    const { context, page } = await login(browser, base, { width: 1440, height: 900 });
    await page.goto(`${base}/returns`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${outdir}/returns-desktop.png`, fullPage: false });
    await context.close();
  }

  for (const [name, viewport] of [["phone-390", { width: 390, height: 844 }], ["phone-320", { width: 320, height: 568 }]]) {
    await post(`${stubBase}/__control/returns/reset`, {});
    const rows = Array.from({ length: 30 }, (_, index) =>
      awaitingRow(String(index + 1).padStart(2, "0"), {
        tracking_numbers: [`AWB-BAR-${index + 1}`],
        updated_at: new Date(Date.UTC(2026, 11, 1, 0, index)).toISOString(),
      }),
    );
    await post(`${stubBase}/__control/returns`, { rows });
    const { context, page } = await login(browser, base, viewport);
    await page.goto(`${base}/returns`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(900);
    await page.getByLabel("Select return AWB-BAR-30", { exact: true }).check();
    await page.waitForTimeout(300);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${outdir}/returns-${name}.png`, fullPage: false });
    await context.close();
  }

  {
    const { context, page } = await login(browser, base, { width: 1280, height: 800 });
    await page.goto(`${base}/damaged-returns/new`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(700);
    const brand = page.getByLabel(/^Brand/).first();
    await brand.click();
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${outdir}/log-form-brand-picker.png`, fullPage: false });
    await context.close();
  }
} finally {
  try { await browser?.close(); } catch {}
  stopProcess(next);
  stopProcess(stub);
  await new Promise((resolve) => setTimeout(resolve, 300));
  try {
    execFileSync("sh", ["-c", `lsof -ti tcp:${port} tcp:${stubPort} | xargs kill 2>/dev/null || true`]);
  } catch {}
}
