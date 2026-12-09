(() => {
  const dialog = document.getElementById("nevaeh-coding");
  const launch = document.getElementById("open-nevaeh-coding");
  if (!dialog || !launch) return;

  const find = (id) => dialog.querySelector("#coding-" + id);
  const form = find("form");
  const prompt = find("prompt");
  const selector = find("session");
  const transcript = find("transcript");
  const status = find("status");
  const frame = find("frame");
  const fileSelect = find("file");
  let activeSession = null;
  let stream = null;
  let files = [];
  let activeMessageId = null;
  let busy = false;

  const tags = new Set(("a abbr article aside b blockquote br button caption code dd details div dl dt em figcaption figure " +
    "footer h1 h2 h3 h4 h5 h6 header hr i img kbd li main mark nav ol p pre s samp section small span strong sub " +
    "summary sup table tbody td th thead tr u ul").split(" "));
  const discard = new Set(["script", "template", "iframe", "object", "embed", "svg", "math", "noscript", "textarea"]);
  const attrs = new Set(["class", "id", "title", "role", "lang", "dir", "alt", "width", "height", "colspan", "rowspan", "open"]);

  function staticDocument(html, css) {
    const template = document.createElement("template");
    template.innerHTML = html;
    const output = document.createElement("div");
    const styles = [...css];

    function copy(node, parent) {
      if (node.nodeType === Node.TEXT_NODE) {
        parent.append(document.createTextNode(node.textContent));
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE || discard.has(node.localName)) return;
      const tag = node.localName;
      if (tag === "style") {
        styles.push(node.textContent);
        return;
      }
      if (!tags.has(tag)) {
        node.childNodes.forEach((child) => copy(child, parent));
        return;
      }
      const element = document.createElement(tag);
      for (const attribute of node.attributes) {
        const { name, value } = attribute;
        if (attrs.has(name) || name.startsWith("aria-") ||
            (tag === "img" && name === "src" && /^data:image\/(?:png|jpeg|gif|webp);base64,[a-z0-9+/=]+$/i.test(value)) ||
            (tag === "a" && name === "href" && /^#[\w-]+$/.test(value))) element.setAttribute(name, value);
      }
      node.childNodes.forEach((child) => copy(child, element));
      parent.append(element);
    }

    template.content.childNodes.forEach((node) => copy(node, output));
    const cssText = styles.join("\n").replace(/</g, "\\3c ");
    return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
      '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; base-uri \'none\'; form-action \'none\'">' +
      '<style>' + cssText + '</style></head><body>' + output.innerHTML + '</body></html>';
  }

  async function api(url, body) {
    const response = await fetch(url, {
      method: body ? "POST" : "GET", credentials: "same-origin", cache: "no-store",
      headers: {
        "Accept": "application/json", "Content-Type": "application/json",
        "X-CSRF-Token": document.querySelector('meta[name="csrf-token"]')?.content || ""
      },
      body: body ? JSON.stringify(body) : undefined
    });
    if (response.redirected) throw new Error("Your session ended. Sign in again.");
    if (!response.headers.get("Content-Type")?.includes("application/json")) {
      throw new Error("Nevaeh couldn’t complete this request. Try again.");
    }
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Nevaeh couldn’t complete this request. Try again.");
    return result;
  }

  function setBusy(value) {
    busy = value;
    form.querySelector('[type="submit"]').disabled = value;
    selector.disabled = value;
    find("reset").disabled = value;
    find("run").disabled = value;
    fileSelect.disabled = value;
  }

  function hidePreview() {
    frame.hidden = true;
    frame.removeAttribute("srcdoc");
    find("preview-note").hidden = true;
    find("preview").setAttribute("aria-expanded", "false");
    find("preview").textContent = "Preview page";
  }

  function showFiles(nextFiles, messageId = null) {
    activeMessageId = messageId;
    files = nextFiles.map((file) => ({
      ...file,
      filename: file.filename || file.name,
      code: file.code ?? file.content
    }));
    hidePreview();
    fileSelect.replaceChildren(...files.map((file, index) => new Option(file.filename, index)));
    find("tools").hidden = files.length === 0;
    find("placeholder").hidden = files.length > 0;
    find("source").hidden = files.length === 0;
    find("preview").hidden = !previewFile();
    showSource();
  }

  function showSource() {
    const file = files[fileSelect.value];
    find("source").firstElementChild.textContent = file?.code || "";
    find("run").hidden = !file?.runnable;
    const execution = file?.execution;
    find("execution").hidden = !execution;
    find("execution-summary").textContent = execution ? `Exit ${execution.exit_code} · ${execution.duration_ms} ms` : "";
    for (const key of ["stdout", "stderr"]) {
      const output = find(key);
      output.textContent = execution?.[key] || "";
      output.hidden = !output.textContent;
    }
  }

  function previewFile() {
    const selected = files[fileSelect.value];
    if (selected && /\.html?$/i.test(selected.filename)) return selected;
    return files.find((file) => /(?:^|\/)index\.html?$/i.test(file.filename)) || files.find((file) => /\.html?$/i.test(file.filename));
  }

  function messageNode(message) {
    const article = document.createElement("article");
    article.id = "coding_message_" + message.id;
    article.dataset.codingRole = message.role;
    const label = document.createElement("strong");
    label.textContent = message.role === "user" ? "You" : "Nevaeh";
    const text = document.createElement("p");
    text.textContent = message.content;
    article.append(label, text);
    if (message.code_artifacts?.length) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn";
      button.textContent = "View files";
      button.dataset.codingFiles = JSON.stringify(message.code_artifacts);
      button.dataset.codingMessage = message.id;
      article.append(button);
    }
    return article;
  }

  function renderThread(result) {
    activeSession = result.session;
    transcript.firstElementChild.id = "coding-transcript-" + activeSession.id;
    transcript.firstElementChild.replaceChildren(...result.messages.map(messageNode));
    transcript.scrollTop = transcript.scrollHeight;
    const option = [...selector.options].find((item) => item.value === String(activeSession.id));
    if (option) option.textContent = activeSession.title;
    else selector.add(new Option(activeSession.title, activeSession.id));
    selector.value = activeSession.id;
    const latest = result.messages.findLast((message) => message.code_artifacts?.length);
    showFiles(latest?.code_artifacts || [], latest?.id);
  }

  function subscribe(result) {
    if (stream?.getAttribute("signed-stream-name") === result.stream) return;
    stream?.remove();
    stream = document.createElement("turbo-cable-stream-source");
    stream.setAttribute("channel", "CodingSessionChannel");
    stream.setAttribute("signed-stream-name", result.stream);
    dialog.append(stream);
  }

  function connected() {
    if (stream?.hasAttribute("connected")) return Promise.resolve();
    // The final HTTP response still reconciles the transcript if Cable is unavailable.
    return new Promise((resolve) => {
      const observer = new MutationObserver(() => {
        if (stream?.hasAttribute("connected")) finish();
      });
      const timer = setTimeout(finish, 1200);
      function finish() {
        clearTimeout(timer);
        observer.disconnect();
        resolve();
      }
      observer.observe(stream, { attributes: true, attributeFilter: ["connected"] });
    });
  }

  async function refreshSessions() {
    const result = await api(dialog.dataset.sessions);
    selector.replaceChildren(new Option("New conversation", ""), ...result.sessions.map((session) =>
      new Option(session.title, session.id)));
    selector.value = activeSession?.id || "";
  }

  function reset() {
    activeSession = null;
    selector.value = "";
    stream?.remove();
    stream = null;
    transcript.firstElementChild.replaceChildren();
    prompt.value = "";
    status.textContent = "";
    showFiles([]);
  }

  launch.addEventListener("click", async () => {
    dialog.showModal();
    prompt.focus();
    if (busy) return;
    setBusy(true);
    try { await refreshSessions(); } catch (error) { status.textContent = error.message; }
    finally { setBusy(false); }
  });
  selector.addEventListener("change", async () => {
    if (!selector.value) return reset();
    setBusy(true);
    status.textContent = "";
    try {
      const result = await api(dialog.dataset.sessions + "/" + selector.value);
      renderThread(result);
      subscribe(result);
      prompt.value = "";
    } catch (error) {
      selector.value = activeSession?.id || "";
      status.textContent = error.message;
    } finally {
      setBusy(false);
    }
  });
  find("reset").addEventListener("click", () => { reset(); prompt.focus(); });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy || !prompt.value.trim()) return;
    const question = prompt.value;
    const request = crypto.randomUUID();
    setBusy(true);
    status.textContent = "Nevaeh is working…";
    const pending = document.createElement("article");
    const text = document.createElement("p");
    text.textContent = question;
    const draft = document.createElement("p");
    draft.id = "coding-chunk-" + request;
    pending.append(text, draft);
    try {
      if (!activeSession) {
        const result = await api(dialog.dataset.sessions, {});
        renderThread(result);
        subscribe(result);
      }
      transcript.append(pending);
      transcript.scrollTop = transcript.scrollHeight;
      await connected();
      const result = await api(dialog.dataset.endpoint, { prompt: question, session_id: activeSession.id, request_id: request });
      renderThread(result);
      status.textContent = "";
      if (prompt.value === question) prompt.value = "";
    } catch (error) {
      status.textContent = error.message;
    } finally {
      pending.remove();
      setBusy(false);
    }
  });

  transcript.addEventListener("click", (event) => {
    const button = event.target.closest("[data-coding-files]");
    if (button && !busy) showFiles(JSON.parse(button.dataset.codingFiles), button.dataset.codingMessage);
  });
  fileSelect.addEventListener("change", showSource);
  find("preview").addEventListener("click", () => {
    if (!frame.hidden) return hidePreview();
    const file = previewFile();
    if (!file) return;
    frame.srcdoc = staticDocument(file.code, files.filter((item) => /\.css$/i.test(item.filename)).map((item) => item.code));
    frame.hidden = false;
    find("preview-note").hidden = false;
    find("preview").setAttribute("aria-expanded", "true");
    find("preview").textContent = "Close preview";
  });
  find("run").addEventListener("click", async () => {
    const file = files[fileSelect.value];
    if (busy || !activeMessageId || !file?.runnable) return;
    setBusy(true);
    status.textContent = "Running in the local sandbox…";
    try {
      const path = `${dialog.dataset.sessions}/${activeSession.id}/messages/${activeMessageId}/run`;
      const result = await api(path, { filename: file.filename });
      file.execution = result.execution;
      const button = document.getElementById("coding_message_" + activeMessageId)?.querySelector("[data-coding-files]");
      if (button) button.dataset.codingFiles = JSON.stringify(files);
      showSource();
      status.textContent = "";
    } catch (error) {
      status.textContent = error.message;
    } finally {
      setBusy(false);
    }
  });
  find("copy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(files[fileSelect.value].code);
      status.textContent = "Code copied.";
    } catch {
      status.textContent = "Clipboard unavailable. Select the code or download the file.";
    }
  });
  find("download").addEventListener("click", () => {
    const file = files[fileSelect.value];
    const url = URL.createObjectURL(new Blob([file.code], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = file.filename.split("/").at(-1);
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
})();
