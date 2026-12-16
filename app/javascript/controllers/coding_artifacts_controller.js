import { Controller } from "@hotwired/stimulus"
import { codingRequest } from "ai_coder/request"
import { highlight } from "ai_coder/markdown"
import { previewable, previewDocument } from "ai_coder/preview"

export default class extends Controller {
  static targets = ["empty", "panel", "tabs", "activePanel", "source", "runButton", "previewButton", "frame",
    "execution", "result", "stdout", "stderr", "status"]
  static values = { sessions: String }

  disconnect() {
    this.closePreview()
  }

  load({ detail }) {
    this.closePreview()
    this.origin = detail
    this.files = detail.files
    this.selected = 0
    this.emptyTarget.hidden = this.files.length > 0
    this.panelTarget.hidden = this.files.length === 0
    this.statusTarget.textContent = ""
    const tabs = this.files.map((file, index) => {
      const button = document.createElement("button")
      button.type = "button"
      button.id = "coding-file-tab-" + index
      button.dataset.file = index
      button.textContent = file.filename
      button.setAttribute("role", "tab")
      button.setAttribute("aria-controls", this.activePanelTarget.id)
      return button
    })
    this.tabsTarget.replaceChildren(...tabs)
    this.render()
  }

  select(event) {
    const tab = event.target.closest("[data-file]")
    if (!tab) return
    this.selected = Number(tab.dataset.file)
    this.render()
  }

  navigate(event) {
    const delta = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    const edge = { Home: 0, End: this.files.length - 1 }[event.key]
    if (delta === undefined && edge === undefined) return
    event.preventDefault()
    this.selected = edge ?? (this.selected + delta + this.files.length) % this.files.length
    this.render()
    this.tabsTarget.children[this.selected].focus()
  }

  render() {
    const file = this.files[this.selected]
    if (!file) return
    for (const [index, tab] of [...this.tabsTarget.children].entries()) {
      tab.tabIndex = index === this.selected ? 0 : -1
      tab.setAttribute("aria-selected", String(index === this.selected))
    }
    this.activePanelTarget.setAttribute("aria-labelledby", this.tabsTarget.children[this.selected].id)
    highlight(this.sourceTarget, file.code, file.language)
    this.runButtonTarget.hidden = !file.runnable
    this.runButtonTarget.disabled = Boolean(this.running)
    this.previewButtonTarget.hidden = !this.files.some(previewable)
    this.renderExecution(file)
    if (this.previewUrl) this.openPreview()
  }

  renderExecution(file) {
    this.executionTarget.hidden = !file.execution
    this.resultTarget.textContent = file.execution ? `Exit ${file.execution.exit_code} · ${file.execution.duration_ms} ms` : ""
    this.stdoutTarget.textContent = file.execution?.stdout || ""
    this.stderrTarget.textContent = file.execution?.stderr || ""
    this.stdoutTarget.hidden = !this.stdoutTarget.textContent
    this.stderrTarget.hidden = !this.stderrTarget.textContent
  }

  async copy() {
    try {
      await navigator.clipboard.writeText(this.files[this.selected].code)
      this.statusTarget.textContent = "Code copied."
    } catch {
      this.statusTarget.textContent = "Clipboard unavailable. Select or download the code."
    }
  }

  download() {
    const file = this.files[this.selected]
    const url = URL.createObjectURL(new Blob([file.code], { type: "text/plain;charset=utf-8" }))
    const link = document.createElement("a")
    link.href = url
    link.download = file.filename.split("/").at(-1)
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  async run() {
    const file = this.files[this.selected]
    if (this.running || !file?.runnable) return
    const origin = this.origin
    this.running = file
    this.runButtonTarget.disabled = true
    this.statusTarget.textContent = "Running in the local sandbox…"
    try {
      const result = await codingRequest(`${this.sessionsValue}/${origin.sessionId}/messages/${origin.messageId}/run`,
        { filename: file.filename })
      file.execution = result.execution
      const button = document.getElementById("coding_message_" + origin.messageId)?.querySelector("[data-coding-files]")
      if (button) button.dataset.codingFiles = JSON.stringify(origin.files)
      if (this.origin === origin) this.statusTarget.textContent = ""
    } catch (error) {
      if (this.origin === origin) this.statusTarget.textContent = error.message
    } finally {
      this.running = null
      this.runButtonTarget.disabled = false
      if (this.origin === origin) this.renderExecution(this.files[this.selected])
    }
  }

  togglePreview() {
    if (this.previewUrl) this.closePreview()
    else this.openPreview()
  }

  closePreview() {
    if (this.previewUrl) URL.revokeObjectURL(this.previewUrl)
    this.previewUrl = null
    if (!this.hasFrameTarget) return
    this.frameTarget.removeAttribute("src")
    this.frameTarget.hidden = true
    this.previewButtonTarget.setAttribute("aria-pressed", "false")
  }

  openPreview() {
    const file = this.files[this.selected]
    if (!file || !this.files.some(previewable)) return
    this.closePreview()
    this.previewUrl = URL.createObjectURL(new Blob([previewDocument(this.files, file)], { type: "text/html;charset=utf-8" }))
    this.frameTarget.src = this.previewUrl
    this.frameTarget.hidden = false
    this.previewButtonTarget.setAttribute("aria-pressed", "true")
  }
}
