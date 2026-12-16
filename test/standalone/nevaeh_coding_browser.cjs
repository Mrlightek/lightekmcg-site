const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const root = path.resolve(__dirname, "../..");

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    const requests = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (request) => requests.push(request.url()));
    let sendStream;
    const session = { id: 12, title: "Build a test page" };
    const token = "signed-test-session";
    let messages = [];
    const files = [
      { filename: "web/index.html", language: "html", code: '<style>@import "https://untrusted.test/theme.css";</style><h1>Preview heading</h1><details><summary>Expand</summary>Visible details</details><img src="https://untrusted.test/asset" onerror="alert(1)"><script>document.body.innerHTML="unsafe"</script><a href="https://untrusted.test/nav">External</a>' },
      { filename: "web/style.css", language: "css", code: "h1 { color: rgb(42, 71, 150); }" },
      { filename: "main.js", language: "javascript", code: 'console.log("Output <tag>");', runnable: true }
    ];
    const base = "/dashboard/nevaeh/coding";
    const turboAsset = process.env.TURBO_ASSET;
    assert.ok(turboAsset, "Set TURBO_ASSET to turbo.js or turbo.min.js from the turbo-rails gem");
    await page.routeWebSocket(/\/cable$/, (socket) => {
      socket.send(JSON.stringify({ type: "welcome" }));
      socket.onMessage((raw) => {
        const message = JSON.parse(raw);
        if (message.command !== "subscribe") return;
        assert.deepEqual(JSON.parse(message.identifier), { channel: "CodingSessionChannel", signed_stream_name: token });
        socket.send(JSON.stringify({ type: "confirm_subscription", identifier: message.identifier }));
        sendStream = (markup) => socket.send(JSON.stringify({ identifier: message.identifier, message: markup }));
      });
    });
    await page.route("https://coding.test/**", async (route) => {
      const name = new URL(route.request().url()).pathname;
      if (name === "/turbo.js") return route.fulfill({ contentType: "application/javascript", path: turboAsset });
      if (name.startsWith("/nevaeh/")) return route.fulfill({ path: path.join(root, "public", name) });
      if (name === base + "/sessions") {
        if (route.request().method() === "GET") return route.fulfill({ json: { sessions: messages.length ? [session] : [] } });
        return route.fulfill({ status: 201, json: { session, stream: token, messages } });
      }
      if (name === base + "/sessions/12") return route.fulfill({ json: { session, stream: token, messages } });
      if (name === base + "/sessions/12/messages/2/run") {
        assert.deepEqual(route.request().postDataJSON(), { filename: "main.js" });
        const execution = { stdout: "Output <tag>", stderr: "", exit_code: 0, duration_ms: 34 };
        files[2].execution = execution;
        return route.fulfill({ json: { execution } });
      }
      if (name === base) {
        const request = route.request().postDataJSON();
        assert.equal(request.session_id, 12);
        assert.ok(sendStream);
        sendStream('<turbo-stream action="update" target="coding-chunk-' + request.request_id + '"><template>Streaming explanation</template></turbo-stream>');
        await page.getByText("Streaming explanation", { exact: true }).waitFor();
        const text = "Here’s your code.";
        sendStream('<turbo-stream action="append" target="coding-transcript-12"><template><article id="coding_message_2"><p>Live final message</p></article></template></turbo-stream>');
        await page.getByText("Live final message", { exact: true }).waitFor();
        messages = [
          { id: 1, role: "user", content: request.prompt, code_artifacts: [] },
          { id: 2, role: "assistant", content: text, code_artifacts: files }
        ];
        return route.fulfill({ json: { session, stream: token, messages } });
      }
      const dialog = fs.readFileSync(path.join(root, "app/views/dashboard/nevaeh_os/_coding_assistant.html.erb"), "utf8")
        .replace("<%= dashboard_nevaeh_coding_path %>", base).replace("<%= dashboard_nevaeh_coding_sessions_path %>", base + "/sessions");
      return route.fulfill({ contentType: "text/html", body: `<meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/nevaeh/coding-assistant.css"><button id="open-nevaeh-coding">Coding assistant</button>${dialog}<script type="module" src="/turbo.js"></script><script src="/nevaeh/coding-assistant.js" defer></script>` });
    });

    await page.goto("https://coding.test/");
    await page.getByRole("button", { name: "Coding assistant" }).click();
    await page.getByLabel("Prompt or code").fill("Build a test page");
    await page.getByRole("button", { name: "Send to Nevaeh" }).click();
    await page.getByText("Here’s your code.", { exact: true }).waitFor();
    assert.ok((await page.locator("#coding-source").textContent()).includes("<script>"));
    assert.equal(await page.locator("#coding-source script").count(), 0);
    await page.getByRole("button", { name: "Preview page" }).click();
    const preview = page.frameLocator("#coding-frame");
    const heading = preview.getByRole("heading", { name: "Preview heading" });
    await heading.waitFor();
    assert.equal(await heading.evaluate((node) => getComputedStyle(node).color), "rgb(42, 71, 150)");
    await preview.getByText("Expand", { exact: true }).click();
    await preview.getByText("Visible details").waitFor();
    assert.equal(await preview.locator("script, [onerror], a[href]").count(), 0);
    assert.ok(requests.every((url) => !url.includes("untrusted.test")));
    assert.equal(await page.locator("#coding-frame").getAttribute("sandbox"), "");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.getByLabel("File", { exact: true }).selectOption("2");
    await page.getByRole("button", { name: "Run snippet" }).click();
    await page.getByText("Exit 0 · 34 ms").waitFor();
    await page.getByText("Output <tag>", { exact: true }).waitFor();
    assert.equal(await page.locator("#coding-stdout tag").count(), 0);
    await page.getByRole("button", { name: "New conversation" }).click();
    await page.getByLabel("Conversation", { exact: true }).selectOption("12");
    await page.getByText("Here’s your code.", { exact: true }).waitFor();
    await page.getByLabel("File", { exact: true }).selectOption("2");
    await page.getByText("Exit 0 · 34 ms").waitFor();
    assert.deepEqual(errors, []);
    console.log("PASS: real Turbo rendering over a simulated Cable subscription, saved thread, sandbox output, mobile UI and isolated preview");
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
