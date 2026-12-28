import { readFileSync, mkdirSync, writeFileSync, statSync } from "node:fs"
import { createRequire } from "node:module"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const HERE = resolve(fileURLToPath(new URL(".", import.meta.url)))
const [taskArg, fixtureArg, runBaseArg, routeArg] = process.argv.slice(2).map(String)
if (!taskArg || !fixtureArg || !runBaseArg || fixtureArg === "undefined" || runBaseArg === "undefined") {
    console.error("usage: node build_shot.mjs <task> <fixture> <run_base> [route]")
    process.exit(3)
}

const fixture = resolve(fixtureArg)
const runBase = resolve(runBaseArg)
const tasks = JSON.parse(readFileSync(join(HERE, "..", "build-tasks.json"), "utf8"))
const task = tasks[taskArg] || tasks[taskArg.replace(/_.*$/, "")]
const preview = JSON.parse(readFileSync(join(runBase, "preview.json"), "utf8"))
const route = routeArg && routeArg !== "undefined" ? routeArg : task?.route
const repo = task?.repo || (route ? (preview.hosts ? "pim-ui" : "partner-portal") : null)
if (!preview.base || !route) {
    throw new Error(`missing preview base or route for ${taskArg}`)
}

const require = createRequire(join(fixture, "package.json"))
const { chromium } = require("@playwright/test")
const shotsDir = join(runBase, "shots")
mkdirSync(shotsDir, { recursive: true })

async function settle(page) {
    await page.waitForLoadState("domcontentloaded", { timeout: 20000 }).catch(() => {})
    await page.locator("h1, main").first().waitFor({ state: "visible", timeout: 20000 }).catch(() => {})
    await page.waitForTimeout(1200)
}

async function shoot(page, name) {
    const path = join(shotsDir, `${name}.png`)
    await page.screenshot({ path, fullPage: true, animations: "disabled", caret: "hide" })
    return { path, bytes: statSync(path).size }
}

let browser
try {
    browser = await chromium.launch({ headless: true })
    if (repo === "pim-ui" && !preview.storageState) throw new Error("pim-ui preview has no storageState")
    const context = await browser.newContext(
        repo === "pim-ui"
            ? { viewport: { width: 1280, height: 900 }, storageState: preview.storageState }
            : { viewport: { width: 1280, height: 900 } },
    )
    const page = await context.newPage()
    page.setDefaultNavigationTimeout(120000)
    page.setDefaultTimeout(30000)

    if (repo !== "pim-ui") {
        await page.goto(`${preview.base}/login`, { waitUntil: "domcontentloaded", timeout: 120000 })
        await page.getByLabel("Username").fill("airspeed")
        await page.getByLabel("Password", { exact: true }).fill("airspeed-dev")
        await page.getByRole("button", { name: "Sign in" }).click()
        await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 30000 })
    }

    await page.setViewportSize({ width: 1280, height: 900 })
    const desktopResponse = await page.goto(`${preview.base}${route}`, {
        waitUntil: "domcontentloaded",
        timeout: 120000,
    })
    await settle(page)
    const desktop = await shoot(page, "desktop")

    await page.setViewportSize({ width: 375, height: 812 })
    const mobileResponse = await page.goto(`${preview.base}${route}`, {
        waitUntil: "domcontentloaded",
        timeout: 120000,
    })
    await settle(page)
    const mobile = await shoot(page, "mobile")

    writeFileSync(
        join(shotsDir, "shots.json"),
        JSON.stringify(
            {
                task: taskArg,
                repo,
                route,
                base: preview.base,
                desktop: { ...desktop, status: desktopResponse?.status() ?? null },
                mobile: { ...mobile, status: mobileResponse?.status() ?? null },
            },
            null,
            2,
        ) + "\n",
    )
    console.log(JSON.stringify({ ok: true, shotsDir }))
} finally {
    if (browser) await browser.close().catch(() => {})
}
