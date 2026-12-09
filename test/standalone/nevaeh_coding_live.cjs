const assert = require("node:assert/strict");
const { chromium } = require("playwright");

(async () => {
  assert.ok(process.env.NEVAEH_CODING_URL, "Set the authenticated Nevaeh workspace URL");
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--no-sandbox"] });
  try {
    const context = await browser.newContext({ storageState: process.env.NEVAEH_BROWSER_STATE });
    await context.addInitScript(() => {
      window.codingStreamEvents = [];
      document.addEventListener("turbo:before-stream-render", (event) => {
        const element = event.target;
        const target = element.getAttribute("target");
        if (target?.startsWith("coding-")) window.codingStreamEvents.push([element.getAttribute("action"), target]);
      });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(150_000);
    await page.goto(process.env.NEVAEH_CODING_URL);
    await page.getByRole("button", { name: "Coding assistant", exact: true }).click();

    async function send(prompt) {
      const response = page.waitForResponse((value) => value.url().endsWith("/dashboard/nevaeh/coding") &&
        value.request().method() === "POST", { timeout: 150_000 });
      const input = page.getByLabel("Prompt or code");
      await input.fill(prompt);
      await page.getByRole("button", { name: "Send to Nevaeh" }).click();
      const reply = await response;
      const body = await reply.json();
      assert.equal(reply.status(), 200, JSON.stringify(body));
      await page.waitForFunction(() => document.querySelector("#coding-form [type=submit]").disabled === false);
      return body;
    }

    const written = await send("Write a complete static HTML file index.html with a violet h1 that says Streaming Demo. Include its CSS inside the HTML. Return the file with an html:index.html fence.");
    const html = written.messages.at(-1).code_artifacts.find((item) => item.filename === "index.html");
    assert.ok(html?.code.includes("Streaming Demo"));
    const events = await page.evaluate(() => window.codingStreamEvents);
    assert.ok(events.filter(([action, target]) => action === "update" && target.startsWith("coding-chunk-")).length >= 2,
      "Expected repeated live Turbo chunk events");
    assert.ok(events.some(([action, target]) => action === "append" && target === "coding-transcript-" + written.session.id));
    await page.getByRole("button", { name: "Preview page" }).click();
    await page.frameLocator("#coding-frame").getByRole("heading", { name: "Streaming Demo" }).waitFor();

    const explain = await send("Explain the HTML and CSS you just wrote. Describe what the heading element does and how its color is styled. Use one short paragraph only, no code blocks.");
    const answer = explain.messages.at(-1);
    assert.equal(answer.code_artifacts.length, 0);
    assert.match(answer.content, /heading|<h1>/i);
    assert.match(answer.content, /violet|purple|#[a-f0-9]{3,8}|rgb/i);
    const colors = answer.content.match(/#[a-f0-9]{3,8}\b/ig) || [];
    if (colors.length) assert.ok(colors.some((color) => html.code.toLowerCase().includes(color.toLowerCase())));

    await page.reload();
    await page.getByRole("button", { name: "Coding assistant", exact: true }).click();
    await page.getByLabel("Conversation", { exact: true }).selectOption(String(written.session.id));
    await page.getByText(answer.content, { exact: true }).waitFor();
    await page.getByRole("button", { name: "Preview page" }).click();
    await page.frameLocator("#coding-frame").getByRole("heading", { name: "Streaming Demo" }).waitFor();
    console.log(`PASS: live model writing and explaining, HTML preview, ${events.filter(([action]) => action === "update").length} Turbo chunk updates, and saved chat reopening`);
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
