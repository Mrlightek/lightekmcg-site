import {add, dot, edgeKey, meshBrush, meshEdges, meshEdit, meshTriangles, normal, scale, sub, unit} from './mesh-topology.mjs';

const views = {
  Front: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  Side: [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
  Top: [[1, 0, 0], [0, 0, -1], [0, 1, 0]]
};
const width = 1000, height = 600;
const circle = (ctx, x, y, r) => {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
};
const barycentric = (p, [a, b, c]) => {
  const [u, v] = sub(b, a), [s, t] = sub(c, a), [x, y] = sub(p, a), det = u * t - v * s;
  if (Math.abs(det) < 1e-8) return null;
  const j = (x * t - y * s) / det, k = (u * y - v * x) / det;
  return j >= -1e-6 && k >= -1e-6 && j + k <= 1.000001 ? [1 - j - k, j, k] : null;
};

export function mountMeshEditor(root) {
  root.innerHTML = `
    <div class="mesh-card">
      <header><div><h2 id="mesh-title">Mesh Modeling</h2><span data-mesh-name></span></div>
        <button type="button" data-mesh="close">Done</button></header>
      <div class="mesh-bar">
        <label>Select <select data-mode><option value="vertex">Vertex</option><option value="edge">Edge</option><option value="face">Face</option></select></label>
        <label>View <select data-view><option>Front</option><option>Side</option><option>Top</option><option>Orbit</option></select></label>
        <button type="button" data-mesh="fit">Fit view</button>
        <button type="button" data-mesh="undo">Undo</button><button type="button" data-mesh="redo">Redo</button>
        <span data-mesh-count></span>
      </div>
      <div class="mesh-body">
        <canvas width="${width}" height="${height}" tabindex="0" aria-label="Mesh modeling viewport"></canvas>
        <div class="mesh-tools">
          <fieldset><legend>Construct</legend>
            <div class="mesh-inputs">${['X', 'Y', 'Z'].map((axis, i) => `<label>${axis}<input type="number" step=".01" data-axis="${i}" value="0"></label>`).join('')}</div>
            <button type="button" data-mesh="point">Add vertex at XYZ</button>
            <label><input type="checkbox" data-place> Place vertices on view plane</label>
            <button type="button" data-mesh="connect">Connect vertices</button><button type="button" data-mesh="face">Make face</button>
          </fieldset>
          <fieldset><legend>Edit selection</legend>
            <span class="mesh-note">Use XYZ as offsets for Move and Extrude.</span>
            <button type="button" data-mesh="move">Move</button><button type="button" data-mesh="extrude">Extrude</button>
            <button type="button" data-mesh="subdivide">Subdivide</button><button type="button" data-mesh="subdivide-all">Subdivide mesh</button>
            <button type="button" data-mesh="smooth">Smooth</button><button type="button" data-mesh="delete">Delete</button>
          </fieldset>
          <fieldset><legend>Sculpt</legend>
            <label>Brush <select data-brush><option value="">Off</option><option value="raise">Raise</option><option value="lower">Lower</option><option value="smooth">Smooth</option></select></label>
            <label>Radius <input aria-label="Brush radius" type="range" data-radius min=".04" max="2" step=".01" value=".55"></label>
            <label>Strength <input aria-label="Brush strength" type="range" data-strength min=".05" max="1" step=".05" value=".5"></label>
          </fieldset>
        </div>
      </div>
      <footer><span data-mesh-help>Shift-click to select multiple elements. Select vertices in order to make a face.</span>
        <span data-mesh-status role="status"></span></footer>
    </div>`;
  const get = selector => root.querySelector(selector);
  const canvas = get('canvas'), ctx = canvas.getContext('2d'), view = get('[data-view]');
  const mode = get('[data-mode]'), brush = get('[data-brush]'), place = get('[data-place]');
  const axes = [...root.querySelectorAll('[data-axis]')];
  let mesh, save, finished, opener, selected, history, redo, center, zoom, basis, projected, triangles, edges;
  let gesture, hover, yaw, pitch;
  const status = message => { get('[data-mesh-status]').textContent = message; };
  const screen = point => {
    const delta = sub(point, center);
    return [width / 2 + dot(delta, basis[0]) * zoom, height / 2 - dot(delta, basis[1]) * zoom, dot(delta, basis[2])];
  };
  function fit() {
    if (!mesh.points.length) {
      center = [0, 0, 0];
      zoom = 245;
      return;
    }
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const p of mesh.points) p.forEach((n, i) => { min[i] = Math.min(min[i], n); max[i] = Math.max(max[i], n); });
    center = scale(add(min, max), .5);
    zoom = Math.min(550, 420 / Math.max(.8, Math.hypot(...sub(max, min))));
  }

  function paint() {
    const ca = Math.cos(yaw), sa = Math.sin(yaw), cb = Math.cos(pitch), sb = Math.sin(pitch);
    basis = views[view.value] ?? [[ca, 0, -sa], [-sa * sb, cb, -ca * sb], [sa * cb, sb, ca * cb]];
    projected = mesh.points.map(screen);
    edges = meshEdges(mesh);
    triangles = meshTriangles(mesh).map(part => ({
      ...part, xy: part.ids.map(id => projected[id]),
      depth: part.ids.reduce((z, id) => z + projected[id][2] / 3, 0),
      bounds: [0, 1].map(axis => {
        const values = part.ids.map(id => projected[id][axis]);
        return [Math.min(...values) - 1e-6, Math.max(...values) + 1e-6];
      })
    })).sort((a, b) => a.depth - b.depth);
    ctx.fillStyle = '#15191f';
    ctx.fillRect(0, 0, width, height);
    const origin = screen([0, 0, 0]);
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#252d36';
    ctx.beginPath();
    for (let x = origin[0] % 40; x < width; x += 40) { ctx.moveTo(x, 0); ctx.lineTo(x, height); }
    for (let y = origin[1] % 40; y < height; y += 40) { ctx.moveTo(0, y); ctx.lineTo(width, y); }
    ctx.stroke();
    const light = unit(add(basis[2], add(scale(basis[1], .8), scale(basis[0], -.5))));
    for (const {face, ids, xy} of triangles) {
      const value = 32 + Math.round(115 * Math.abs(dot(normal(mesh, ids), light)));
      ctx.fillStyle = mode.value === 'face' && selected.includes(face) ? '#916638' : `rgb(${value},${value + 13},${value + 22})`;
      ctx.beginPath();
      ctx.moveTo(...xy[0].slice(0, 2));
      ctx.lineTo(...xy[1].slice(0, 2));
      ctx.lineTo(...xy[2].slice(0, 2));
      ctx.closePath(); ctx.fill();
    }
    const loose = new Set(mesh.edges.map(edgeKey));
    const depthCheck = triangles.length < 1500;
    edges.forEach(([a, b], index) => {
      const p = projected[a], q = projected[b], middle = scale(add(p, q), .5);
      const occluded = depthCheck && (surfaceAt(middle)?.depth ?? -Infinity) > middle[2] + .004;
      const active = mode.value === 'edge' && selected.includes(index);
      ctx.strokeStyle = active ? '#ffc080' : occluded ? '#a7c1d021' : loose.has(edgeKey([a, b])) ? '#8dc4d8' : '#9bb5c87d';
      ctx.lineWidth = active ? 4 : 1.5;
      ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke();
    });
    if (mode.value === 'vertex') projected.forEach(([x, y, z], id) => {
      const occluded = depthCheck && (surfaceAt([x, y])?.depth ?? -Infinity) > z + .004;
      const active = selected.includes(id);
      if (occluded && !active) return;
      ctx.fillStyle = active ? '#ffc080' : '#c9e4ea';
      circle(ctx, x, y, active ? 5 : 3); ctx.fill();
      if (active) {
        ctx.font = '15px system-ui'; ctx.fillText(String(id + 1), x + 9, y - 8);
      }
    });
    if (hover && brush.value) {
      ctx.strokeStyle = '#ffc080'; ctx.lineWidth = 1.5;
      circle(ctx, ...hover, Number(get('[data-radius]').value) * zoom); ctx.stroke();
    }
    ctx.fillStyle = '#bbd0dd'; ctx.font = '15px system-ui';
    ctx.fillText(view.value + (view.value === 'Orbit' ? ' · right-drag to orbit' : ''), 18, 30);
    get('[data-mesh-count]').textContent = mesh.points.length + ' vertices · ' + edges.length + ' edges · ' + mesh.faces.length + ' faces' +
      (selected.length ? ' · ' + selected.length + ' selected' : '');
    get('[data-mesh=undo]').disabled = !history.length;
    get('[data-mesh=redo]').disabled = !redo.length;
  }

  function surfaceAt(xy) {
    let hit;
    for (const triangle of triangles) {
      if (triangle.bounds.some(([min, max], axis) => xy[axis] < min || xy[axis] > max)) continue;
      const weights = barycentric(xy, triangle.xy);
      if (!weights) continue;
      const depth = weights.reduce((sum, weight, i) => sum + weight * triangle.xy[i][2], 0);
      if (!hit || depth > hit.depth) hit = {face: triangle.face, ids: triangle.ids, weights, depth};
    }
    return hit;
  }

  function pick(p) {
    if (mode.value === 'face') return surfaceAt(p)?.face;
    const candidates = mode.value === 'vertex' ? projected.map((_, id) => [id]) : edges;
    let best;
    for (const [id, [a, b]] of candidates.entries()) {
      const start = projected[a], end = projected[b] ?? start, delta = sub(end, start);
      const norm = delta[0] ** 2 + delta[1] ** 2;
      const amount = norm ? Math.max(0, Math.min(1, dot(sub(p, start), delta.slice(0, 2)) / norm)) : 0;
      const [x, y, depth] = add(start, scale(delta, amount));
      const distance = Math.hypot(p[0] - x, p[1] - y);
      if (distance > 13 || (best && distance > best.distance + 1) ||
          (surfaceAt([x, y])?.depth ?? -Infinity) > depth + .006) continue;
      if (!best || distance < best.distance - 1 || depth > best.depth) best = {id, depth, distance};
    }
    return best?.id;
  }

  function remember(previous) {
    history.push(previous);
    if (history.length > 24) history.shift();
    redo.length = 0;
  }
  function replace(next, committed) {
    save(next, committed);
    mesh = next;
  }
  function command(operation) {
    status('');
    try {
      if (operation === 'close') {
        finishGesture(false);
        root.hidden = true;
        finished();
        if (opener?.isConnected) opener.focus();
        return;
      }
      if (operation === 'fit') fit();
      else if (operation === 'undo' || operation === 'redo') {
        const from = operation === 'undo' ? history : redo, to = operation === 'undo' ? redo : history;
        if (!from.length) return;
        const previous = mesh;
        replace(from[from.length - 1], true);
        from.pop(); to.push(previous); selected = [];
      } else {
        const previous = mesh;
        const values = axes.map(input => input.valueAsNumber);
        if (['point', 'move', 'extrude'].includes(operation) && !values.every(Number.isFinite)) throw new Error('Enter a number for each axis.');
        replace(meshEdit(mesh, operation, selected, values, mode.value), true);
        remember(previous);
        if (operation === 'point') {
          mode.value = 'vertex';
          selected = [mesh.points.length - 1];
        } else if (['delete', 'subdivide', 'subdivide-all', 'extrude'].includes(operation)) selected = [];
      }
      paint();
    } catch (error) { status(error.message); }
  }
  const pointer = event => {
    const rect = canvas.getBoundingClientRect();
    return [(event.clientX - rect.left) * width / rect.width, (event.clientY - rect.top) * height / rect.height];
  };
  const planar = ([x, y]) => add(scale(basis[0], x / zoom), scale(basis[1], -y / zoom));
  function dab(p) {
    const hit = surfaceAt(p);
    if (!hit) return;
    const point = hit.ids.reduce((sum, id, i) => add(sum, scale(mesh.points[id], hit.weights[i])), [0, 0, 0]);
    const visible = id => {
      const p = projected[id];
      return (surfaceAt(p)?.depth ?? p[2]) <= p[2] + .004;
    };
    const next = meshBrush(mesh, point, basis[2], Number(get('[data-radius]').value),
      Number(get('[data-strength]').value), brush.value, visible);
    if (next !== mesh) replace(next, false);
  }

  canvas.addEventListener('contextmenu', event => event.preventDefault());
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    zoom = Math.max(12, Math.min(1600, zoom * Math.exp(-event.deltaY * .001)));
    paint();
  }, {passive: false});
  canvas.addEventListener('pointerdown', event => {
    if (gesture || ![0, 2].includes(event.button)) return;
    status('');
    canvas.focus();
    const p = pointer(event);
    if (event.button === 2 && view.value !== 'Orbit') return;
    try {
      if (event.button === 2) gesture = {kind: 'orbit', origin: p, yaw, pitch};
      else if (brush.value) {
        gesture = {kind: 'brush', origin: p, last: p, before: mesh};
        dab(p);
      } else if (place.checked) {
        const world = add(center, planar([p[0] - width / 2, p[1] - height / 2]));
        const onPlane = sub(world, scale(basis[2], dot(world, basis[2])));
        const previous = mesh;
        replace(meshEdit(mesh, 'point', [], onPlane), true);
        remember(previous);
        selected = [mesh.points.length - 1];
      } else {
        const id = pick(p);
        if (event.shiftKey && id !== undefined) {
          selected = selected.includes(id) ? selected.filter(value => value !== id) : [...selected, id];
        } else if (id === undefined) selected = [];
        else {
          if (!selected.includes(id)) selected = [id];
          gesture = {kind: 'move', origin: p, before: mesh, clicked: id};
        }
      }
      if (gesture) canvas.setPointerCapture(event.pointerId);
      paint();
    } catch (error) { gesture = null; status(error.message); }
  });
  canvas.addEventListener('pointermove', event => {
    const p = pointer(event);
    hover = p;
    try {
      if (gesture) {
        const [x, y] = sub(p, gesture.origin);
        if (gesture.kind === 'orbit') {
          yaw = gesture.yaw - x / 220;
          pitch = Math.max(-1.53, Math.min(1.53, gesture.pitch + y / 220));
        } else if (gesture.kind === 'brush' && Math.hypot(...sub(p, gesture.last)) >= 8) {
          dab(p); gesture.last = p;
        } else if (gesture.kind === 'move' && (mesh !== gesture.before || Math.hypot(x, y) > 3)) {
          gesture.moved = true;
          replace(meshEdit(gesture.before, 'move', selected, planar([x, y]), mode.value), false);
        }
      }
    } catch (error) { status(error.message); }
    paint();
  });
  function finishGesture(cancelled) {
    if (!gesture) return;
    const {before, kind, moved, clicked} = gesture;
    gesture = null;
    if (!cancelled && kind === 'move' && !moved) selected = [clicked];
    if (before && before !== mesh) {
      if (cancelled) replace(before, false);
      else { replace(mesh, true); remember(before); }
    }
    paint();
  }
  canvas.addEventListener('pointerup', () => finishGesture(false));
  canvas.addEventListener('pointercancel', () => finishGesture(true));
  canvas.addEventListener('lostpointercapture', () => finishGesture(true));
  canvas.addEventListener('pointerleave', () => { hover = null; paint(); });
  view.addEventListener('change', paint);
  mode.addEventListener('change', () => { selected = []; place.checked = false; paint(); });
  place.addEventListener('change', () => { if (place.checked) { mode.value = 'vertex'; brush.value = ''; selected = []; paint(); } });
  brush.addEventListener('change', () => { if (brush.value) place.checked = false; paint(); });
  root.addEventListener('click', event => {
    const operation = event.target.closest('[data-mesh]')?.dataset.mesh;
    if (operation) command(operation);
  });
  root.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (gesture) finishGesture(true); else command('close'); }
    if (event.target === canvas && ['Delete', 'Backspace'].includes(event.key)) {
      event.preventDefault(); event.stopPropagation(); command('delete');
    }
    if (event.target === canvas && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault(); event.stopPropagation(); command(event.shiftKey ? 'redo' : 'undo');
    }
  });
  return {
    open(object, onSave, onDone) {
      opener = document.activeElement;
      mesh = object.topology; save = onSave; finished = onDone;
      history = []; redo = []; selected = []; gesture = null; hover = null;
      yaw = .55; pitch = .34; mode.value = 'vertex'; view.value = 'Front'; brush.value = ''; place.checked = false;
      axes.forEach(input => { input.value = '0'; });
      get('[data-mesh-name]').textContent = object.name;
      status('');
      root.hidden = false;
      fit(); paint(); canvas.focus();
    }
  };
}
