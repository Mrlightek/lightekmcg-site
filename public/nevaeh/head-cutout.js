window.LightekHeadCutout = (dialog, saveImage) => {
  const field = name => dialog.querySelector('#character-cutout-' + name);
  const fileInput = field('file');
  const editor = field('editor');
  const source = field('source');
  const preview = field('preview');
  const feedback = field('status');
  const undo = field('undo');
  const clear = field('clear');
  const save = field('save');
  const close = field('close');
  const sourceContext = source.getContext('2d');
  const previewContext = preview.getContext('2d');
  const maxBytes = 10 * 1024 * 1024;
  const maxEdge = 1440;
  const points = [];
  let image;
  let imageName;
  let cursor;
  let loading = 0;
  let saving = false;

  function refreshButtons(hasCutout = !preview.hidden) {
    undo.disabled = saving || !points.length;
    clear.disabled = undo.disabled;
    save.disabled = saving || !hasCutout;
    fileInput.disabled = saving;
    close.disabled = saving;
  }

  function trace(context) {
    context.beginPath();
    context.moveTo(...points[0]);
    for (const point of points.slice(1)) context.lineTo(...point);
    if (points.length >= 3) context.closePath();
  }

  function paintSource() {
    if (!image) return;
    const context = sourceContext;
    context.clearRect(0, 0, source.width, source.height);
    context.drawImage(image, 0, 0, source.width, source.height);
    const unit = source.width / (source.clientWidth || source.width);
    if (points.length) {
      trace(context);
      context.strokeStyle = '#171023';
      context.lineWidth = 5 * unit;
      context.stroke();
      context.strokeStyle = '#e2bbff';
      context.lineWidth = 2 * unit;
      context.stroke();
      for (const [x, y] of points) {
        context.beginPath();
        context.arc(x, y, 3 * unit, 0, Math.PI * 2);
        context.fillStyle = '#e2bbff';
        context.fill();
      }
    }
    if (cursor && document.activeElement === source) {
      const [x, y] = cursor;
      context.beginPath();
      context.moveTo(x - 8 * unit, y);
      context.lineTo(x + 8 * unit, y);
      context.moveTo(x, y - 8 * unit);
      context.lineTo(x, y + 8 * unit);
      context.strokeStyle = '#171023';
      context.lineWidth = 4 * unit;
      context.stroke();
      context.strokeStyle = '#fff';
      context.lineWidth = 2 * unit;
      context.stroke();
    }
  }

  function updatePreview() {
    paintSource();
    preview.hidden = true;
    if (points.length >= 3) {
      const xs = points.map(point => point[0]);
      const ys = points.map(point => point[1]);
      const left = Math.floor(Math.min(...xs));
      const top = Math.floor(Math.min(...ys));
      const width = Math.ceil(Math.max(...xs)) - left;
      const height = Math.ceil(Math.max(...ys)) - top;
      if (width >= 12 && height >= 12) {
        const border = Math.max(12, Math.ceil(Math.max(width, height) * 0.035));
        preview.width = width + border * 2;
        preview.height = height + border * 2;
        previewContext.save();
        previewContext.translate(border - left, border - top);
        trace(previewContext);
        previewContext.clip('evenodd');
        previewContext.drawImage(image, 0, 0, source.width, source.height);
        previewContext.restore();
        preview.hidden = false;
      }
    }
    feedback.textContent = preview.hidden ? 'Place points around the whole head to make a cutout.'
      : 'Review the preview. Add points or undo to adjust the outline.';
    refreshButtons();
  }

  async function loadImage(url, name) {
    const revision = ++loading;
    editor.hidden = true;
    preview.hidden = true;
    points.length = 0;
    image = null;
    cursor = null;
    refreshButtons();
    feedback.textContent = 'Loading image…';
    try {
      const original = new Image();
      original.src = url;
      await original.decode();
      if (revision !== loading || !dialog.open) return;
      const {naturalWidth: width, naturalHeight: height} = original;
      if (!width || !height || width * height > 16777216) {
        throw Error('Choose an image under 16 megapixels.');
      }
      const scale = Math.min(1, maxEdge / Math.max(width, height));
      source.width = Math.max(1, Math.round(width * scale));
      source.height = Math.max(1, Math.round(height * scale));
      imageName = name;
      image = original;
      editor.hidden = false;
      updatePreview();
    } catch (error) {
      if (revision === loading && dialog.open) {
        feedback.textContent = error.message === 'Choose an image under 16 megapixels.'
          ? error.message : 'This image could not be opened. Choose another JPG or PNG.';
      }
    }
  }

  fileInput.onchange = async () => {
    const file = fileInput.files[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > maxBytes) {
      feedback.textContent = 'Choose a JPG or PNG up to 10 MB.';
      return;
    }
    const url = URL.createObjectURL(file);
    try {
      await loadImage(url, file.name);
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  function pointAt(x, y) {
    return [Math.max(0, Math.min(source.width, x)), Math.max(0, Math.min(source.height, y))];
  }

  function addPoint(point) {
    if (saving || !image) return;
    if (points.length === 300) {
      feedback.textContent = 'This outline has 300 points. Undo a point or save the cutout.';
      return;
    }
    points.push(point);
    updatePreview();
  }

  source.onclick = event => {
    const bounds = source.getBoundingClientRect();
    cursor = pointAt((event.clientX - bounds.left) * source.width / bounds.width,
      (event.clientY - bounds.top) * source.height / bounds.height);
    addPoint(cursor);
  };
  source.onfocus = () => {
    cursor ||= [source.width / 2, source.height / 2];
    paintSource();
  };
  source.onblur = paintSource;
  source.onkeydown = event => {
    if (!image || saving) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      addPoint(cursor);
      return;
    }
    const direction = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[event.key];
    if (!direction) return;
    event.preventDefault();
    const step = Math.max(1, Math.round(source.width / (event.shiftKey ? 20 : 100)));
    cursor = pointAt(cursor[0] + direction[0] * step, cursor[1] + direction[1] * step);
    paintSource();
  };
  undo.onclick = () => {
    points.pop();
    updatePreview();
  };
  clear.onclick = () => {
    points.length = 0;
    updatePreview();
  };
  close.onclick = () => dialog.close();
  dialog.addEventListener('cancel', event => {
    if (saving) event.preventDefault();
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    loading++;
    image = null;
    points.length = 0;
    editor.hidden = true;
    preview.hidden = true;
    source.width = preview.width = 1;
    source.height = preview.height = 1;
    fileInput.value = '';
  });

  save.onclick = async () => {
    saving = true;
    refreshButtons();
    feedback.textContent = 'Saving transparent PNG…';
    try {
      const pixels = previewContext.getImageData(0, 0, preview.width, preview.height).data;
      let visible = 0;
      for (let index = 3; index < pixels.length && visible < 64; index += 4) {
        if (pixels[index] >= 128) visible++;
      }
      if (visible < 64) throw Error('Trace a closed outline that contains the whole head.');
      const blob = await new Promise(resolve => preview.toBlob(resolve, 'image/png'));
      if (!blob || blob.size > maxBytes) throw Error('This cutout could not be encoded as a PNG under 10 MB.');
      const name = imageName.replace(/\.[^.]+$/, '').slice(0, 140) + ' - head cutout.png';
      await saveImage(new File([blob], name, {type: 'image/png'}));
      dialog.close();
    } catch (error) {
      feedback.textContent = error.message;
    } finally {
      saving = false;
      refreshButtons();
    }
  };

  return {
    open(asset) {
      editor.hidden = true;
      dialog.showModal();
      if (asset) loadImage(asset.url, asset.name);
      else feedback.textContent = 'Choose the image you want to cut out.';
    },
    close() { dialog.close(); }
  };
};
