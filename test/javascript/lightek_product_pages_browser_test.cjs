const assert = require("node:assert/strict")
const { createHash } = require("node:crypto")
const { readFile } = require("node:fs/promises")
const { createServer } = require("node:http")
const { extname, resolve, sep } = require("node:path")
const { chromium } = require("playwright")

const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" }
const prefix = "/lightek/products/"
const publicRoot = resolve(__dirname, "../../public")
const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url, "http://localhost")
  try {
    const path = resolve(publicRoot, "." + decodeURIComponent(pathname))
    if (!path.startsWith(publicRoot + sep)) return response.writeHead(404).end()
    const file = await readFile(path)
    response.writeHead(200, {
      "Content-Type": mime[extname(pathname)] || "application/octet-stream",
      ...(pathname.startsWith(prefix)
        ? { "Content-Security-Policy": "default-src 'self'; object-src 'none'; base-uri 'none'" }
        : {}),
    })
    response.end(file)
  } catch {
    response.writeHead(404).end()
  }
})

async function exercise() {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve))
  const origin = "http://127.0.0.1:" + server.address().port
  const browser = await chromium.launch({ executablePath: process.env.LTK_CHROMIUM, headless: true })
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 820 } })
    const page = await context.newPage()
    const errors = []
    page.on("pageerror", (error) => errors.push(error.message))
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text())
    })
    page.on("request", (request) => {
      if (new URL(request.url()).origin !== origin) errors.push("External request: " + request.url())
    })
    const visit = (path) => page.goto(origin + prefix + path)

    await visit("studio.html")
    await page.getByRole("button", { name: "Menu", exact: true }).click()
    await page.getByRole("navigation").getByRole("link", { name: "Studio" }).waitFor()
    await page.keyboard.press("Escape")
    assert.equal(
      await page.getByRole("button", { name: "Menu", exact: true }).getAttribute("aria-expanded"),
      "false",
    )
    await page.locator("#ex-steps").getByRole("button", { name: "CAD", exact: true }).click()
    await page.getByRole("button", { name: "Switch to Final" }).click()
    await page.getByRole("link", { name: /Simulate SME review/ }).click()
    await page.waitForURL("**/intelligence.html?stage=cad")
    await page.getByRole("button", { name: "CAD/Spatial" }).waitFor()
    assert.equal(
      await page.getByRole("button", { name: "CAD/Spatial" }).getAttribute("aria-pressed"),
      "true",
    )
    assert.equal(await page.locator("#u-preset").inputValue(), "final")
    await page.getByRole("button", { name: "All", exact: true }).click()
    await page.getByRole("checkbox", { name: "Select should/mask-edge-halo" }).check()
    await page.getByRole("checkbox", { name: "Select should/camera-anchor-drift" }).check()
    await page.getByRole("button", { name: "Merge selected to main" }).click()
    await page.getByRole("button", { name: "Snapshot Rollback (1)" }).waitFor()
    await visit("workspace.html?track=motion_timing&lab=LAB-MOT-201-04")
    await page.getByRole("heading", { name: /LAB-MOT-201-04/ }).waitFor()
    await page.getByRole("tab", { name: /Branches/ }).click()
    assert.equal(await page.getByText("merged to main", { exact: true }).count(), 2)
    await page.getByRole("button", { name: "Snapshot Rollback (1)" }).click()
    assert.equal(await page.getByText("merged to main", { exact: true }).count(), 0)
    await page.getByRole("tab", { name: /Lab/, exact: false }).click()
    await page.getByRole("button", { name: "Run lab submission" }).click()
    await page.getByText("threshold met").waitFor()
    await page.getByRole("tab", { name: /Ledger/ }).click()
    const download = page.waitForEvent("download")
    await page.getByRole("button", { name: "Export JSON" }).click()
    const record = JSON.parse(await readFile(await (await download).path(), "utf8"))
    assert.equal(record.score, 80)
    assert.equal(record.lab_id, "LAB-MOT-201-04")

    await visit("university.html")
    await page.getByRole("button", { name: /sample/i }).click()
    const expectedHash = createHash("sha256")
      .update("CRD-GFX-0001|LDG-0001|graphics_lookdev|Practitioner")
      .digest("hex")
    assert.equal(await page.locator("#vh").inputValue(), "sha256:" + expectedHash)
    await page.locator("#vb").click()
    await page.locator("#vr").getByText("verified", { exact: true }).waitFor()
    await visit("workspace.html?candidate=engine_li_001&view=ledger")
    assert.equal(await page.locator("#u-cand").inputValue(), "engine_li_001")
    await page.getByText("CRD-LI-0001").waitFor()
    await page.getByRole("button", { name: "Reset Demo State" }).click()
    await page.locator("#live").getByText("Demo state reset").waitFor({ state: "attached" })

    await visit("design-system.html")
    await page.locator(".swatch").first().waitFor()
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    for (const path of [
      "studio.html",
      "intelligence.html",
      "university.html",
      "workspace.html?view=lab",
    ]) {
      await visit(path)
      await page.getByRole("navigation").waitFor()
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), path)
    }
    assert.deepEqual(errors, [])
    await visit("design-system.html")

    await page.evaluate(async () => {
      await navigator.serviceWorker.register("/lightek/sw.js")
      await navigator.serviceWorker.ready
    })
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    await visit("studio.html")
    // A product navigation must never overwrite the app shell cached for offline app launches.
    const shell = await page.evaluate(async () =>
      (await (await caches.match("/lightek/index.html")).text()).includes('id="primary-nav"'),
    )
    assert.equal(shell, true)
    await context.setOffline(true)
    await visit("workspace.html?candidate=engine_li_001&view=ledger")
    await page.getByText("CRD-LI-0001").waitFor()
    await context.setOffline(false)
    const unverified = await browser.newPage()
    await unverified.addInitScript(() =>
      Object.defineProperty(window.crypto, "subtle", { value: undefined }),
    )
    await unverified.goto(origin + prefix + "university.html")
    await unverified.getByRole("button", { name: /sample/i }).click()
    assert.equal(await unverified.locator("#vh").inputValue(), "")
    await unverified.locator("#vb").click()
    await unverified.getByText("Hash checking requires HTTPS or localhost.").waitFor()
  } finally {
    await browser.close()
  }
}

exercise()
  .then(() => {
    console.log("Lightek product pages browser checks passed")
  })
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => server.close())
