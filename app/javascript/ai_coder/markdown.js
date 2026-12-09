const KEYWORDS = new Set(("abstract async await bool break case catch class const continue def do else enum export extends " +
  "false fn for foreach from func if import in int interface lambda let new nil null private print protected public " +
  "raise require return static string struct super switch throw true try type using var void while with yield").split(" "))

export function highlight(element, source, language = "") {
  element.replaceChildren()
  element.dataset.language = language
  const tokens = /(?:\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_$][\w$]*\b)/g
  let offset = 0
  for (const match of source.matchAll(tokens)) {
    const text = match[0]
    let style
    if (/^(\/\/|\/\*|#)/.test(text)) style = "comment"
    else if (/^["'`]/.test(text)) style = "string"
    else if (/^\d/.test(text)) style = "number"
    else if (KEYWORDS.has(text)) style = "keyword"
    if (!style) continue
    element.append(source.slice(offset, match.index))
    const span = document.createElement("span")
    span.className = "code-" + style
    span.textContent = text
    element.append(span)
    offset = match.index + text.length
  }
  element.append(source.slice(offset))
}

function inline(container, text) {
  const spans = /(`([^`\n]+)`|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|\[([^\]\n]+)\]\(([^)\s]+)\))/g
  let offset = 0
  for (const match of text.matchAll(spans)) {
    container.append(text.slice(offset, match.index))
    if (match[5]) {
      try {
        const url = new URL(match[6])
        if (!["http:", "https:"].includes(url.protocol)) throw new Error()
        const link = document.createElement("a")
        link.href = url.href
        link.textContent = match[5]
        link.target = "_blank"
        link.rel = "noopener noreferrer"
        container.append(link)
      } catch {
        container.append(match[0])
      }
    } else {
      const span = document.createElement(match[2] ? "code" : match[3] ? "strong" : "em")
      span.textContent = match[2] || match[3] || match[4]
      container.append(span)
    }
    offset = match.index + match[0].length
  }
  container.append(text.slice(offset))
}

export function renderMarkdown(element, text) {
  const fragment = document.createDocumentFragment()
  const lines = text.split(/\r?\n/)
  let group = null
  let fence = null

  function block(tag) {
    const node = document.createElement(tag)
    fragment.append(node)
    return node
  }

  for (const line of lines) {
    if (fence) {
      if (new RegExp("^\\s*`{" + fence.size + ",}\\s*$").test(line)) {
        highlight(fence.code, fence.lines.join("\n"), fence.language)
        fence = null
      } else fence.lines.push(line)
      continue
    }

    const marker = line.match(/^\s*(`{3,})([^\s`]*)\s*$/)
    const heading = line.match(/^(#{1,6})\s+(.+)/)
    const list = line.match(/^\s*([-*+] |\d+\. )(.+)/)
    const quote = line.match(/^>\s?(.*)/)
    if (marker) {
      group = null
      const code = document.createElement("code")
      block("pre").append(code)
      fence = { size: marker[1].length, language: marker[2].split(":")[0], code, lines: [] }
    } else if (!line.trim()) group = null
    else if (heading) {
      group = null
      inline(block("h" + Math.min(6, heading[1].length + 2)), heading[2])
    } else if (list) {
      const tag = /^\d/.test(list[1]) ? "OL" : "UL"
      if (group?.tagName !== tag) group = block(tag.toLowerCase())
      const item = document.createElement("li")
      inline(item, list[2])
      group.append(item)
    } else if (quote) {
      if (group?.tagName !== "BLOCKQUOTE") group = block("blockquote")
      inline(group, quote[1] + "\n")
    } else {
      if (group?.tagName !== "P") group = block("p")
      else group.append(" ")
      inline(group, line)
    }
  }
  if (fence) highlight(fence.code, fence.lines.join("\n"), fence.language)
  element.replaceChildren(fragment)
}
