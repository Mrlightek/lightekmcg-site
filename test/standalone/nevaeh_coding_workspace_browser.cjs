const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const { chromium } = require("playwright")
const root = path.resolve(__dirname, "../..")
const base = "/dashboard/nevaeh/coding"

;(async () => {
  assert.ok(process.env.STIMULUS_ASSET && process.env.TURBO_ASSET)
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--no-sandbox"] })
  try {
    const context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] })
    const page = await context.newPage()
    const requests = []
    page.on("request", (request) => requests.push(request.url()))
    const token = "signed-coding-workspace"
    const session = { id: 42, title: "Interactive artifact" }
    const files = [
      { filename: "demo/index.html", language: "html", code: '<link rel="stylesheet" href="style.css"><h1>Counter</h1><button id="add">Add</button><button id="leave">Navigate</button><output>0</output><script src="app.js"></script>' },
      { filename: "demo/style.css", language: "css", code: "h1 { color: rgb(125, 65, 200); }" },
      { filename: "demo/app.js", language: "javascript", runnable: true, code: `
        const output = document.querySelector("output");
        document.querySelector("#add").onclick = () => { output.textContent = "1"; };
        try { parent.document.title; } catch { document.body.dataset.isolated = "yes"; }
        fetch("https://untrusted.test/data").catch(() => {});
        document.querySelector("#leave").onclick = () => { location.assign("https://untrusted.test/frame"); };
      ` }
    ]
    let messages = []
    let sendStream
    await page.routeWebSocket(/\/cable$/, (socket) => {
      socket.send(JSON.stringify({ type: "welcome" }))
      socket.onMessage((raw) => {
        const request = JSON.parse(raw)
        if (request.command !== "subscribe") return
        assert.deepEqual(JSON.parse(request.identifier), { channel: "CodingSessionChannel", signed_stream_name: token, coding_session_target: "stream" })
        socket.send(JSON.stringify({ type: "confirm_subscription", identifier: request.identifier }))
        sendStream = (markup) => socket.send(JSON.stringify({ identifier: request.identifier, message: markup }))
      })
    })

    await page.route("https://coding.test/**", async (route) => {
      const url = new URL(route.request().url())
      const name = url.pathname
      if (name === "/assets/stimulus.js") return route.fulfill({ contentType: "text/javascript", path: process.env.STIMULUS_ASSET })
      if (name === "/assets/turbo.js") return route.fulfill({ contentType: "text/javascript", path: process.env.TURBO_ASSET })
      if (name.startsWith("/assets/")) {
        return route.fulfill({ contentType: "text/javascript", path: path.join(root, "app/javascript", name.slice(8)) })
      }
      if (name === "/nevaeh/coding-workspace.css") {
        return route.fulfill({ contentType: "text/css", path: path.join(root, "public", name) })
      }
      if (name === base + "/models") return route.fulfill({ json: { models: ["qwen3:1.7b", "coding:7b"], selected: "qwen3:1.7b" } })
      if (name === base + "/sessions") return route.fulfill({ json: { session, stream: token, messages: [] } })
      if (name === base + "/sessions/42") return route.fulfill({ json: { session, stream: token, messages } })
      if (name === base + "/sessions/42/messages/2/run") {
        assert.deepEqual(route.request().postDataJSON(), { filename: "demo/app.js" })
        files[2].execution = { exit_code: 0, duration_ms: 25, stdout: "<literal output>", stderr: "" }
        return route.fulfill({ json: { execution: files[2].execution } })
      }
      if (name === base && route.request().method() === "POST") {
        const body = route.request().postDataJSON()
        assert.equal(body.model, "coding:7b")
        assert.equal(body.prompt, "Create a counter")
        assert.equal(body.session_id, 42)
        assert.ok(sendStream)
        sendStream('<turbo-stream action="update" target="coding-chunk-' + body.request_id + '"><template>Streaming draft</template></turbo-stream>')
        await page.getByText("Streaming draft", { exact: true }).waitFor()
        messages = [
          { id: 1, role: "user", content: body.prompt, code_artifacts: [] },
          { id: 2, role: "assistant", content: "Counter", markdown: "## Counter built\n\n**Interactive** and ready.\n\n```js:demo/app.js\nconst count = 1;\n```\n<img src=x onerror=alert(1)>\n[Bad](javascript:alert)", code_artifacts: files }
        ]
        return route.fulfill({ json: { session, stream: token, messages } })
      }
      const imports = {
        "@hotwired/turbo-rails": "/assets/turbo.js", "@hotwired/stimulus": "/assets/stimulus.js"
      }
      for (const item of ["ai_coder/request", "ai_coder/markdown", "ai_coder/preview",
        "controllers/coding_session_controller", "controllers/coding_artifacts_controller"]) imports[item] = "/assets/" + item + ".js"
      const entry = `<script type="importmap">${JSON.stringify({ imports })}</script><script type="module" src="/assets/nevaeh_coding_workspace.js"></script>`
      const body = fs.readFileSync(path.join(root, "app/views/coding_sessions/index.html.erb"), "utf8")
        .replace('<%= javascript_importmap_tags "nevaeh_coding_workspace" %>', entry)
        .replace("<%= dashboard_nevaeh_coding_sessions_path %>", base + "/sessions")
        .replace("<%= dashboard_nevaeh_coding_sessions_path %>", base + "/sessions")
        .replace("<%= dashboard_nevaeh_coding_models_path %>", base + "/models")
        .replace("<%= dashboard_nevaeh_coding_path %>", base)
        .replace(/<% @sessions.each[\s\S]*?<% end %>/, "")
        .replace(/<% if @session %>[\s\S]*?<% end %>/, "")
        .replace(/<%=.*?%>/g, "")
      return route.fulfill({ contentType: "text/html; charset=utf-8", headers: {
        "Content-Security-Policy": "frame-src blob:; object-src 'none'; base-uri 'self'"
      }, body })
    })

    await page.goto("https://coding.test" + base)
    await page.getByLabel("Model", { exact: true }).selectOption("coding:7b")
    const prompt = page.getByLabel("Prompt or code")
    await prompt.fill("Create a counter")
    await prompt.press("Control+Enter")
    await page.getByRole("heading", { name: "Counter built" }).waitFor()
    await page.locator("#coding_message_2 strong", { hasText: "Interactive" }).waitFor()
    assert.equal(await page.locator("#coding_message_2 img, #coding_message_2 a").count(), 0)
    assert.equal(await page.locator("#coding_message_2 .code-keyword").textContent(), "const")

    await page.getByRole("button", { name: "Live Preview" }).click()
    const preview = page.frameLocator("#coding-live-preview")
    await preview.getByRole("heading", { name: "Counter" }).waitFor()
    assert.equal(await preview.getByRole("heading").evaluate((node) => getComputedStyle(node).color), "rgb(125, 65, 200)")
    await preview.getByRole("button", { name: "Add" }).click()
    await preview.locator("output").getByText("1").waitFor()
    assert.equal(await preview.locator("body").getAttribute("data-isolated"), "yes")
    assert.equal(await page.locator("#coding-live-preview").getAttribute("sandbox"), "allow-scripts")
    await preview.getByRole("button", { name: "Navigate" }).click()
    await page.waitForFunction(() => document.querySelector("#coding-live-preview").getAttribute("src").startsWith("blob:"))
    assert.ok(requests.every((url) => !url.includes("untrusted.test")))
    await page.getByRole("button", { name: "Live Preview" }).click()
    assert.ok(await page.locator("#coding-live-preview").isHidden())

    const first = page.getByRole("tab", { name: "demo/index.html" })
    await first.focus()
    await first.press("End")
    assert.equal(await page.getByRole("tab", { name: "demo/app.js" }).getAttribute("aria-selected"), "true")
    await page.getByRole("button", { name: "Copy", exact: true }).click()
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), files[2].code)
    const downloading = page.waitForEvent("download")
    await page.getByRole("button", { name: "Download", exact: true }).click()
    assert.equal((await downloading).suggestedFilename(), "app.js")
    await page.getByRole("button", { name: "Run in Sandbox" }).click()
    await page.getByText("Exit 0 · 25 ms").waitFor()
    await page.getByText("<literal output>", { exact: true }).waitFor()

    await page.getByRole("button", { name: "New", exact: true }).click()
    await page.getByLabel("Conversation", { exact: true }).selectOption("42")
    await page.getByRole("tab", { name: "demo/app.js" }).click()
    await page.getByText("Exit 0 · 25 ms").waitFor()
    await page.setViewportSize({ width: 390, height: 844 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    console.log("PASS: split pane, model selection, shortcut, Turbo, Markdown, artifact tabs, sandbox results and isolated JS preview")
  } finally {
    await browser.close()
  }
})().catch((error) => { console.error(error); process.exitCode = 1 })
