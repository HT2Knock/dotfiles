import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:net";
import { writeFileSync } from "node:fs";
import { SEEDS as HELDOUT_SEEDS } from "./heldout_seeds.mjs";
import { SEEDS as CALIB_SEEDS } from "./calib_seeds.mjs";

const [task, readyFile] = process.argv.slice(2);
if (!task || !readyFile) {
  console.error("usage: node preview.mjs <task> <ready-file>  (run with cwd = partner-portal fixture)");
  process.exit(3);
}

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

async function post(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`POST ${url} failed: ${response.status}`);
}

const DAY = "2026-12-15";
function returnRow(suffix, overrides = {}) {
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

const SEEDS = {
  B1: async () => {},
  B2: async () => {},
  B3: async () => {},
  C2: async () => {},
  C4: async (stubBase) => {
    for (let index = 1; index <= 6; index += 1) {
      await post(`${stubBase}/__control/parcels`, {
        awb: `PREVIEW-${index}`,
        warehouse_order_number: `ORD-PREVIEW-${index}`,
      });
    }
  },
  C6: async (stubBase) => {
    await post(`${stubBase}/__control/returns/reset`, {});
    const rows = [
      returnRow("PENDING", { return_status: "pending_refund", platform_status: "REFUND_PENDING", updated_at: `${DAY}T10:00:00Z` }),
      ...Array.from({ length: 29 }, (_, index) =>
        returnRow(String(index + 1).padStart(2, "0"), {
          tracking_numbers: [`AWB-BAR-${index + 1}`],
          updated_at: new Date(Date.UTC(2026, 11, 1, 0, index)).toISOString(),
        }),
      ),
    ];
    await post(`${stubBase}/__control/returns`, { rows });
  },
};

const seed = { ...SEEDS, ...HELDOUT_SEEDS, ...CALIB_SEEDS }[task];
if (!seed) {
  console.error(`no preview seed for task ${task}`);
  process.exit(3);
}

const children = [];
let ports = null;

function stopAll() {
  for (const child of children) {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {}
  }
  if (ports) {
    try {
      execFileSync("sh", ["-c", `lsof -t -sTCP:LISTEN -i tcp:${ports.port} -i tcp:${ports.stubPort} | grep -vx ${process.pid} | xargs kill 2>/dev/null || true`]);
    } catch {}
  }
}

for (const name of ["SIGTERM", "SIGINT", "SIGHUP"]) {
  process.on(name, () => {
    stopAll();
    process.exit(0);
  });
}

try {
  const stubPort = await freePort();
  const port = await freePort();
  ports = { port, stubPort };
  const base = `http://localhost:${port}`;
  const stubBase = `http://localhost:${stubPort}`;
  children.push(
    spawn(process.execPath, ["e2e/stub-pim.mjs"], {
      env: { ...process.env, STUB_PIM_PORT: String(stubPort) },
      stdio: "ignore",
      detached: true,
    }),
  );
  children.push(
    spawn("npx", ["next", "dev", "-p", String(port)], {
      env: {
        ...process.env,
        AUTH_URL: base,
        AUTH_TRUST_HOST: "true",
        PIM_API_BASE_URL: `${stubBase}/api/v1/partner`,
        PIM_PARTNER_API_KEY: "e2e-key",
      },
      stdio: "ignore",
      detached: true,
    }),
  );
  await waitForHttp(`${base}/login`);
  await seed(stubBase);
  writeFileSync(readyFile, JSON.stringify({ base, stubBase, port, stubPort }) + "\n");
  console.log(`preview ready ${base}`);
} catch (error) {
  writeFileSync(readyFile, JSON.stringify({ error: String(error?.stack || error) }) + "\n");
  stopAll();
  process.exit(1);
}

setInterval(() => {}, 1 << 30);
