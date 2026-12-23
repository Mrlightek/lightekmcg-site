export const emptyMesh = () => ({points: [], edges: [], faces: []});
export const edgeKey = ([a, b]) => a < b ? a + ':' + b : b + ':' + a;
export const add = (a, b) => a.map((n, i) => n + b[i]);
export const scale = (a, k) => a.map(n => n * k);
export const sub = (a, b) => add(a, scale(b, -1));
export const dot = (a, b) => a.reduce((sum, n, i) => sum + n * b[i], 0);
const length = p => Math.hypot(...p);
export const unit = p => scale(p, 1 / (length(p) || 1));
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]
];
const mean = points => scale(points.reduce(add, [0, 0, 0]), 1 / points.length);
const rim = face => face.map((id, i) => [id, face[(i + 1) % face.length]]);
const copy = mesh => ({
  ...mesh, points: mesh.points.map(p => [...p]), edges: mesh.edges.map(e => [...e]), faces: mesh.faces.map(f => [...f])
});
export const normal = (mesh, face) => unit(rim(face).reduce(
  (n, [a, b]) => add(n, cross(mesh.points[a], mesh.points[b])), [0, 0, 0]
));
export function meshEdges(mesh) {
  return [...new Map([...mesh.edges, ...mesh.faces.flatMap(rim)].map(e => [edgeKey(e), e])).values()];
}

export function triangulate(mesh, face) {
  const n = normal(mesh, face);
  const axis = n.map(Math.abs).indexOf(Math.max(...n.map(Math.abs)));
  if (!n[axis]) throw new Error('A face needs non-collinear points.');
  const projected = id => mesh.points[id].filter((_, i) => i !== axis);
  const turn = (a, b, c) => {
    const [x, y] = projected(a), [u, v] = projected(b), [s, t] = projected(c);
    return (u - x) * (t - y) - (v - y) * (s - x);
  };
  const orientation = Math.sign(n[axis]) * (axis === 1 ? -1 : 1);
  const area = (a, b, c) => turn(a, b, c) * orientation;
  const sides = rim(face);
  for (const [i, [a, b]] of sides.entries()) {
    for (const [c, d] of sides.slice(i + 1)) {
      if ([a, b].includes(c) || [a, b].includes(d)) continue;
      if (turn(a, b, c) * turn(a, b, d) < -1e-18 &&
          turn(c, d, a) * turn(c, d, b) < -1e-18) throw new Error('A face boundary crosses itself.');
    }
  }
  const polygon = [...face], result = [];
  while (polygon.length > 3) {
    const ear = polygon.findIndex((b, i) => {
      const a = polygon[(i + polygon.length - 1) % polygon.length], c = polygon[(i + 1) % polygon.length];
      return area(a, b, c) > 1e-9 && !polygon.some(p =>
        p !== a && p !== b && p !== c && area(a, b, p) >= -1e-9 &&
        area(b, c, p) >= -1e-9 && area(c, a, p) >= -1e-9);
    });
    if (ear < 0) throw new Error('A face boundary overlaps or folds over itself.');
    result.push([polygon[(ear + polygon.length - 1) % polygon.length], polygon[ear], polygon[(ear + 1) % polygon.length]]);
    polygon.splice(ear, 1);
  }
  if (area(...polygon) <= 1e-12) throw new Error('A face contains a collapsed triangle.');
  return [...result, polygon];
}

const cache = new WeakMap();
function analyze(mesh) {
  if (cache.has(mesh)) return cache.get(mesh);
  if (!mesh || !Array.isArray(mesh.points) || !Array.isArray(mesh.edges) || !Array.isArray(mesh.faces) ||
      mesh.points.length > 20000 || mesh.edges.length > 12000 || mesh.faces.length > 40000 ||
      mesh.points.some(p => !Array.isArray(p) || p.length !== 3 || p.some(n => !Number.isFinite(n) || Math.abs(n) > 12))) {
    throw new Error('Invalid mesh or modeling limits exceeded.');
  }
  if (mesh.curves !== undefined) {
    const validPoint = point => Array.isArray(point) && point.length === 3 &&
      point.every(value => Number.isFinite(value) && Math.abs(value) <= 12);
    if (!Array.isArray(mesh.curves) || mesh.curves.length > 24 || mesh.curves.some(curve =>
      !curve || typeof curve.closed !== 'boolean' || !Array.isArray(curve.knots) || curve.knots.length > 64 ||
      curve.knots.some(knot => !knot || ![knot.p, knot.in, knot.out].every(validPoint)))) {
      throw new Error('Invalid Bézier contour or contour limits exceeded.');
    }
  }
  const isIndex = id => Number.isInteger(id) && id >= 0 && id < mesh.points.length;
  const valid = (list, min, max) => Array.isArray(list) && list.length >= min && list.length <= max &&
    list.every(isIndex) && new Set(list).size === list.length;
  const edgeKeys = new Set(), faceKeys = new Set(), incidences = new Map(), triangles = [];
  for (const edge of mesh.edges) {
    if (!valid(edge, 2, 2) || edgeKeys.has(edgeKey(edge)) || length(sub(...edge.map(i => mesh.points[i]))) < 1e-8) {
      throw new Error('An edge needs two distinct points and must be unique.');
    }
    edgeKeys.add(edgeKey(edge));
  }
  for (const [i, face] of mesh.faces.entries()) {
    if (!valid(face, 3, 64)) throw new Error('A face needs 3–64 distinct vertices.');
    const key = [...face].sort((a, b) => a - b).join(':');
    if (faceKeys.has(key)) throw new Error('That face already exists.');
    faceKeys.add(key);
    for (const edge of rim(face)) {
      const k = edgeKey(edge), count = (incidences.get(k) ?? 0) + 1;
      if (count > 2) throw new Error('A surface edge supports at most two faces.');
      incidences.set(k, count);
    }
    const parts = triangulate(mesh, face);
    if (triangles.length + parts.length > 40000) throw new Error('A modeling mesh supports up to 40,000 triangles.');
    triangles.push(...parts.map(ids => ({ids, face: i})));
  }
  const result = {triangles, surface: triangles.flatMap(({ids}) => ids.flatMap(id => mesh.points[id]))};
  cache.set(mesh, result);
  return result;
}

export const meshTriangles = mesh => analyze(mesh).triangles;
export const meshSurface = object => object.topology !== undefined ? analyze(object.topology).surface : object.geometry;
export function meshVertexNormals(mesh){
  const triangles=meshTriangles(mesh),normals=mesh.points.map(()=>[0,0,0]);
  for(const {ids} of triangles){
    const [a,b,c]=ids.map(id=>mesh.points[id]),weighted=cross(sub(b,a),sub(c,a));
    for(const id of ids)normals[id]=add(normals[id],weighted);
  }
  const normalized=normals.map(unit);
  return triangles.flatMap(({ids})=>ids.flatMap(id=>normalized[id]));
}
const vector3=value=>Array.isArray(value)&&value.length===3&&value.every(Number.isFinite);
export function meshEdit(mesh, operation, selection = [], values = [0, 0, 0], mode = 'vertex', options = {}) {
  if(!['point','connect','face','move','scale','scale-all','smooth','delete','extrude','subdivide','subdivide-all'].includes(operation))
    throw new Error('Choose a supported mesh operation.');
  if(!['vertex','edge','face'].includes(mode))throw new Error('Choose a vertex, edge or face selection mode.');
  analyze(mesh);
  if(['point','subdivide-all','scale-all'].includes(operation))selection=[];
  const capacity=mode==='vertex'?mesh.points.length:mode==='edge'?meshEdges(mesh).length:mesh.faces.length;
  if(!Array.isArray(selection)||selection.some(i=>!Number.isInteger(i)||i<0||i>=capacity))
    throw new Error('Select existing '+mode+' elements before applying this operation.');
  if(['point','move','scale','scale-all','extrude'].includes(operation)&&!vector3(values))
    throw new Error('Enter three finite mesh coordinates or offset values.');

  if (operation === 'subdivide-all' || (operation === 'subdivide' && mode === 'face')) {
    const target = new Set(selection);
    const prepared = [], remapped = [];
    let changed = false;
    for (const [i, face] of mesh.faces.entries()) {
      const selected = operation === 'subdivide-all' || target.has(i);
      const n = normal(mesh, face);
      // A corner with a reverse turn marks a concave polygon. Split it first
      // so a center fan cannot place a vertex outside its boundary.
      const concave = selected && rim(face).some(([a, b], j) =>
        dot(n, cross(sub(mesh.points[b], mesh.points[a]),
          sub(mesh.points[face[(j + 2) % face.length]], mesh.points[b]))) < -1e-9);
      const parts = concave ? triangulate(mesh, face) : [face];
      if (concave) changed = true;
      for (const part of parts) {
        if (selected) remapped.push(prepared.length);
        prepared.push(part);
      }
    }
    if (changed) return meshEdit({...mesh, faces: prepared}, operation, remapped, values, mode);
  }
  const draft = copy(mesh);
  const picks = mode === 'edge' ? selection.map(i => meshEdges(mesh)[i]) :
    mode === 'face' ? selection.map(i => mesh.faces[i]) : selection.map(i => [i]);
  if (picks.some(part => !part)) throw new Error('Select mesh elements first.');
  const ids = [...new Set(picks.flat())];
  const point = xyz => draft.points.push([...xyz]) - 1;
  if (!ids.length && !['point', 'subdivide-all', 'scale-all'].includes(operation)) throw new Error('Select mesh elements first.');
  if (operation === 'point') point(values);
  if (operation === 'connect') {
    if (mode !== 'vertex' || ids.length !== 2) throw new Error('Select two vertices to connect.');
    if (meshEdges(mesh).some(edge => edgeKey(edge) === edgeKey(ids))) throw new Error('Those vertices are already connected.');
    draft.edges.push(ids);
  }
  if (operation === 'face') {
    if (mode !== 'vertex' || ids.length < 3) throw new Error('Select three or more vertices in boundary order.');
    draft.faces.push(ids);
  }
  if (['move', 'scale', 'scale-all', 'smooth'].includes(operation)) {
    const targets = operation === 'scale-all' ? mesh.points.map((_, i) => i) : ids;
    if (!targets.length) throw new Error('Add vertices before scaling.');
    if (operation.startsWith('scale') && values.some(value => !Number.isFinite(value) || value < .01 || value > 10)) {
      throw new Error('Set each scale factor from 0.01 to 10.');
    }
    const pivot = mean(targets.map(id => mesh.points[id]));
    const radius = options.radius ?? 0, strength = options.strength ?? .35;
    if (!Number.isFinite(radius) || radius < 0 || !Number.isFinite(strength) || strength < 0 || strength > 1) {
      throw new Error('Use a valid radius and a smoothing strength from 0 to 1.');
    }
    const chosen = new Set(targets);
    const weights = mesh.points.flatMap((p, id) => {
      if (chosen.has(id)) return [[id, 1]];
      if (!radius) return [];
      let distance = radius;
      for (const selected of targets) distance = Math.min(distance, length(sub(p, mesh.points[selected])));
      return distance < radius ? [[id, (1 - distance / radius) ** 2]] : [];
    });
    if (operation === 'smooth') smooth(mesh, draft, weights.map(([id, w]) => [id, w * strength]));
    else for (const [id, weight] of weights) {
      const p = mesh.points[id];
      const delta = operation === 'move' ? values : p.map((n, i) => (n - pivot[i]) * (values[i] - 1));
      draft.points[id] = add(p, scale(delta, weight));
    }
    if ([0, 1, 2].includes(options.mirror)) mirrorEdits(mesh, draft, options.mirror, weights);
  }
  if (operation === 'delete') {
    if (mode === 'face') draft.faces = draft.faces.filter((_, i) => !selection.includes(i));
    if (mode === 'edge') {
      const selected = new Set(picks.map(edgeKey));
      draft.edges = draft.edges.filter(e => !selected.has(edgeKey(e)));
      draft.faces = draft.faces.filter(f => rim(f).every(e => !selected.has(edgeKey(e))));
    }
    if (mode === 'vertex') {
      const remap = new Map();
      draft.points = draft.points.filter((_, i) => {
        if (ids.includes(i)) return false;
        remap.set(i, remap.size);
        return true;
      });
      draft.edges = draft.edges.filter(e => e.every(id => remap.has(id))).map(e => e.map(id => remap.get(id)));
      draft.faces = draft.faces.filter(f => f.every(id => remap.has(id))).map(f => f.map(id => remap.get(id)));
    }
  }
  if (operation === 'extrude') {
    if (picks.length !== 1 || length(values) < 1e-8) throw new Error('Select one element and enter a nonzero extrusion offset.');
    let boundary = picks[0];
    if (mode === 'edge') {
      const neighbors = mesh.faces.flatMap(rim).filter(e => edgeKey(e) === edgeKey(boundary));
      if (neighbors.length > 1) throw new Error('Select a boundary edge to extrude.');
      if (neighbors.length === 1) boundary = [...neighbors[0]].reverse();
    }
    const next = boundary.map(id => point(add(mesh.points[id], values)));
    if (mode === 'vertex') draft.edges.push([boundary[0], next[0]]);
    if (mode === 'edge') draft.faces.push([boundary[0], boundary[1], next[1], next[0]]);
    if (mode === 'face') {
      const hasNeighbor = mesh.faces.some((f, i) => i !== selection[0] &&
        rim(f).some(e => rim(boundary).some(b => edgeKey(b) === edgeKey(e))));
      if (!hasNeighbor && dot(normal(mesh, boundary), values) < 0) {
        boundary = [...boundary].reverse();
        next.reverse();
      }
      draft.faces.splice(selection[0], 1);
      if (!hasNeighbor) draft.faces.push([...boundary].reverse());
      draft.faces.push(...rim(boundary).map(([a, b], i) => [a, b, next[(i + 1) % next.length], next[i]]), next);
    }
  }
  if (operation === 'subdivide' || operation === 'subdivide-all') {
    if (operation === 'subdivide' && mode === 'vertex') throw new Error('Select an edge or face to subdivide.');
    const faces = new Set(operation === 'subdivide-all' ? mesh.faces.map((_, i) => i) : mode === 'face' ? selection : []);
    const edges = operation === 'subdivide-all' ? meshEdges(mesh) : mode === 'edge' ? picks : picks.flatMap(rim);
    const mid = new Map();
    for (const edge of edges) {
      const key = edgeKey(edge);
      if (!mid.has(key)) mid.set(key, point(mean(edge.map(id => mesh.points[id]))));
    }
    const split = edge => {
      const id = mid.get(edgeKey(edge));
      return id === undefined ? [edge[0]] : [edge[0], id];
    };
    draft.edges = draft.edges.flatMap(e => {
      const [a, middle] = split(e);
      return middle === undefined ? [e] : [[a, middle], [middle, e[1]]];
    });
    draft.faces = mesh.faces.flatMap((face, i) => {
      const sides = rim(face);
      if (!faces.has(i)) return [sides.flatMap(split)];
      if (face.length === 3) {
        const middle = sides.map(e => mid.get(edgeKey(e)));
        return [...face.map((id, j) => [id, middle[j], middle[(j + 2) % 3]]), middle.slice()];
      }
      const center = point(mean(face.map(id => mesh.points[id])));
      return face.map((id, j) => [
        id, mid.get(edgeKey(sides[j])), center, mid.get(edgeKey(sides[(j + sides.length - 1) % sides.length]))
      ]);
    });
  }
  analyze(draft);
  return draft;
}

function mirrorEdits(mesh, draft, axis, weights) {
  const reflected = p => p.map((n, i) => i === axis ? -n : n);
  const key = p => p.map(n => Math.round(n * 1e6)).join(':');
  const lookup = new Map(mesh.points.map((p, i) => [key(p), i]));
  const strength = new Map(weights), applied = new Set();
  for (const [id, weight] of weights) {
    if (applied.has(id)) continue;
    const p = mesh.points[id];
    if (Math.abs(p[axis]) < 1e-6) {
      draft.points[id][axis] = 0;
      continue;
    }
    const other = lookup.get(key(reflected(p)));
    if (other === undefined || other === id || applied.has(other)) continue;
    const direct = sub(draft.points[id], p);
    const opposite = reflected(sub(draft.points[other], mesh.points[other]));
    const otherWeight = strength.get(other) ?? 0;
    const delta = otherWeight === weight ? scale(add(direct, opposite), .5) :
      otherWeight > weight ? opposite : direct;
    draft.points[id] = add(p, delta);
    draft.points[other] = add(mesh.points[other], reflected(delta));
    applied.add(id); applied.add(other);
  }
}

export function mirrorSurfaceChanges(mesh, edited, axes) {
  if (!axes.length) return edited;
  const next={...edited,points:edited.points.map(p=>[...p])};
  for(const axis of axes){
    const weights=next.points.flatMap((p,i)=>length(sub(p,mesh.points[i]))>1e-8?[[i,1]]:[]);
    mirrorEdits(mesh,next,axis,weights);
  }
  analyze(next);
  return next;
}

function smooth(mesh, draft, weights) {
  const neighbors = mesh.points.map(() => []);
  for (const [a, b] of meshEdges(mesh)) {
    neighbors[a].push(mesh.points[b]);
    neighbors[b].push(mesh.points[a]);
  }
  for (const [id, weight] of weights) {
    if (neighbors[id].length) draft.points[id] = add(mesh.points[id], scale(sub(mean(neighbors[id]), mesh.points[id]), weight));
  }
}

export function meshBrush(mesh, center, direction, radius, strength, mode, visible = () => true) {
  if(!['raise','lower','smooth'].includes(mode)||!vector3(center)||!vector3(direction)||(mode!=='smooth'&&length(direction)<1e-8))
    throw new Error('Choose a valid surface brush, center and direction.');
  analyze(mesh);
  if (!Number.isFinite(radius) || radius <= 0 || !Number.isFinite(strength) || strength < 0 || strength > 1) {
    throw new Error('Use a positive brush radius and a strength from 0 to 1.');
  }
  const draft = copy(mesh), surface = new Set(mesh.faces.flat());
  const weights = mesh.points.flatMap((p, i) => {
    const distance = length(sub(p, center));
    return surface.has(i) && distance < radius && visible(i) ? [[i, strength * (1 - distance / radius) ** 2]] : [];
  });
  if (!weights.length) return mesh;
  if (mode === 'smooth') smooth(mesh, draft, weights);
  else for (const [id, weight] of weights) {
    draft.points[id] = add(mesh.points[id], scale(unit(direction), weight * radius * (mode === 'lower' ? -.25 : .25)));
  }
  analyze(draft);
  return draft;
}
