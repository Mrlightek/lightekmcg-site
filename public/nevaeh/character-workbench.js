(() => {
  const $ = id => document.getElementById(id);
  const dialog = $('character-workbench');
  if (!dialog) return;

  const siteField = $('character-site');
  const portrait = $('character-portrait');
  const status = $('character-workbench-status');
  const artworkForm = $('character-artwork');
  const look = $('character-artwork-look');
  const faceBody = $('character-face-body');
  const portraitStyle = $('character-portrait-render-style');
  const previewPanel = $('character-preview-panel');
  const previewRoot = $('character-rig-preview');
  const illustrationForm = $('character-illustration-form');
  const illustrationReview = $('character-illustration-review');
  const illustrationApproval = $('character-illustration-approve');
  const illustrationRevision = $('character-illustration-revision');
  const markNames = ['viewer-left lip corner', 'viewer-right lip corner', 'inside edge of the upper lip', 'inside edge of the lower lip'];
  const marks = [];
  const markRoot = $('character-portrait-mark-image');
  let markedImage = '';
  let approvedIllustration = '';
  let selectionNeedsApproval = false;
  const artworkLayers = [...artworkForm.querySelectorAll('[data-artwork-layer]')];
  const prefix = '/dashboard/studio-broadcasting';
  const csrf = document.querySelector('meta[name="csrf-token"]')?.content;
  const pending = new Set(['uploaded', 'processing']);
  const libraryFilter = $('character-library-filter');
  const librarySearch = $('character-library-search');
  const organizeButton = $('character-organize');
  const organizeControls = $('character-organize-controls');
  const archiveButton = $('character-archive-selected');
  const loadOlderButton = $('character-load-older');
  const viewButtons = [...dialog.querySelectorAll('[data-character-view]')];
  const picked = new Set();
  let assets = [];
  let archivedAssets = [];
  let activeCursor;
  let archivedCursor;
  let activeTailLoaded = false;
  let archiveLoaded = false;
  let visibleLimit = 24;
  let organizing = false;
  let libraryLoading = false;
  let selected = '';
  let followImage = null;
  let followCutout = null;
  let followIllustration = null;
  let reviewedIllustration = null;
  let timer;
  let busy = false;
  let loading = false;
  let generation = 0;

  const text = (value, tag = 'p') => {
    const node = document.createElement(tag);
    node.textContent = value;
    return node;
  };
  const url = (path, site = siteField.value) => prefix + path + '?site_id=' + encodeURIComponent(site);
  const assetUrl = (asset, flavor) => url('/assets/' + asset.id + '/' + flavor);
  const requestKey = () => crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)),
    value => value.toString(16).padStart(2, '0')).join('');

  async function post(path, body) {
    const headers = {Accept: 'application/json', 'X-CSRF-Token': csrf};
    if (!(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(body);
    }
    const response = await fetch(url(path), {method: 'POST', credentials: 'same-origin', headers, body});
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.status === 'failed') throw Error(data.error || data.message || 'Studio request failed (' + response.status + ').');
    return data.result || data;
  }

  function call(action, payload = {}) {
    return post('/execute', {capability: 'studio.workspace.' + action, payload});
  }

  function updateButtons() {
    const disabled = busy || !siteField.value;
    siteField.disabled = busy;
    for (const form of [ $('character-upload'), $('character-image-form'), $('character-build'), artworkForm ]) {
      for (const button of form.querySelectorAll('button')) button.disabled = disabled;
    }
    $('character-revise-image').disabled = disabled || !portrait.value;
    $('character-open-cutout').disabled = disabled;
    if ($('character-illustrate')) $('character-illustrate').disabled = disabled || !portrait.value;
    if (illustrationRevision) $('character-illustration-revision-submit').disabled = disabled;
    $('character-artwork-submit').disabled = disabled || !portrait.value || (look.value === 'portrait' && (marks.length !== 4 || selectionNeedsApproval));
    $('character-build-submit').disabled = disabled || (
      (!$('character-parent').value || $('character-replace').checked) && !portrait.value
    );
    organizeButton.disabled = disabled;
    libraryFilter.disabled = disabled;
    librarySearch.disabled = disabled;
    updateOrganize();
  }

  function showView(view) {
    for (const button of viewButtons) {
      const active = button.dataset.characterView === view;
      button.setAttribute('aria-pressed', String(active));
      $(button.getAttribute('aria-controls')).hidden = !active;
    }
    $('character-reference-bar').hidden = view === 'library';
    dialog.scrollTop = 0;
    if (view === 'library' && libraryFilter.value === 'archived') loadArchive();
  }

  function renderReference() {
    const root = $('character-reference-preview');
    root.replaceChildren();
    const asset = assets.find(row => String(row.id) === portrait.value);
    if (look.value === 'portrait') renderMarks(asset);
    if (!asset) return;
    const image = document.createElement('img');
    image.alt = asset.name;
    image.src = assetUrl(asset, asset.proxy_url ? 'proxy' : 'original');
    root.append(image);
  }

  function clearRevision() {
    $('character-build').reset();
    $('character-parent').value = '';
    $('character-base').hidden = true;
    $('character-replace-row').hidden = true;
    $('character-build-clear').hidden = true;
    $('character-build-submit').textContent = 'Build template Cast rig';
    updateButtons();
  }

  function reviseCast(asset) {
    showView('build');
    $('character-build').closest('details').open = true;
    clearRevision();
    const build = asset.metadata.performer_build;
    $('character-parent').value = asset.id;
    $('character-name').value = (asset.name + ' · revision').slice(0, 160);
    for (const key of ['skin', 'wardrobe', 'hair']) $('character-' + key).value = build[key];
    $('character-hair-style').value = build.hair_style || 'curls';
    $('character-base').textContent = 'From ' + asset.name + ' · Cast #' + asset.id;
    $('character-base').hidden = false;
    $('character-replace-row').hidden = false;
    $('character-build-clear').hidden = false;
    $('character-build-submit').textContent = 'Save new Cast revision';
    $('character-name').focus();
    updateButtons();
  }

  function selectPortrait(id) {
    portrait.value = String(id);
    selected = portrait.value;
    renderReference();
    updateButtons();
  }

  function illustrationError(asset) {
    if (asset.error?.includes('Setup Artwork Engine')) {
      return 'The local Artwork Engine was unavailable. Finish Setup Artwork Engine in Blender, then generate a new version.';
    }
    return 'The local Artwork Engine did not finish this illustration. Generate a new version from the source to retry.';
  }

  function showReviewImage(root, label, src) {
    const image = document.createElement('img');
    image.alt = label;
    const open = text('Open full-size image', 'a');
    open.setAttribute('aria-label', 'Open full-size ' + label.toLowerCase());
    open.href = src;
    open.target = '_blank';
    open.rel = 'noopener';
    const progress = text('Loading ' + label.toLowerCase() + '…');
    progress.setAttribute('role', 'status');
    root.replaceChildren(progress);
    return new Promise(resolve => {
      image.onload = () => {
        progress.replaceWith(image, open);
        resolve(true);
      };
      image.onerror = () => {
        progress.textContent = label + ' could not be loaded. Reopen the preview to try again.';
        resolve(false);
      };
      image.src = src;
    });
  }

  async function reviewIllustration(asset) {
    reviewedIllustration = asset;
    illustrationApproval.disabled = true;
    illustrationApproval.hidden = asset.status !== 'ready' || ![...look.options].some(option => option.value === 'portrait');
    $('character-illustration-title').textContent = 'Illustration #' + asset.id;
    $('character-illustration-review-status').textContent = '';
    if (illustrationRevision) {
      $('character-illustration-revision-direction').value = asset.metadata.illustration_direction || '';
      $('character-illustration-revision-style').value = 'closer';
    }
    illustrationReview.showModal();
    const source = showReviewImage($('character-illustration-source'), 'Source photo',
      assetUrl(asset, 'illustration-reference'));
    const output = $('character-illustration-output');
    if (asset.status === 'failed') {
      output.replaceChildren(text(illustrationError(asset)));
      return;
    }
    const displayed = await Promise.all([source, showReviewImage(output, 'Generated illustration',
      assetUrl(asset, asset.url ? 'original' : 'proxy'))]);
    if (illustrationReview.open && reviewedIllustration === asset) {
      illustrationApproval.disabled = displayed.includes(false);
    }
  }

  function render() {
    const choices = assets.filter(asset => asset.kind === 'image' && asset.status === 'ready' && (asset.proxy_url || asset.url));
    portrait.replaceChildren(new Option('Choose a saved image', ''));
    for (const asset of choices) portrait.add(new Option(asset.name + ' · #' + asset.id, asset.id));
    if (followImage && choices.some(asset => String(asset.id) === followImage)) {
      selected = followImage;
      followImage = null;
    }
    const cutout = assets.find(asset => String(asset.id) === followCutout && !pending.has(asset.status));
    if (cutout) {
      followCutout = null;
      if (cutout.status === 'ready') {
        selected = String(cutout.id);
        status.textContent = 'Head cutout #' + cutout.id + ' is ready and selected.';
      } else {
        status.textContent = cutout.error || 'Studio could not prepare the head cutout.';
      }
    }
    const finished = assets.find(asset => String(asset.id) === followIllustration && !pending.has(asset.status));
    if (finished) {
      status.textContent = 'Illustration #' + finished.id + (finished.status === 'ready'
        ? ' is ready to preview. Open it below to compare it with the source.' : ' failed. Open it below to review and retry.');
      followIllustration = null;
    }
    portrait.value = choices.some(asset => String(asset.id) === selected) ? selected : '';
    if (cutout?.status === 'ready' && [...look.options].some(option => option.value === 'portrait')) {
      look.value = 'portrait';
      describeArtworkLook();
    }
    const selectedBody = faceBody.value;
    faceBody.replaceChildren(new Option('Face rig only', ''));
    for (const asset of assets) {
      if (asset.status === 'ready' && asset.native_url && asset.metadata?.face_mount_body) {
        faceBody.add(new Option(asset.name + ' · #' + asset.id, asset.id));
      }
    }
    if ([...faceBody.options].some(option => option.value === selectedBody)) faceBody.value = selectedBody;
    for (const layer of artworkLayers) {
      const current = layer.value;
      layer.replaceChildren(new Option('Choose a saved image', ''));
      for (const asset of choices) layer.add(new Option(asset.name + ' · #' + asset.id, asset.id));
      layer.value = choices.some(asset => String(asset.id) === current) ? current : '';
    }
    renderReference();
    renderLibrary();
    updateButtons();
  }

  function libraryResults() {
    const filter = libraryFilter.value;
    const query = librarySearch.value.trim().toLowerCase();
    const list = filter === 'archived' ? archivedAssets : assets;
    return list.filter(asset => {
      const matches = filter === 'images' ? asset.kind === 'image'
        : filter === 'rigs' ? asset.kind === 'blend' : filter === 'failed' ? asset.status === 'failed' : true;
      return matches && (!query || asset.name.toLowerCase().includes(query) || String(asset.id) === query.replace(/^#/, ''));
    });
  }

  function updateOrganize() {
    const archived = libraryFilter.value === 'archived';
    organizeControls.hidden = !organizing;
    organizeButton.setAttribute('aria-pressed', String(organizing));
    archiveButton.textContent = archived ? 'Restore selected' : 'Archive selected';
    archiveButton.disabled = busy || !picked.size;
    $('character-organize-count').textContent = picked.size + ' selected';
    $('character-select-visible').disabled = busy || !libraryResults().slice(0, visibleLimit).some(asset => asset.metadata?.can_organize);
    $('character-clear-selection').disabled = busy || !picked.size;
    for (const checkbox of $('character-assets').querySelectorAll('.character-asset-selection input')) {
      checkbox.disabled = busy;
    }
  }

  function renderLibrary() {
    const list = $('character-assets');
    list.replaceChildren();
    const archived = libraryFilter.value === 'archived';
    const matches = libraryResults();
    for (const asset of matches.slice(0, visibleLimit)) {
      const row = document.createElement('article');
      const metadata = asset.metadata || {};
      const artworkKind = metadata.portrait_performance ? 'Portrait performance' : metadata.photo_artwork ? 'Photo artwork'
        : metadata.grease_pencil ? 'Grease Pencil' : null;
      const kind = artworkKind || (metadata.registered_cast ? 'Cast' : asset.kind === 'blend' ? 'Rig' : 'Image');
      const phase = metadata.artwork_phase || metadata.performer_phase || metadata.ai_phase || asset.status;
      if (organizing && metadata.can_organize) {
        const label = text('Select #' + asset.id, 'label');
        label.className = 'character-asset-selection';
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = picked.has(asset.id);
        checkbox.setAttribute('aria-label', 'Select ' + asset.name + ' #' + asset.id);
        checkbox.onchange = () => {
          if (checkbox.checked && picked.size === 100) {
            checkbox.checked = false;
            status.textContent = 'Archive or restore up to 100 assets at a time.';
            return;
          }
          if (checkbox.checked) picked.add(asset.id);
          else picked.delete(asset.id);
          updateOrganize();
        };
        label.prepend(checkbox);
        row.append(label);
      }
      const caption = text(kind + ' #' + asset.id + ' · ' + phase.replaceAll('_', ' '), 'small');
      caption.className = 'character-asset-caption';
      caption.dataset.status = asset.status;
      row.append(text(asset.name, 'strong'), caption);
      const details = document.createElement('details');
      details.append(text(asset.error ? 'Failure details' : 'Details', 'summary'));
      if (metadata.reference_asset_id) details.append(text(
        (metadata.portrait_illustration ? 'Source image #' : 'Revision of image #') + metadata.reference_asset_id, 'small'));
      if (metadata.illustration_revision_of_id) details.append(text('Revision of illustration #' + metadata.illustration_revision_of_id, 'small'));
      if (metadata.revision_of_asset_id) details.append(text('Revision of Cast #' + metadata.revision_of_asset_id, 'small'));
      if (metadata.face_body_asset_id) details.append(text('Mounted on Cast #' + metadata.face_body_asset_id, 'small'));
      if (asset.error) details.append(text(metadata.portrait_illustration ? illustrationError(asset) : asset.error));
      if (details.children.length > 1) row.append(details);
      if (archived || organizing) {
        list.append(row);
        continue;
      }
      if (asset.kind === 'image' && (asset.proxy_url || asset.url) && asset.status === 'ready') {
        const preview = document.createElement('img');
        preview.alt = asset.name;
        preview.src = assetUrl(asset, asset.thumbnail_url ? 'thumbnail' : asset.proxy_url ? 'proxy' : 'original');
        preview.loading = 'lazy';
        const button = text(metadata.portrait_illustration ? 'Preview illustration' : 'Use as portrait', 'button');
        button.type = 'button';
        button.className = 'btn';
        button.onclick = () => {
          if (metadata.portrait_illustration) reviewIllustration(asset);
          else {
            selectPortrait(asset.id);
            showView('portraits');
          }
        };
        row.append(preview, button);
      }
      if (metadata.portrait_illustration && asset.status === 'failed') {
        const button = text('Review failed illustration', 'button');
        button.type = 'button';
        button.className = 'btn';
        button.onclick = () => reviewIllustration(asset);
        row.append(button);
      }
      if (metadata.registered_cast && asset.native_url && asset.status === 'ready') {
        if (asset.proxy_url) {
          const inspect = text('Preview rig', 'button');
          inspect.type = 'button';
          inspect.className = 'btn';
          inspect.onclick = async () => {
            const label = asset.name + ' · ' + (metadata.performer_build ? 'Template rig' : 'Cast rig') + ' #' + asset.id;
            $('character-preview-label').textContent = label;
            previewPanel.hidden = false;
            const preview = document.createElement('div');
            preview.dataset.assetPreview = assetUrl(asset, 'proxy');
            preview.setAttribute('aria-label', asset.name + ' preview');
            const progress = text('Loading ' + asset.name + '…');
            progress.setAttribute('role', 'status');
            preview.append(progress);
            previewRoot.replaceChildren(preview);
            try {
              await import('/lightek/asset-preview.js?v=2');
              if (preview.isConnected) previewPanel.scrollIntoView({block: 'nearest'});
            } catch {
              progress.textContent = 'Browser preview is unavailable. Download the packed rig to review it.';
            }
          };
          row.append(inspect);
        }
        const link = text('Download Blender rig', 'a');
        link.href = assetUrl(asset, 'native');
        link.download = 'cast-' + asset.id + '.blend';
        row.append(link);
      }
      if (metadata.portrait_preview && asset.proxy_url && asset.status === 'ready') {
        const player = document.createElement('video');
        player.controls = true;
        player.playsInline = true;
        player.preload = 'metadata';
        player.src = assetUrl(asset, 'proxy');
        player.setAttribute('aria-label', asset.name + ' · rendered portrait preview');
        row.append(player);
      }
      if (artworkKind && asset.native_url && asset.status === 'ready') {
        const original = assets.find(image => image.id === metadata.photo_source_id && image.kind === 'image' &&
          image.status === 'ready' && (image.thumbnail_url || image.proxy_url || image.url));
        if (original) {
          const reference = document.createElement('img');
          reference.alt = asset.name + ' · uploaded photo';
          reference.src = assetUrl(original, original.thumbnail_url ? 'thumbnail' : original.proxy_url ? 'proxy' : 'original');
          reference.loading = 'lazy';
          row.append(reference);
        }
        const link = text(metadata.portrait_performance ? 'Download portrait performance rig'
          : metadata.photo_artwork ? 'Download photo artwork' : 'Download Grease Pencil project', 'a');
        link.href = assetUrl(asset, 'native');
        link.download = 'artwork-' + asset.id + '.blend';
        row.append(link);
      }
      if (artworkKind && asset.status === 'failed') {
        const retry = text('Retry artwork build', 'button');
        retry.type = 'button';
        retry.className = 'btn';
        retry.onclick = () => run(async () => {
          await call('artwork.retry', {asset_id: asset.id});
          status.textContent = 'Artwork #' + asset.id + ' queued for retry.';
        });
        row.append(retry);
      }
      if (metadata.can_revise) {
        const button = text('Revise Cast', 'button');
        button.type = 'button';
        button.className = 'btn';
        button.onclick = () => reviseCast(asset);
        row.append(button);
      }
      if (asset.status === 'failed' && metadata.performer_build) {
        const retry = text('Retry build', 'button');
        retry.type = 'button';
        retry.className = 'btn';
        retry.onclick = () => run(async () => {
          await call('cast.retry', {asset_id: asset.id});
          status.textContent = 'Cast #' + asset.id + ' queued for retry.';
        });
        row.append(retry);
      }
      list.append(row);
    }
    if (!matches.length) {
      list.append(text(libraryLoading ? 'Loading assets…' : archived ? 'No archived assets match this view.' :
        librarySearch.value || libraryFilter.value !== 'active' ? 'No active assets match this view.' :
          'Your active library is empty. Open Portraits to add an image.'));
    }
    loadOlderButton.hidden = matches.length <= visibleLimit && !(archived ? archivedCursor : activeCursor);
    loadOlderButton.disabled = libraryLoading || busy;
    updateOrganize();
  }

  async function refresh() {
    if (!dialog.open || !siteField.value || loading) return;
    const activeGeneration = generation;
    loading = true;
    clearTimeout(timer);
    try {
      const data = await call('assets.list', {surface: 'character_design'});
      if (activeGeneration !== generation || !dialog.open) return;
      const fresh = data.assets;
      const lastId = fresh.at(-1)?.id;
      const older = activeTailLoaded && lastId ? assets.filter(asset => asset.id < lastId) : [];
      const nextAssets = [...fresh, ...older];
      const changed = JSON.stringify(assets) !== JSON.stringify(nextAssets);
      assets = nextAssets;
      if (!activeTailLoaded) activeCursor = data.next_before;
      if (changed || followImage || followCutout || followIllustration) render();
      else loadOlderButton.hidden = libraryResults().length <= visibleLimit &&
        !(libraryFilter.value === 'archived' ? archivedCursor : activeCursor);
      timer = setTimeout(refresh, assets.some(asset => pending.has(asset.status)) ? 2500 : 10000);
    } catch (error) {
      if (activeGeneration === generation) status.textContent = error.message;
    } finally {
      loading = false;
      if (activeGeneration !== generation && dialog.open) refresh();
    }
  }

  async function loadArchive() {
    if (archiveLoaded || libraryLoading || !siteField.value) return;
    libraryLoading = true;
    const revision = generation;
    renderLibrary();
    try {
      const data = await call('assets.list', {surface: 'character_design', archived: true});
      if (revision !== generation || !dialog.open) return;
      archivedAssets = data.assets;
      archivedCursor = data.next_before;
      archiveLoaded = true;
    } catch (error) {
      if (revision === generation) status.textContent = error.message;
    } finally {
      libraryLoading = false;
      if (dialog.open) renderLibrary();
      if (revision !== generation && dialog.open && libraryFilter.value === 'archived') loadArchive();
    }
  }

  async function loadOlder() {
    if (libraryLoading || busy || !siteField.value) return;
    const archived = libraryFilter.value === 'archived';
    const before = archived ? archivedCursor : activeCursor;
    visibleLimit += 24;
    if (libraryResults().length >= visibleLimit || !before) {
      renderLibrary();
      return;
    }
    libraryLoading = true;
    const revision = generation;
    try {
      const data = await call('assets.list', {surface: 'character_design', before, ...(archived ? {archived: true} : {})});
      if (revision !== generation || !dialog.open) return;
      if (archived) {
        const seen = new Set(archivedAssets.map(asset => asset.id));
        archivedAssets = [...archivedAssets, ...data.assets.filter(asset => !seen.has(asset.id))];
        archivedCursor = data.next_before;
      } else {
        const seen = new Set(assets.map(asset => asset.id));
        assets = [...assets, ...data.assets.filter(asset => !seen.has(asset.id))];
        activeCursor = data.next_before;
        activeTailLoaded = true;
      }
    } catch (error) {
      if (revision === generation) status.textContent = error.message;
    } finally {
      libraryLoading = false;
      if (dialog.open) {
        render();
        if (libraryFilter.value === 'archived' && !archiveLoaded) loadArchive();
      }
    }
  }

  async function run(fn) {
    if (busy || !siteField.value) return;
    busy = true;
    updateButtons();
    status.textContent = 'Submitting to Studio…';
    try {
      await fn();
      await refresh();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      busy = false;
      updateButtons();
    }
  }

  function openWorkbench() {
    if (dialog.open) return;
    dialog.showModal();
    const noWorkspace = !siteField.options.length;
    const setup = $('character-studio-setup');
    setup.hidden = !noWorkspace;
    siteField.disabled = noWorkspace;
    status.textContent = noWorkspace ? 'No Studio workspace is available. Open Studio to set one up.' : '';
    showView('library');
    updateButtons();
    refresh();
  }
  const cutoutEditor = window.LightekHeadCutout($('character-head-cutout'), async file => {
    if (busy || !siteField.value) throw Error('Studio is busy. Try saving again shortly.');
    busy = true;
    updateButtons();
    try {
      const result = await uploadPortrait(file);
      followCutout = String(result.asset_id);
      status.textContent = 'Head cutout #' + result.asset_id + ' saved. Studio is preparing it.';
      await refresh();
      showView('build');
    } finally {
      busy = false;
      updateButtons();
    }
  });
  $('character-open-cutout').onclick = () => {
    const asset = assets.find(row => String(row.id) === portrait.value);
    cutoutEditor.open(asset && {name: asset.name, url: assetUrl(asset, 'cutout-source')});
  };
  $('open-character-workbench').onclick = openWorkbench;
  for (const button of viewButtons) button.onclick = () => showView(button.dataset.characterView);
  const query = new URLSearchParams(location.search);
  if (query.get('character_design') === '1') {
    const requestedSite = query.get('character_site_id');
    if ([...siteField.options].some(option => option.value === requestedSite)) siteField.value = requestedSite;
    openWorkbench();
  }
  $('character-workbench-close').onclick = () => dialog.close();
  dialog.onclose = () => {
    clearTimeout(timer);
    illustrationReview.close();
    cutoutEditor.close();
    closeRigPreview();
  };
  $('character-refresh').onclick = () => {
    if (libraryFilter.value === 'archived') {
      archiveLoaded = false;
      loadArchive();
    } else refresh();
  };
  function resetLibrarySelection() {
    picked.clear();
    visibleLimit = 24;
    closeRigPreview();
  }
  libraryFilter.onchange = () => {
    resetLibrarySelection();
    renderLibrary();
    if (libraryFilter.value === 'archived') loadArchive();
  };
  librarySearch.oninput = () => {
    resetLibrarySelection();
    renderLibrary();
  };
  organizeButton.onclick = () => {
    organizing = !organizing;
    picked.clear();
    closeRigPreview();
    renderLibrary();
  };
  $('character-clear-selection').onclick = () => {
    picked.clear();
    renderLibrary();
  };
  $('character-select-visible').onclick = () => {
    for (const asset of libraryResults().slice(0, visibleLimit)) {
      if (asset.metadata?.can_organize && picked.size < 100) picked.add(asset.id);
    }
    renderLibrary();
  };
  loadOlderButton.onclick = loadOlder;
  archiveButton.onclick = () => run(async () => {
    const ids = [...picked];
    const archived = libraryFilter.value !== 'archived';
    await call('assets.archive', {asset_ids: ids, archived});
    generation++;
    picked.clear();
    if (archived) {
      assets = assets.filter(asset => !ids.includes(asset.id));
      if (ids.includes(Number(selected))) selected = '';
      if (ids.includes(Number(approvedIllustration))) approvedIllustration = '';
      if (ids.includes(Number($('character-parent').value))) clearRevision();
    } else {
      archivedAssets = archivedAssets.filter(asset => !ids.includes(asset.id));
    }
    archiveLoaded = false;
    render();
    if (!archived) await loadArchive();
    status.textContent = ids.length + (ids.length === 1 ? ' asset ' : ' assets ') +
      (archived ? 'archived. Restore from Archived.' : 'restored to the active library.');
  });
  siteField.onchange = () => {
    generation++;
    selected = '';
    followImage = null;
    followCutout = null;
    followIllustration = null;
    closeRigPreview();
    status.textContent = '';
    assets = [];
    archivedAssets = [];
    activeCursor = archivedCursor = undefined;
    activeTailLoaded = archiveLoaded = false;
    organizing = false;
    libraryFilter.value = 'active';
    librarySearch.value = '';
    resetLibrarySelection();
    artworkForm.reset();
    marks.length = 0;
    markedImage = '';
    approvedIllustration = '';
    describeArtworkLook();
    clearRevision();
    render();
    refresh();
  };
  portrait.onchange = () => selectPortrait(portrait.value);
  $('character-replace').onchange = updateButtons;
  $('character-build-clear').onclick = clearRevision;

  async function uploadPortrait(file) {
    if (!file || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
      throw Error('Choose a JPEG, PNG or WebP portrait up to 10 MB.');
    }
    const body = new FormData();
    body.append('file', file);
    body.append('purpose', 'studio_asset');
    const upload = await post('/uploads', body);
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(upload.content_type)) throw Error('Choose a JPEG, PNG or WebP image.');
    return call('asset.import', {signed_id: upload.signed_id, name: file.name.slice(0, 160), request_key: requestKey()});
  }

  $('character-upload').onsubmit = event => {
    event.preventDefault();
    run(async () => {
      const result = await uploadPortrait($('character-file').files[0]);
      followImage = String(result.asset_id);
      $('character-upload').reset();
      status.textContent = 'Image #' + result.asset_id + ' uploaded. Studio is preparing it.';
    });
  };

  async function queueIllustration(input) {
    const result = await call('artwork.illustrate', {...input, request_key: requestKey()});
    followIllustration = String(result.asset_id);
    status.textContent = 'Illustration #' + result.asset_id + ' queued. Review it in Library when it is ready.';
    showView('library');
  }

  if (illustrationForm) illustrationForm.onsubmit = event => {
    event.preventDefault();
    run(() => queueIllustration({
      image_id: Number(portrait.value),
      direction: $('character-illustration-direction').value.trim(),
      style: $('character-illustration-style').value
    }));
  };

  $('character-illustration-close').onclick = () => illustrationReview.close();
  illustrationApproval.onclick = () => {
    if (illustrationApproval.disabled || !reviewedIllustration) return;
    const asset = reviewedIllustration;
    illustrationReview.close();
    approvedIllustration = String(asset.id);
    selectPortrait(asset.id);
    showView('build');
    look.value = 'portrait';
    $('character-artwork-name').value = asset.name.slice(0, 160);
    describeArtworkLook();
    $('character-artwork-name').focus();
    $('studio-artwork').scrollIntoView({block: 'nearest'});
  };
  if (illustrationRevision) illustrationRevision.onsubmit = event => {
    event.preventDefault();
    if (busy || !reviewedIllustration) return;
    const feedback = $('character-illustration-review-status');
    feedback.textContent = 'Submitting to Studio…';
    run(async () => {
      try {
        await queueIllustration({
          revision_of_illustration_id: reviewedIllustration.id,
          direction: $('character-illustration-revision-direction').value.trim(),
          style: $('character-illustration-revision-style').value
        });
        illustrationReview.close();
      } catch (error) {
        feedback.textContent = error.message;
        throw error;
      }
    });
  };

  $('character-image-form').onsubmit = event => {
    event.preventDefault();
    const revise = event.submitter?.value === 'revise';
    run(async () => {
      const prompt = $('character-image-prompt').value.trim();
      if (!prompt || (revise && !portrait.value)) throw Error('Enter your direction and choose a reference for a revision.');
      const project = await call('project.create', {name: 'Character concepts', request_key: 'nevaeh-character-concepts-' + siteField.value});
      const inventory = await call('ai.status', {scene_id: project.scene_id});
      const worker = inventory.genesis_workers?.find(row => row.image);
      const recipe = revise ? 'image_revision' : 'image';
      if (!worker || !inventory.recipes?.some(row => row.id === recipe && row.ready)) {
        throw Error(inventory.reason || 'This Studio site needs a configured image worker with the requested recipe.');
      }
      const payload = {scene_id: project.scene_id, recipe, prompt, genesis_worker_id: worker.id, quality_profile: 'economy', request_key: requestKey()};
      if (revise) payload.input_asset_id = Number(portrait.value);
      else payload.aspect_ratio = '1:1';
      const result = await call('ai.generate', payload);
      followImage = String(result.asset_id);
      status.textContent = (revise ? 'Image revision' : 'Portrait') + ' #' + result.asset_id + ' queued.';
    });
  };

  function closeRigPreview() {
    previewPanel.hidden = true;
    previewRoot.replaceChildren();
  }

  function renderMarks(asset) {
    const id = asset ? String(asset.id) : '';
    if (markedImage !== id) {
      markedImage = id;
      marks.length = 0;
    }
    const prompt = $('character-portrait-mark-prompt');
    selectionNeedsApproval = Boolean(asset?.metadata?.portrait_illustration && id !== approvedIllustration);
    prompt.textContent = !asset ? 'Choose a portrait first.' : selectionNeedsApproval
      ? 'Open Preview illustration below to review and approve it.' : marks.length === 4
      ? 'Four marks placed. Build the portrait rig to test the mouth and head controls.'
      : 'Click the ' + markNames[marks.length] + '.';
    markRoot.replaceChildren();
    if (!asset || selectionNeedsApproval) return;
    const overlay = document.createElement('div');
    const image = document.createElement('img');
    image.alt = asset.name + ' · place lip marks';
    image.src = assetUrl(asset, asset.proxy_url ? 'proxy' : 'original');
    function addDot(mark) {
      const dot = document.createElement('span');
      dot.style.left = mark[0] * 100 + '%';
      dot.style.top = mark[1] * 100 + '%';
      dot.setAttribute('aria-hidden', 'true');
      overlay.append(dot);
    }
    image.onclick = event => {
      if (marks.length === 4) return;
      const bounds = image.getBoundingClientRect();
      const x = (event.clientX - bounds.left) / bounds.width;
      const y = (event.clientY - bounds.top) / bounds.height;
      if (x <= 0 || x >= 1 || y <= 0 || y >= 1) return;
      marks.push([x, y]);
      addDot(marks.at(-1));
      prompt.textContent = marks.length === 4 ? 'Four marks placed. Build the portrait rig to test the mouth and head controls.'
        : 'Click the ' + markNames[marks.length] + '.';
      updateButtons();
    };
    overlay.append(image);
    for (const mark of marks) addDot(mark);
    markRoot.append(overlay);
  }

  function describeArtworkLook() {
    const photo = look.value === 'photo';
    const performance = look.value === 'portrait';
    $('character-artwork-options').hidden = performance;
    $('character-artwork-layer-options').hidden = performance;
    $('character-portrait-marks').hidden = !performance;
    const toon = performance && portraitStyle.value === 'toon';
    $('character-portrait-toon-controls').hidden = !toon;
    $('character-portrait-toon-strength').disabled = !toon;
    $('character-portrait-ink-width').disabled = !toon;
    $('character-artwork-submit').textContent = performance ? 'Build portrait performance rig'
      : photo ? 'Build photo artwork' : 'Build Grease Pencil artwork';
    $('character-artwork-look-note').textContent = performance
      ? 'Uses the installed Lightek Blender add-on to animate the original portrait. Mark the lips on the photo to fit the controls.'
      : photo ? 'Keep the face, hair, colors, and background in the image. Transparent PNGs keep their cutout edges.'
      : 'Trace visible edges into editable monochrome strokes and include the color photo as a reference.';
    if (performance) renderMarks(assets.find(row => String(row.id) === portrait.value));
    updateButtons();
  }

  $('character-portrait-clear-marks').onclick = () => {
    marks.length = 0;
    describeArtworkLook();
  };
  $('character-preview-close').onclick = closeRigPreview;
  look.onchange = describeArtworkLook;
  portraitStyle.onchange = describeArtworkLook;
  artworkForm.onsubmit = event => {
    event.preventDefault();
    run(async () => {
      const performance = look.value === 'portrait';
      const layers = performance ? [Number(portrait.value)] : [portrait.value, ...artworkLayers.map(field => field.value).filter(Boolean)].map(Number);
      if (!layers[0] || new Set(layers).size !== layers.length) throw Error('Choose different images for each artwork layer.');
      const result = await call('artwork.create', {
        name: $('character-artwork-name').value.trim(),
        role: performance ? 'character' : $('character-artwork-role').value,
        mode: performance ? '2_5d' : $('character-artwork-mode').value,
        look: look.value,
        rig: performance || $('character-artwork-rig').checked,
        ...(performance ? {mouth_marks: marks, dialogue: $('character-portrait-dialogue').value.trim(),
          ...(faceBody.value ? {face_body_id: Number(faceBody.value)} : {}),
          ...(portraitStyle.value === 'toon' ? {portrait_toon: {
            strength: $('character-portrait-toon-strength').valueAsNumber,
            ink_width: $('character-portrait-ink-width').valueAsNumber
          }} : {}),
          ...(approvedIllustration === portrait.value ? {approved_illustration_id: Number(approvedIllustration)} : {})} : {}),
        image_ids: layers,
        request_key: requestKey()
      });
      closeRigPreview();
      status.textContent = 'Artwork #' + result.asset_id + ' queued. Review it in Library when it is ready.';
      showView('library');
    });
  };

  $('character-build').onsubmit = event => {
    event.preventDefault();
    run(async () => {
      const parent = $('character-parent').value;
      const payload = {name: $('character-name').value.trim(), hair_style: $('character-hair-style').value, request_key: requestKey()};
      if (!payload.name) throw Error('Name your character.');
      for (const key of ['skin', 'wardrobe', 'hair']) payload[key] = $('character-' + key).value;
      if (parent) payload.revision_of_asset_id = Number(parent);
      else payload.style = 'illustrated';
      if (!parent || $('character-replace').checked) {
        if (!portrait.value) throw Error('Select a ready portrait image.');
        payload.portrait_asset_id = Number(portrait.value);
      }
      const result = await call('cast.create', payload);
      status.textContent = 'Cast #' + result.asset_id + ' queued. Review it in Library when Blender finishes.';
      showView('library');
    });
  };
})();
