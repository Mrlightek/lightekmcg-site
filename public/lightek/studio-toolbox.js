/* Browser production tools and the existing connected Blender command catalog. */
(() => {
  const host = document.querySelector('#lightek-studio-dashboard');
  if (!host) return;
  const site = encodeURIComponent(host.dataset.siteId);
  const home = '/dashboard/studio-broadcasting?site_id=' + site;
  const state = {catalog: null, loading: false, error: '', query: '', category: '', options: '', action: null, queueing: false};
  const workstationKeys = new Map();
  const workstations = new Map();
  const categoryLabel = value => value.replaceAll('_', ' ');
  const current = () => app.querySelector('[data-studio-toolbox]');
  const esc = value => E(String(value ?? ''));
  const tools = [
    ['Stage', 'Place sets, props, and characters', 'stage'],
    ['Model & animate', 'Meshes, modifiers, bones, shape keys, and animation', 'scene'],
    ['Camera & lighting', 'Cameras, lights, framing, and render settings', 'camera'],
    ['Look & materials', 'Material slots, comic shading, and scene finish', 'look'],
    ['Character rigs', 'Cast, dialogue, and performance', 'cast'],
    ['Script', 'Dialogue, notes, and continuity', 'script'],
    ['Shots', 'Shot order, timing, and camera coverage', 'shots'],
    ['Picture edit', 'Timeline, editing, and titles', 'edit'],
    ['Music', 'Record, compose, and mix', 'music'],
    ['Export', 'Review renders and deliver finished media', 'deliver']
  ];

  function view(record) {
    if (!state.catalog && !state.loading && !state.error) queueMicrotask(load);
    const sceneId = record?.scene.id;
    const webTools = sceneId ? tools.map(([label, description, mode]) => `
      <a href="#/studio/${sceneId}/${mode}" data-production-mode="${mode}"><strong>${label}</strong><small>${description}</small></a>`).join('')
      : `<a href="${home}"><strong>Open a production</strong><small>Choose a scene to use the web editors.</small></a>`;
    return `<section class="studio-toolbox" data-studio-toolbox data-scene-id="${sceneId ?? ''}">
      <header class="studio-toolbox-heading"><div><h1>Studio toolbox</h1>${record ? `<p>${esc(record.scene.name)}</p>` : ''}</div>
        ${record ? '' : `<a class="vw-btn" href="${home}">Productions</a>`}</header>
      <section aria-labelledby="studio-toolbox-web"><h2 id="studio-toolbox-web">Web editors</h2>
        <div class="studio-toolbox-editors">
          <a href="/dashboard/nevaeh?character_design=1&amp;character_site_id=${site}"><strong>Character Design</strong><small>Portraits, cutouts, and face mounting</small></a>
          ${webTools}
        </div>
      </section>
      <section class="studio-toolbox-card" aria-labelledby="studio-toolbox-workstation">
        <h2 id="studio-toolbox-workstation">Blender in the browser</h2>
        <p>Open a saved scene in a Studio workstation with Blender’s native editors.</p>
        <div data-toolbox-workstation>${workstationContent(sceneId)}</div>
      </section>
      <section class="studio-toolbox-card" aria-labelledby="studio-toolbox-bridge">
        <div class="studio-toolbox-heading"><div><h2 id="studio-toolbox-bridge">Nevaeh bridge</h2><p data-toolbox-connection>${esc(connection())}</p></div>
          <button type="button" class="vw-btn" data-toolbox="refresh">Refresh connection</button></div>
        <p>Queued tools run in the connected Blender window. Open the target project there before running a tool.</p>
        <div class="studio-toolbox-filter">
          <label>Search add-on tools<input type="search" name="toolbox_query" data-toolbox-search value="${esc(state.query)}" placeholder="Camera, cutout, or pose"></label>
          <label>Category<select data-toolbox-category aria-label="Add-on category">${categoryOptions()}</select></label>
        </div>
        <details class="studio-toolbox-options" ${state.options ? 'open' : ''}>
          <summary>Operator settings</summary>
          <label>Properties as JSON for the next queued tool
            <textarea rows="2" maxlength="4096" data-toolbox-options placeholder='{"return_to_viewport":true}'>${esc(state.options)}</textarea>
          </label>
        </details>
        <div data-toolbox-result role="status">${receiptText()}</div>
        <div data-toolbox-catalog>${catalogContent()}</div>
      </section>
    </section>`;
  }

  function workstationContent(sceneId) {
    if (!sceneId) return '<p>Choose a production scene to open a workstation.</p>';
    const entry = workstations.get(Number(sceneId));
    if (entry?.url) return `<a class="vw-btn" href="${esc(entry.url)}">Open workstation</a>`;
    if (entry?.pending) return '<p role="status">Preparing workstation…</p>';
    if (!state.catalog) return '<p>Checking workstation availability…</p>';
    if (!state.catalog.workstation_available) return '<p>The workstation gateway is unavailable on this Studio host.</p>';
    return `${entry?.error ? `<p role="alert">${esc(entry.error)}</p>` : ''}
      <p>${state.catalog.workstation_addon_configured
        ? 'This host is configured to load the verified Lightek add-on in the workstation.'
        : 'This host has the native editors. A verified Lightek add-on package can be configured for the workstation.'}</p>
      <button type="button" class="vw-btn" data-toolbox="workstation">Prepare workstation</button>`;
  }

  function connection() {
    if (state.error) return state.error;
    if (!state.catalog || state.loading) return 'Checking connection…';
    const version = state.catalog.version.join('.');
    if (state.catalog.connected) return 'Connected to Lightek add-on ' + version;
    return state.catalog.available
      ? 'Blender is disconnected. Connect in the Nevaeh Bridge panel in Blender.'
      : 'Catalog for add-on ' + version + '. The desktop bridge requires a local development administrator.';
  }

  function categoryOptions() {
    const categories = [...new Set((state.catalog?.operators || []).map(tool => tool.category))].sort();
    return '<option value="">All categories</option>' + categories.map(category =>
      `<option value="${esc(category)}" ${state.category === category ? 'selected' : ''}>${esc(categoryLabel(category))}</option>`
    ).join('');
  }

  function catalogContent() {
    if (!state.catalog) return '';
    const query = state.query.trim().toLowerCase().replaceAll('_', ' ');
    const matches = state.catalog.operators.filter(tool => (!state.category || tool.category === state.category) &&
      [tool.label, tool.key, tool.category].some(value => value.toLowerCase().replaceAll('_', ' ').includes(query)));
    return `<p class="studio-toolbox-count">${matches.length} of ${state.catalog.operators.length} tools</p>
      <div class="studio-toolbox-list">${matches.map(tool => `<article><div><strong>${esc(tool.label)}</strong>
        <small>${esc(categoryLabel(tool.category))}${tool.opens_dialog ? ' · Opens a Blender dialog' : ''}</small></div>
        <button type="button" class="vw-btn" data-toolbox="queue" data-operator="${esc(tool.key)}"
          aria-label="Queue ${esc(tool.label)} in Blender" ${state.catalog.connected && !state.queueing ? '' : 'disabled'}>Queue in Blender</button>
      </article>`).join('') || '<p>No tools match this search.</p>'}</div>`;
  }

  const receiptText = () => state.action ? esc(state.action.text) : '';
  function paint(scope = current()) {
    if (!scope) return;
    scope.querySelector('[data-toolbox-connection]').textContent = connection();
    scope.querySelector('[data-toolbox-category]').innerHTML = categoryOptions();
    scope.querySelector('[data-toolbox-catalog]').innerHTML = catalogContent();
    scope.querySelector('[data-toolbox-result]').textContent = state.action?.text || '';
    scope.querySelector('[data-toolbox-workstation]').innerHTML = workstationContent(scope.dataset.sceneId);
  }

  async function load() {
    if (state.loading) return;
    state.loading = true;
    state.error = '';
    paint();
    try {
      const response = await nevaeh.execute({capability: 'studio.workspace.blender.bridge.catalog', payload: {}});
      state.catalog = response.result;
    } catch (error) {
      state.error = error.message;
    } finally {
      state.loading = false;
      paint();
    }
  }

  const csrf = () => ({'X-CSRF-Token': host.dataset.csrfToken, Accept: 'application/json'});
  async function post(url, payload) {
    const response = await fetch(url, {method: 'POST', credentials: 'same-origin', headers: {...csrf(), 'Content-Type': 'application/json'}, body: JSON.stringify(payload)});
    const result = await response.json();
    if (!response.ok || result.status === 'failed') throw Error(result.error || result.text || 'Studio could not complete this request.');
    return result;
  }

  async function monitor(id, attempt = 0) {
    if (state.action?.id !== id || attempt >= 220) return;
    try {
      const response = await fetch('/dashboard/nevaeh/actions/' + id, {credentials: 'same-origin', headers: csrf()});
      if (!response.ok) throw Error('Could not load the Blender receipt. Check Nevaeh for its status.');
      const receipt = await response.json();
      if (state.action?.id !== id) return;
      state.action.text = receipt.error || receipt.result?.text || 'Blender request ' + receipt.status + '.';
      paint();
      if (['pending', 'queued', 'running', 'dispatched'].includes(receipt.status)) setTimeout(() => monitor(id, attempt + 1), 3000);
    } catch (error) {
      if (state.action?.id === id) {
        state.action.text = error.message;
        paint();
      }
    }
  }

  async function queue(key) {
    if (state.queueing || !state.catalog?.connected || !/^[a-z0-9_]+$/.test(key) ||
        !state.catalog.operators.some(tool => tool.key === key)) return;
    state.queueing = true;
    state.action = {text: 'Queueing tool in Blender…'};
    paint();
    const draft = state.options;
    try {
      let properties = {};
      if (draft.trim()) {
        try { properties = JSON.parse(draft); }
        catch { throw Error('Enter valid JSON for the operator properties.'); }
        if (!properties || typeof properties !== 'object' || Array.isArray(properties)) throw Error('Operator properties must be a JSON object.');
      }
      const result = await post('/dashboard/nevaeh/ask', {q: '/blender run ' + key + ' ' + JSON.stringify(properties),
        agent: 'nevaeh', mode: 'operate', request_key: crypto.randomUUID()});
      state.action = {id: result.action_id, text: result.text || 'Open the Nevaeh Bridge panel to run the tool.'};
      if (state.options === draft && Number.isSafeInteger(result.action_id)) {
        state.options = '';
        const field = current()?.querySelector('[data-toolbox-options]');
        if (field) field.value = '';
      }
      if (Number.isSafeInteger(result.action_id)) monitor(result.action_id);
    } catch (error) {
      state.action = {text: error.message};
    } finally {
      state.queueing = false;
      paint();
    }
  }

  async function startWorkstation(sceneId) {
    if (!Number.isSafeInteger(sceneId) || sceneId < 1 || !state.catalog?.workstation_available || workstations.get(sceneId)?.pending) return;
    if (!workstationKeys.has(sceneId)) workstationKeys.set(sceneId, crypto.randomUUID());
    workstations.set(sceneId, {pending: true});
    paint();
    try {
      const result = await post('/dashboard/studio/workstations?site_id=' + site, {scene_id: sceneId, request_key: workstationKeys.get(sceneId)});
      if (typeof result.url !== 'string' || !result.url.startsWith('/dashboard/studio/workstations/')) throw Error('Studio did not return a workstation link.');
      workstations.set(sceneId, {url: result.url});
    } catch (error) {
      workstations.set(sceneId, {error: error.message});
    }
    paint();
  }

  app.addEventListener('click', event => {
    const button = event.target.closest('[data-toolbox]');
    if (!button) return;
    if (button.dataset.toolbox === 'refresh') load();
    if (button.dataset.toolbox === 'queue') queue(button.dataset.operator);
    if (button.dataset.toolbox === 'workstation') startWorkstation(Number(button.closest('[data-studio-toolbox]').dataset.sceneId));
  });
  app.addEventListener('input', event => {
    if (event.target.matches('[data-toolbox-options]')) {
      state.options = event.target.value;
      return;
    }
    if (!event.target.matches('[data-toolbox-search]')) return;
    state.query = event.target.value;
    current().querySelector('[data-toolbox-catalog]').innerHTML = catalogContent();
  });
  app.addEventListener('change', event => {
    if (!event.target.matches('[data-toolbox-category]')) return;
    state.category = event.target.value;
    current().querySelector('[data-toolbox-catalog]').innerHTML = catalogContent();
  });
  window.LightekStudioToolbox = {view};
})();
