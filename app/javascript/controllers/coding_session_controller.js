import { Controller } from "@hotwired/stimulus"
import { codingRequest } from "ai_coder/request"
import { renderMarkdown } from "ai_coder/markdown"

export default class extends Controller {
  static targets = ["selector", "reset", "scroll", "messages", "pending", "prompt", "model", "status", "submit", "stream", "markdown"]
  static values = { id: Number, sessions: String, models: String, reply: String }

  connect() {
    this.busy = false
    this.loadModels()
    this.showLatestFiles()
  }

  markdownTargetConnected(element) {
    renderMarkdown(element, element.dataset.markdown)
  }

  async loadModels() {
    this.submitTarget.disabled = true
    try {
      const result = await codingRequest(this.modelsValue)
      this.modelTarget.replaceChildren(...result.models.map((name) => new Option(name, name)))
      if (result.selected) this.modelTarget.value = result.selected
      else this.modelTarget.add(new Option("No local models installed", ""))
    } catch (error) {
      this.modelTarget.replaceChildren(new Option("Local models unavailable", ""))
      this.statusTarget.textContent = error.message
    } finally {
      this.setBusy(false)
    }
  }

  setBusy(value) {
    this.busy = value
    this.selectorTarget.disabled = value
    this.resetTarget.disabled = value
    this.submitTarget.disabled = value || !this.modelTarget.value
  }

  shortcut(event) {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && !event.isComposing) {
      event.preventDefault()
      event.currentTarget.requestSubmit()
    }
  }

  async choose() {
    if (!this.selectorTarget.value) return this.reset()
    this.setBusy(true)
    try {
      const result = await codingRequest(`${this.sessionsValue}/${this.selectorTarget.value}`)
      this.adopt(result)
      this.promptTarget.value = ""
      this.statusTarget.textContent = ""
    } catch (error) {
      this.selectorTarget.value = this.idValue || ""
      this.statusTarget.textContent = error.message
    } finally {
      this.setBusy(false)
    }
  }

  reset() {
    this.idValue = 0
    this.selectorTarget.value = ""
    this.messagesTarget.removeAttribute("id")
    this.messagesTarget.replaceChildren()
    this.promptTarget.value = ""
    this.statusTarget.textContent = ""
    if (this.hasStreamTarget) this.streamTarget.remove()
    this.showLatestFiles()
    this.promptTarget.focus()
  }

  adopt(result) {
    this.idValue = result.session.id
    this.messagesTarget.id = "coding-transcript-" + this.idValue
    this.messagesTarget.replaceChildren(...result.messages.map((message) => this.messageNode(message)))
    let option = [...this.selectorTarget.options].find((item) => item.value === String(this.idValue))
    if (!option) {
      option = new Option("", this.idValue)
      this.selectorTarget.add(option)
    }
    option.textContent = result.session.title
    this.selectorTarget.value = this.idValue
    if (!this.hasStreamTarget || this.streamTarget.getAttribute("signed-stream-name") !== result.stream) {
      if (this.hasStreamTarget) this.streamTarget.remove()
      const source = document.createElement("turbo-cable-stream-source")
      source.dataset.codingSessionTarget = "stream"
      source.setAttribute("channel", "CodingSessionChannel")
      source.setAttribute("signed-stream-name", result.stream)
      this.element.append(source)
    }
    this.scrollTarget.scrollTop = this.scrollTarget.scrollHeight
    this.showLatestFiles()
  }

  messageNode(message) {
    const node = document.createElement("article")
    node.id = "coding_message_" + message.id
    node.dataset.codingRole = message.role
    const label = document.createElement("strong")
    label.textContent = message.role === "user" ? "You" : "Nevaeh"
    const body = document.createElement("div")
    body.dataset.codingSessionTarget = "markdown"
    body.dataset.markdown = message.markdown ?? message.content
    node.append(label, body)
    if (message.code_artifacts?.length) {
      const button = document.createElement("button")
      button.type = "button"
      button.textContent = "View files"
      button.dataset.codingFiles = JSON.stringify(message.code_artifacts)
      button.dataset.codingMessage = message.id
      node.append(button)
    }
    return node
  }

  showFiles(event) {
    const button = event.target.closest("[data-coding-files]")
    if (button) this.openFiles(button)
  }

  showLatestFiles() {
    this.openFiles([...this.messagesTarget.querySelectorAll("[data-coding-files]")].at(-1))
  }

  openFiles(button) {
    this.dispatch("artifacts", { detail: {
      sessionId: this.idValue, messageId: button?.dataset.codingMessage,
      files: button ? JSON.parse(button.dataset.codingFiles) : []
    } })
  }

  waitForStream() {
    if (!this.hasStreamTarget || this.streamTarget.hasAttribute("connected")) return Promise.resolve()
    return new Promise((resolve) => {
      const observer = new MutationObserver(() => {
        if (this.hasStreamTarget && this.streamTarget.hasAttribute("connected")) finish()
      })
      const timer = setTimeout(finish, 1200)
      function finish() {
        clearTimeout(timer)
        observer.disconnect()
        resolve()
      }
      observer.observe(this.streamTarget, { attributes: true, attributeFilter: ["connected"] })
    })
  }

  async send(event) {
    event.preventDefault()
    const prompt = this.promptTarget.value
    if (this.busy || !prompt.trim() || !this.modelTarget.value) return
    const model = this.modelTarget.value
    const requestId = crypto.randomUUID()
    const draft = document.createElement("pre")
    draft.id = "coding-chunk-" + requestId
    draft.className = "stream-draft"
    draft.textContent = "Nevaeh is working…"
    this.pendingTarget.replaceChildren(draft)
    this.setBusy(true)
    this.modelTarget.disabled = true
    this.statusTarget.textContent = ""
    try {
      if (!this.idValue) this.adopt(await codingRequest(this.sessionsValue, {}))
      this.scrollTarget.scrollTop = this.scrollTarget.scrollHeight
      await this.waitForStream()
      this.adopt(await codingRequest(this.replyValue, { session_id: this.idValue, request_id: requestId, model, prompt }))
      if (this.promptTarget.value === prompt) this.promptTarget.value = ""
    } catch (error) {
      this.statusTarget.textContent = error.message
    } finally {
      draft.remove()
      this.modelTarget.disabled = false
      this.setBusy(false)
    }
  }
}
