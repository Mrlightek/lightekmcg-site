const PREVIEW_ORIGIN = "https://preview.invalid"
export const previewable = (file) => /\.(?:html?|css|m?js)$/i.test(file.filename)

function resolveArtifact(files, source, base, extension) {
  if (!source || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(source)) return null
  try {
    const url = new URL(source, base)
    if (url.origin !== PREVIEW_ORIGIN) return null
    return files.find((file) => file.filename === decodeURIComponent(url.pathname.slice(1)) && extension.test(file.filename))
  } catch {
    return null
  }
}

export function previewDocument(files, selected) {
  const page = /\.html?$/i.test(selected.filename) ? selected :
    files.find((file) => /(?:^|\/)index\.html?$/i.test(file.filename)) || files.find((file) => /\.html?$/i.test(file.filename))
  const base = new URL(page?.filename || "index.html", PREVIEW_ORIGIN + "/")
  const template = document.createElement("template")
  template.innerHTML = page?.code || '<main id="app"></main>'
  const content = template.content
  const scripts = []
  const styles = []
  const used = new Set()

  for (const node of content.querySelectorAll("script, link[rel=stylesheet], style")) {
    if (node.localName === "script") {
      const type = node.getAttribute("type")?.trim().toLowerCase()
      if (!type || ["module", "text/javascript", "application/javascript"].includes(type)) {
        const src = node.getAttribute("src")
        const file = resolveArtifact(files, src, base, /\.m?js$/i)
        if (file) used.add(file)
        if (file || !src) scripts.push({ code: file?.code ?? node.textContent, module: type === "module" })
      }
    } else if (node.localName === "style") styles.push(node.textContent)
    else {
      const file = resolveArtifact(files, node.getAttribute("href"), base, /\.css$/i)
      if (file) {
        used.add(file)
        styles.push(file.code)
      }
    }
    node.remove()
  }

  for (const node of content.querySelectorAll("base, meta, link, iframe, frame, object, embed, portal, template, svg, math")) node.remove()
  for (const element of content.querySelectorAll("*")) {
    for (const attribute of [...element.attributes]) {
      if (/^(?:href|src|srcset|ping|action|formaction|poster|background|data|cite|manifest|attributionsrc|srcdoc)$/i.test(attribute.name) &&
          !(attribute.name === "href" && /^#[\w-]+$/.test(attribute.value)) &&
          !(element.localName === "img" && attribute.name === "src" && /^data:image\/(?:png|jpeg|gif|webp);base64,/i.test(attribute.value))) {
        element.removeAttribute(attribute.name)
      }
    }
  }

  // Unreferenced assets are included when opening a standalone CSS or JS artifact.
  for (const file of files.filter((item) => !used.has(item))) {
    if (/\.css$/i.test(file.filename) && (!page || styles.length === 0 || file === selected)) styles.push(file.code)
    if (/\.m?js$/i.test(file.filename) && (!page || scripts.length === 0 || file === selected)) {
      scripts.push({ code: file.code, module: /\.mjs$/i.test(file.filename) })
    }
  }

  const css = styles.join("\n").replaceAll("<", "\\3c ")
  const serialized = JSON.stringify(scripts).replaceAll("<", "\\u003c")
  // The opaque-origin frame is the only document that inserts executable script nodes.
  const bootstrap = `for (const artifact of ${serialized}) {
    const script = document.createElement("script");
    if (artifact.module) script.type = "module";
    script.textContent = artifact.code;
    document.body.append(script);
  }`
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none';">
    <style>${css}</style><body>${template.innerHTML}<script>${bootstrap}</script>`
}
