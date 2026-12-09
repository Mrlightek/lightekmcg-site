;(() => {
  "use strict"

  const workspace = document.getElementById("live-university")
  const endpoint = workspace.dataset.endpoint
  const learner = workspace.dataset.learnerType
  const csrf = document.querySelector('meta[name="csrf-token"]').content
  const get = (id) => document.getElementById("university-" + id)
  const element = (tag, text, attrs = {}) => {
    const node = document.createElement(tag)
    if (text != null) node.textContent = text
    Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value))
    return node
  }
  const label = (value) => value.replace(/_/g, " ")
  const url = (path = "", params = {}) =>
    endpoint + path + "?" + new URLSearchParams({ learner_type: learner, ...params })
  const descriptions = {
    queued: "Queued",
    passed: "Passed",
    remediation_required: "Remediation required",
  }
  const params = new URLSearchParams(location.search)
  const labs = new Map()
  const attempts = new Map()
  const fields = new Map()
  const uploadLimit = 1024 * 1024
  let labDetails
  let labGeneration = 0
  let attemptGeneration = 0
  let pollTimer
  let pollCount
  let pending
  let submitting = false

  async function request(path, options = {}) {
    const response = await fetch(path, {
      credentials: "same-origin",
      cache: "no-store",
      redirect: "manual",
      ...options,
      headers: { Accept: "application/json", ...options.headers },
    })
    if (response.type === "opaqueredirect" || response.status === 401) {
      get("reconnect").hidden = false
      throw new Error("Reconnect to your Lightek account to continue.")
    }
    if (response.status === 429)
      throw new Error("You’ve reached the submission limit. Try again in a minute.")
    if (!response.headers.get("Content-Type")?.includes("application/json")) {
      throw new Error(
        response.status === 404
          ? "This assessment is unavailable."
          : "The assessment service is unavailable.",
      )
    }
    const data = await response.json()
    if (!response.ok) throw new Error(data.error || "The assessment request failed.")
    return data
  }

  function report(message) {
    get("status").textContent = message
  }

  function updateButtons() {
    get("lab").disabled = submitting || labs.size === 0
    get("starters").disabled = submitting || !labDetails
    get("run").disabled = submitting || !labDetails
    for (const { text, upload } of fields.values()) {
      text.disabled = submitting
      upload.disabled = submitting
    }
  }

  function showRubric(detail) {
    const content = get("checks")
    content.replaceChildren(
      element(
        "p",
        `${detail.pass_score}/100 required, along with the criterion minimums and telemetry gates.`,
      ),
    )
    for (const [criterion, checks] of Object.entries(detail.rubric)) {
      const [maximum, minimum] = detail.criterion_limits[criterion]
      const items = checks.map((check) => {
        const rule = check.check
        const target = rule.kind === "metric" ? ` · ${label(rule.metric)} ${rule.op} ${rule.value}` : ""
        return element("li", `${label(check.id)} · ${check.points} points${target}`)
      })
      const list = element("ul")
      list.append(...items)
      content.append(element("h3", `${label(criterion)} · ${minimum}/${maximum} minimum`), list)
    }
    const gates = element("ul")
    for (const gate of detail.telemetry_gates) gates.append(element("li", label(gate.id)))
    content.append(element("h3", "Lab telemetry gates"), gates)
    get("rubric").hidden = false
  }

  async function selectLab(id) {
    const generation = ++labGeneration
    labDetails = null
    fields.clear()
    get("inputs").replaceChildren()
    get("rubric").hidden = true
    updateButtons()
    const lab = labs.get(id)
    if (!lab) return
    get("brief").textContent = lab.brief
    report("Loading lab requirements…")
    try {
      const detail = await request(url("/labs/" + encodeURIComponent(id)))
      if (generation !== labGeneration) return
      labDetails = detail
      for (const path of Object.keys(detail.starter_inputs)) {
        const block = element("div")
        const fieldId = "lab-file-" + fields.size
        const text = element("textarea", "", { id: fieldId, spellcheck: "false", required: "" })
        const upload = element("input", null, { type: "file", "aria-label": "Upload " + path })
        upload.addEventListener("change", async () => {
          const file = upload.files[0]
          if (!file) return
          upload.value = ""
          if (file.size > uploadLimit) {
            report("Each input must fit within the combined 1 MiB limit.")
            return
          }
          try {
            const value = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer())
            if (fields.get(path)?.text !== text || text.disabled) return
            text.value = value
            report("Loaded " + path)
          } catch {
            report("Choose a UTF-8 text file for " + path)
          }
        })
        block.append(element("label", path, { for: fieldId }), text, upload)
        fields.set(path, { text, upload })
        get("inputs").append(block)
      }
      showRubric(detail)
      report("Upload or paste your files, or load the starter files for a real practice run.")
    } catch (error) {
      if (generation === labGeneration) report(error.message)
    } finally {
      if (generation === labGeneration) updateButtons()
    }
  }

  function rememberAttempt(record) {
    const id = String(record.id)
    attempts.set(id, record)
    const select = get("attempt")
    const option = Array.from(select.options).find((item) => item.value === id) ?? new Option("", id)
    option.textContent = `#${id} · ${record.lab_id} · ${descriptions[record.status] ?? record.status}`
    if (!option.parentNode) select.append(option)
    select.disabled = false
    get("refresh").disabled = false
  }

  function addList(parent, heading, items) {
    if (!items.length) return
    const list = element("ul")
    for (const item of items) list.append(element("li", item))
    parent.append(element("h3", heading), list)
  }

  function showResult(record) {
    const result = get("result")
    result.replaceChildren(element("h3", `${record.lab_id} · #${record.id}`))
    result.append(element("p", descriptions[record.status] ?? record.status))
    if (!record.feedback) {
      result.append(
        element(
          "p",
          "The worker has not returned a result yet. You can leave and revisit this assessment.",
        ),
      )
      return
    }
    const { score, failed_checks: checks, branches, determinism, distinction } = record.feedback
    result.append(element("p", `${score.total}/100 · Engine ${record.engine_version}`))
    if (determinism) {
      result.append(
        element("p", determinism.passed ? "Both replays matched." : "The replay check failed."),
      )
    }
    addList(
      result,
      "Rubric scores",
      Object.entries(score.criteria).map(([key, value]) => `${label(key)} · ${value} points`),
    )
    addList(result, "Failed checks", (checks ?? []).map(label))
    addList(
      result,
      "Remediation",
      (branches.should ?? []).map(
        (item) => `${item.branch} · ${item.instructions} (${item.reasons.map(label).join(", ")})`,
      ),
    )
    addList(
      result,
      "Extensions",
      (branches.could ?? []).map((item) => `${item.branch} · ${item.status} · ${item.instructions}`),
    )
    if (distinction?.earned)
      result.append(element("p", `Distinction earned · ${distinction.bonus_points} bonus points`))
    if (record.telemetry_sha256) {
      result.append(
        element("a", "Download telemetry JSON", {
          href: url("/" + encodeURIComponent(record.id) + "/evidence", { path: "telemetry.json" }),
        }),
        element("p", "Telemetry SHA-256 " + record.telemetry_sha256, { class: "mono small" }),
      )
    }
    if (record.credential) {
      result.append(
        element("h3", "Issued credential"),
        element("p", record.credential.credential_id, { class: "mono" }),
        element("p", "Ledger entry hash " + record.credential.entry_hash, { class: "mono small" }),
      )
      const exportButton = element("button", "Download credential JSON", {
        type: "button",
        class: "btn btn-ghost",
      })
      exportButton.onclick = () => {
        const ref = URL.createObjectURL(
          new Blob([JSON.stringify(record.credential, null, 2)], { type: "application/json" }),
        )
        element("a", null, { href: ref, download: "university-credential.json" }).click()
        setTimeout(() => URL.revokeObjectURL(ref), 1000)
      }
      result.append(exportButton)
    }
  }

  function monitor(id) {
    clearTimeout(pollTimer)
    const generation = ++attemptGeneration
    pollCount = 0
    if (attempts.has(id)) showResult(attempts.get(id))
    async function poll() {
      try {
        const record = await request(url("/" + encodeURIComponent(id)))
        if (generation !== attemptGeneration) return
        rememberAttempt(record)
        get("attempt").value = id
        const current = new URL(location.href)
        current.searchParams.set("assessment", id)
        history.replaceState(null, "", current)
        showResult(record)
        if (record.status !== "queued") return
        if (++pollCount < 30) pollTimer = setTimeout(poll, 2000)
        else report("The assessment is still queued. Refresh the result to check it again.")
      } catch (error) {
        if (generation !== attemptGeneration) return
        report(error.message)
      }
    }
    poll()
  }

  get("lab").addEventListener("change", (event) => selectLab(event.target.value))
  get("attempt").addEventListener("change", (event) => monitor(event.target.value))
  get("refresh").addEventListener("click", () => monitor(get("attempt").value))
  get("starters").addEventListener("click", () => {
    for (const [path, { text }] of fields) text.value = labDetails.starter_inputs[path]
    report("Starter files loaded. Edit them or run the assessment as supplied.")
  })
  get("form").addEventListener("submit", async (event) => {
    event.preventDefault()
    if (submitting || !labDetails) return
    const inputs = Object.fromEntries([...fields].map(([path, { text }]) => [path, text.value]))
    const encoder = new TextEncoder()
    if (
      Object.values(inputs).reduce((total, value) => total + encoder.encode(value).length, 0) >
      uploadLimit
    ) {
      report("Combined lab input exceeds 1 MiB.")
      return
    }
    const submission = { lab_id: labDetails.lab_id, learner_type: learner, inputs }
    const serialized = JSON.stringify(submission)
    if (pending?.serialized !== serialized) {
      const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("")
      pending = { serialized, key: "lab-" + nonce }
    }
    submitting = true
    updateButtons()
    report("Submitting the lab…")
    try {
      const record = await request(url(), {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ ...submission, request_key: pending.key }),
      })
      pending = null
      rememberAttempt(record)
      get("attempt").value = String(record.id)
      report(record.status === "queued" ? "Assessment queued." : "Assessment received.")
      monitor(String(record.id))
    } catch (error) {
      report(error.message)
    } finally {
      submitting = false
      updateButtons()
    }
  })

  request(url())
    .then(({ catalog, assessments }) => {
      for (const [track, entries] of Object.entries(catalog)) {
        const group = element("optgroup", null, { label: label(track) })
        for (const lab of entries) {
          labs.set(lab.lab_id, lab)
          group.append(new Option(`${lab.title} · ${lab.lab_id}`, lab.lab_id))
        }
        get("lab").append(group)
      }
      if (labs.has(params.get("lab"))) get("lab").value = params.get("lab")
      if (labs.size) selectLab(get("lab").value)
      else report("The University catalog has no labs available.")
      assessments.forEach(rememberAttempt)
      const requested = params.get("assessment")
      if (/^\d+$/.test(requested ?? "")) monitor(requested)
      else if (assessments.length) monitor(String(assessments[0].id))
    })
    .catch((error) => report(error.message))
})()
