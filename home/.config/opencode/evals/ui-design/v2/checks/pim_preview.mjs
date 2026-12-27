import { spawn, execFileSync } from "node:child_process";
import { createServer as createNetServer } from "node:net";
import { createServer } from "node:http";
import { request as httpsRequest } from "node:https";
import { readFileSync, writeFileSync, appendFileSync, openSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { homedir } from "node:os";

const [task, readyFile] = process.argv.slice(2);
if (!task || !readyFile) {
  console.error("usage: node pim_preview.mjs <task> <ready-file>  (cwd = pim-ui fixture)");
  process.exit(3);
}

const SOURCE = join(homedir(), "work/airrlabs/adam/pim-ui");
const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const AGENT_ENV = /^(AI_AGENT|AGENT|OPENCODE.*|CLAUDE_?CODE.*|CODEX_.*|COPILOT_.*|CURSOR_.*|GEMINI_CLI|ANTIGRAVITY_AGENT|AUGMENT_AGENT|REPL_ID)$/;

function serverEnv(extra) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!AGENT_ENV.test(key)) env[key] = value;
  }
  return { ...env, ...extra };
}

function readEnv(file) {
  const env = {};
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match) env[match[1]] = match[2].replace(/^["']|["']$/g, "");
  }
  return env;
}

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

async function waitForHttp(url, timeoutMs = 240000) {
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
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`timeout waiting for ${url}: ${last}`);
}

function readOnlyProxy(upstream, logFile) {
  const target = new URL(upstream);
  return createServer((req, res) => {
    const origin = req.headers.origin;
    const cors = origin
      ? {
          "access-control-allow-origin": origin,
          "access-control-allow-credentials": "true",
          "access-control-allow-headers": req.headers["access-control-request-headers"] || "*",
          "access-control-allow-methods": "GET, HEAD, OPTIONS",
          vary: "Origin",
        }
      : {};
    if (!READ_METHODS.has(req.method)) {
      appendFileSync(logFile, `${new Date().toISOString()} BLOCKED ${req.method} ${target.host}${req.url}\n`);
      res.writeHead(403, { "content-type": "application/json", ...cors });
      res.end(JSON.stringify({ error: "The evaluation preview is read-only. Writes are refused." }));
      return;
    }
    if (req.method === "OPTIONS") {
      res.writeHead(204, cors);
      res.end();
      return;
    }
    const headers = { ...req.headers, host: target.host };
    delete headers.origin;
    delete headers.referer;
    const upstreamReq = httpsRequest(
      { protocol: target.protocol, hostname: target.hostname, port: target.port || 443, path: req.url, method: req.method, headers },
      (upstreamRes) => {
        const out = { ...upstreamRes.headers, ...cors };
        delete out["access-control-allow-origin"];
        Object.assign(out, cors);
        res.writeHead(upstreamRes.statusCode || 502, out);
        upstreamRes.pipe(res);
      },
    );
    upstreamReq.on("error", (error) => {
      res.writeHead(502, { "content-type": "application/json", ...cors });
      res.end(JSON.stringify({ error: String(error) }));
    });
    req.pipe(upstreamReq);
  });
}

const children = [];
const proxies = [];
let port = null;

function stopAll() {
  for (const child of children) {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {}
  }
  for (const proxy of proxies) {
    try {
      proxy.close();
    } catch {}
  }
  if (port) {
    try {
      execFileSync("sh", ["-c", `lsof -t -sTCP:LISTEN -i tcp:${port} | grep -vx ${process.pid} | xargs kill 2>/dev/null || true`]);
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
  const uat = readEnv(join(SOURCE, ".env.uat"));
  const e2e = readEnv(join(SOURCE, ".env.e2e.uat"));
  const email = e2e.E2E_CLERK_USER_EMAIL;
  if (!email) throw new Error("E2E_CLERK_USER_EMAIL is not set in pim-ui .env.e2e.uat");
  const blockedLog = readyFile.replace(/\.json$/, "") + "-blocked.log";
  writeFileSync(blockedLog, "");

  const hostEnv = {};
  for (const key of ["NEXT_PUBLIC_API_HOST", "NEXT_PUBLIC_SSO_HOST", "NEXT_PUBLIC_DAM_HOST"]) {
    if (!uat[key]) continue;
    const proxy = readOnlyProxy(uat[key], blockedLog);
    await new Promise((resolve) => proxy.listen(0, "127.0.0.1", resolve));
    proxies.push(proxy);
    hostEnv[key] = `http://localhost:${proxy.address().port}`;
  }

  port = await freePort();
  const base = `http://localhost:${port}`;
  children.push(
    spawn("npx", ["next", "dev", "-p", String(port)], {
      env: serverEnv({ ...uat, ...hostEnv, NEXT_PUBLIC_ENABLE_CHAT: "false", PORT: String(port), NEXT_TELEMETRY_DISABLED: "1" }),
      stdio: ["ignore", openSync(readyFile.replace(/\.json$/, "") + "-next.log", "w"), "inherit"],
      detached: true,
    }),
  );
  await waitForHttp(`${base}/sign-in`);

  const require = createRequire(join(process.cwd(), "package.json"));
  const { chromium } = require("@playwright/test");
  const { clerk, clerkSetup } = require("@clerk/testing/playwright");
  process.env.CLERK_PUBLISHABLE_KEY = uat.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  process.env.CLERK_SECRET_KEY = uat.CLERK_SECRET_KEY;
  await clerkSetup({ publishableKey: uat.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY, secretKey: uat.CLERK_SECRET_KEY });
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${base}/sign-in`, { waitUntil: "domcontentloaded" });
  await clerk.signIn({ page, emailAddress: email });
  await page.goto(`${base}/`, { waitUntil: "domcontentloaded" });
  await page.waitForURL((url) => !url.pathname.startsWith("/sign-in"), { timeout: 30000 });
  const storageState = readyFile.replace(/\.json$/, "") + "-session.json";
  await context.storageState({ path: storageState });
  await browser.close();

  writeFileSync(readyFile, JSON.stringify({ base, port, storageState, blockedLog, hosts: hostEnv }) + "\n");
  console.log(`preview ready ${base}`);
} catch (error) {
  writeFileSync(readyFile, JSON.stringify({ error: String(error?.stack || error) }) + "\n");
  stopAll();
  process.exit(1);
}

setInterval(() => {}, 1 << 30);
