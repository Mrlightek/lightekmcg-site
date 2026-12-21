import {checkContourSeparation,smoothStructuralSpan} from './mesh-structure.mjs';
import {add, scale, sub, meshTriangles} from './mesh-topology.mjs';
import {appendPrimitive} from './mesh-primitives.mjs';

export function contourKnot(p) {
  return {p, in: [...p], out: [...p]};
}

export function smoothContour(curve, tension = 1) {
  const {knots, closed} = curve;
  return {...curve, knots: knots.map((knot, i) => {
    const before = knots[i - 1] ?? (closed ? knots[knots.length - 1] : knot);
    const after = knots[i + 1] ?? (closed ? knots[0] : knot);
    const tangent = scale(sub(after.p, before.p), tension / 6);
    return {p: knot.p, in: sub(knot.p, tangent), out: add(knot.p, tangent)};
  })};
}

export function sampleContour(curve, t) {
  const {knots, closed} = curve, count = knots.length - (closed ? 0 : 1);
  if (knots.length < 2) return knots[0]?.p;
  const position = Math.min(1, Math.max(0, t)) * count;
  const i = Math.min(Math.floor(position), count - 1), u = position - i, v = 1 - u;
  const a = knots[i], b = knots[(i + 1) % knots.length];
  return a.p.map((n, axis) => v ** 3 * n + 3 * v * v * u * a.out[axis] +
    3 * v * u * u * b.in[axis] + u ** 3 * b.p[axis]);
}

export function contourRing(center, rx, rz) {
  if (![...center, rx, rz].every(Number.isFinite) || rx < .01 || rz < .01) {
    throw new Error('Enter a valid center and positive X and Z radii.');
  }
  const k = 4 * (Math.sqrt(2) - 1) / 3;
  return {closed: true, knots: Array.from({length: 4}, (_, i) => {
    const cos = [1, 0, -1, 0][i], sin = [0, 1, 0, -1][i];
    const p = add(center, [rx * cos, 0, rz * sin]);
    const tangent = [-rx * k * sin, 0, rz * k * cos];
    return {p, in: sub(p, tangent), out: add(p, tangent)};
  })};
}

export function loftContours(mesh, curves, samples, caps, options={}) {
  if (!Number.isInteger(samples) || samples < 4 || samples > 64) {
    throw new Error('Loft samples must be a whole number from 4 to 64.');
  }
  if (curves.length < 2 || curves.some(curve => curve.closed !== curves[0].closed ||
      curve.knots.length < (curve.closed ? 3 : 2))) {
    throw new Error('Use at least two complete contours, all open or all closed.');
  }
  const closed = curves[0].closed, seal = caps && closed;
  const rows = curves.map(curve => Array.from({length:samples},(_,i)=>
    sampleContour(curve,i/(closed?samples:samples-1))));
  if (options.axis) checkContourSeparation(rows,options.axis);
  const transitions=options.transitions??0;
  if(!Number.isInteger(transitions)||transitions<0||transitions>3)throw new Error('Use 0 to 3 transition rings per span.');
  const sections=rows.flatMap((row,i)=>{
    if(i===rows.length-1)return [row];
    return [row,...Array.from({length:transitions},(_,k)=>row.map((point,j)=>
      smoothStructuralSpan(rows[i-1]?.[j],point,rows[i+1][j],rows[i+2]?.[j],(k+1)/(transitions+1))))];
  });
  const points=sections.flat();
  const faces = [];
  for (let i = 0; i < sections.length - 1; i++) {
    for (let j = 0; j < samples - (closed ? 0 : 1); j++) {
      const a = i * samples + j, b = i * samples + (j + 1) % samples;
      faces.push([a, a + samples, b + samples, b]);
    }
  }
  if (seal) {
    faces.push(Array.from({length: samples}, (_, i) => i),
      Array.from({length: samples}, (_, i) => points.length - 1 - i));
    const solid = {points, edges: [], faces};
    // Signed tetrahedron volume is independent of the origin for a closed surface.
    const volume = meshTriangles(solid).reduce((sum, {ids}) => {
      const [a, b, c] = ids.map(id => points[id]);
      return sum + a[0] * (b[1] * c[2] - b[2] * c[1]) +
        a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    }, 0);
    if (Math.abs(volume) < 1e-9) throw new Error('Separate the contours before capping a loft.');
    if (volume < 0) return appendPrimitive(mesh, {...solid, faces: faces.map(face => [...face].reverse())});
  }
  return appendPrimitive(mesh, {points, edges: [], faces});
}
