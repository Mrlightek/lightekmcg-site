const assert = require("node:assert/strict")
const { execFileSync } = require("node:child_process")
const { readFileSync } = require("node:fs")
const { createServer } = require("node:http")
const { resolve, extname } = require("node:path")
const { chromium } = require("playwright")

const root = resolve(__dirname, "../..")
const curriculum = resolve(root, "vendor/gems/lightek_university/curriculum")
const catalog = JSON.parse(readFileSync(resolve(curriculum, "index.json"))).tracks
const lab = catalog.graphics[0]
const manifest = JSON.parse(readFileSync(resolve(curriculum, lab.manifest)))
const starters = Object.fromEntries(
  lab.inputs.map((path) => [path, readFileSync(resolve(curriculum, path), "utf8")]),
)
const workspace = "/dashboard/university/workspace"
const render = (learner) =>
  execFileSync(
    process.env.LTK_RUBY || "ruby",
    [
      "-rerb",
      "-e",
      `
def csrf_meta_tags = '<meta name="csrf-token" content="workspace-test">'
def stylesheet_link_tag(*paths) = paths.map { |p| %(<link rel="stylesheet" href="#{p}">) }.join
def dashboard_university_path = "/dashboard/university"
def university_workspace_path(learner_type: "human") = "/dashboard/university/workspace?learner_type=#{learner_type}"
def link_to(label, path, **_options) = %(<a href="#{path}">#{label}</a>)
@learner_type = ARGV[0]
@engine_access = true
puts ERB.new(File.read(ARGV[1])).result(binding)
`,
      learner,
      resolve(root, "app/views/dashboard/university/workspace.html.erb"),
    ],
    { encoding: "utf8" },
  )

function json(response, data, status = 200) {
  response.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "private, no-store",
  })
  response.end(JSON.stringify(data))
}

async function test() {
  const submitted = []
  const readCounts = new Map()
  let nextId = 0
  const records = new Map()
  const server = createServer(async (request, response) => {
    const path = new URL(request.url, "http://localhost")
    const learner = path.searchParams.get("learner_type") || "human"
    if (path.pathname === workspace) {
      response.setHeader("Content-Security-Policy", "default-src 'self'")
      response.writeHead(200, { "Content-Type": "text/html" }).end(render(learner))
    } else if (path.pathname === "/dashboard/university" && request.method === "GET") {
      json(response, {
        catalog,
        assessments: [...records.values()].filter((record) => record.learner_type === learner),
      })
    } else if (path.pathname === "/dashboard/university") {
      let raw = ""
      for await (const chunk of request) raw += chunk
      const payload = JSON.parse(raw)
      submitted.push({ payload, csrf: request.headers["x-csrf-token"] })
      if (submitted.length === 1) return json(response, { error: "Queue temporarily unavailable" }, 503)
      const record = {
        id: ++nextId,
        lab_id: payload.lab_id,
        learner_type: payload.learner_type,
        status: "queued",
      }
      records.set(record.id, record)
      json(response, record, 202)
    } else if (path.pathname.startsWith("/dashboard/university/labs/")) {
      json(response, {
        lab_id: lab.lab_id,
        starter_inputs: starters,
        rubric: manifest.rubric,
        telemetry_gates: manifest.telemetry_gates,
        pass_score: 80,
        criterion_limits: Object.fromEntries(
          Object.entries(manifest.rubric).map(([key, rules]) => [
            key,
            [rules.reduce((sum, item) => sum + item.points, 0), 10],
          ]),
        ),
      })
    } else if (/^\/dashboard\/university\/\d+(?:\/evidence)?$/.test(path.pathname)) {
      const id = Number(path.pathname.split("/")[3])
      const record = records.get(id)
      if (record?.learner_type !== learner) return response.writeHead(404).end()
      if (path.pathname.endsWith("/evidence")) {
        response.writeHead(200, { "Content-Disposition": 'attachment; filename="telemetry.json"' })
        return response.end('{"engine_version":"test-engine"}')
      }
      readCounts.set(id, (readCounts.get(id) ?? 0) + 1)
      if (readCounts.get(id) > 1) {
        const passed = learner === "human"
        Object.assign(record, {
          status: passed ? "passed" : "remediation_required",
          engine_version: "test-engine",
          telemetry_sha256: "a".repeat(64),
          credential: passed ? { credential_id: "test-credential", entry_hash: "b".repeat(64) } : null,
          feedback: {
            score: {
              total: passed ? 100 : 67,
              passed,
              criteria: { craft_spec_fidelity: passed ? 25 : 12 },
            },
            determinism: { passed: true },
            failed_checks: passed ? [] : ["timing_gate"],
            branches: passed
              ? {
                  should: [],
                  could: [
                    { branch: "could/extend", status: "unlocked", instructions: "Test another pose." },
                  ],
                }
              : {
                  should: [
                    {
                      branch: "should/restore-telemetry",
                      reasons: ["timing_gate"],
                      instructions: "Restore frame timing.",
                    },
                  ],
                  could: [],
                },
          },
        })
      }
      json(response, record)
    } else if (path.pathname.startsWith("/lightek/products/")) {
      const file = resolve(root, "public", "." + path.pathname)
      const media = { ".js": "text/javascript", ".css": "text/css" }
      response.writeHead(200, { "Content-Type": media[extname(file)] }).end(readFileSync(file))
    } else response.writeHead(404).end()
  })
  await new Promise((done) => server.listen(0, "127.0.0.1", done))
  const address = "http://127.0.0.1:" + server.address().port
  let browser
  try {
    browser = await chromium.launch({ executablePath: process.env.LTK_CHROMIUM })
    const page = await browser.newPage({ viewport: { width: 390, height: 820 } })
    const errors = []
    page.on("pageerror", (error) => errors.push(error.message))
    await page.goto(address + workspace)
    await page.getByRole("button", { name: "Load starter files" }).click()
    await page.getByRole("button", { name: "Run assessment" }).click()
    await page.getByRole("status").getByText("Queue temporarily unavailable").waitFor()
    await page.getByRole("button", { name: "Run assessment" }).click()
    await page.getByText("100/100 · Engine test-engine").waitFor()
    await page.getByText("test-credential").waitFor()
    const saved = page.waitForEvent("download")
    await page.getByRole("link", { name: "Download telemetry JSON" }).click()
    assert.equal((await saved).suggestedFilename(), "telemetry.json")
    assert.equal(submitted[1].csrf, "workspace-test")
    assert.equal(submitted[0].payload.request_key, submitted[1].payload.request_key)
    assert.deepEqual(submitted[1].payload.inputs, starters)
    await page.reload()
    await page.getByText("test-credential").waitFor()
    await page.getByRole("link", { name: "Intelligence calibration" }).click()
    await page.getByRole("button", { name: "Load starter files" }).click()
    const timing = lab.inputs.find((path) => path.endsWith(".json"))
    const adjusted = JSON.stringify({ ...JSON.parse(starters[timing]), fps: 30 })
    await page.getByLabel(timing, { exact: true }).fill(adjusted)
    await page.getByRole("button", { name: "Run assessment" }).click()
    await page.getByText("67/100 · Engine test-engine").waitFor()
    await page.getByText(/should\/restore-telemetry/).waitFor()
    assert.equal(await page.getByText("test-credential").count(), 0)
    assert.equal(submitted[2].payload.learner_type, "engine")
    assert.equal(submitted[2].payload.inputs[timing], adjusted)
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), [])
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    assert.deepEqual(errors, [])
  } finally {
    await browser?.close()
    server.close()
  }
}

test()
  .then(() => console.log("Live University browser checks passed"))
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
