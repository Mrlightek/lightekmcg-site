import assert from 'node:assert/strict';
import {appendPrimitive, createPrimitive, modelingPrimitives} from '../web/mesh-primitives.mjs';
import {dot, edgeKey, emptyMesh, meshEdit, meshSurface, meshTriangles, normal} from '../web/mesh-topology.mjs';
import {interleaved} from '../web/stage3d-geometry.mjs';
import {blankStage3D, newObject3D, validateStage3D} from '../web/stage3d-project.mjs';

function boundary(mesh, closed) {
  const incidence = new Map();
  for (const face of mesh.faces) {
    face.forEach((a, i) => {
      const b = face[(i + 1) % face.length], key = edgeKey([a, b]);
      const uses = incidence.get(key) ?? [];
      uses.push(a < b ? 1 : -1);
      incidence.set(key, uses);
    });
  }
  const singles = [...incidence.values()].filter(uses => uses.length === 1);
  assert.equal(singles.length === 0, closed);
  for (const uses of incidence.values()) {
    assert.ok(uses.length === 1 || (uses.length === 2 && uses[0] + uses[1] === 0));
  }
  const used = new Set(mesh.faces.flat());
  assert.equal(used.size, mesh.points.length);
  if (closed) assert.equal(used.size - incidence.size + mesh.faces.length, 2);
}

const expectedCounts = {
  triangle: [3, 1], square: [4, 1], circle: [12, 1], cube: [8, 6],
  cylinder: [24, 14], cone: [13, 13], sphere: [62, 72]
};
const options = {size:2, height:3, segments:12, latitude:6};
let combined = emptyMesh();
for (const kind of Object.keys(modelingPrimitives)) {
  const mesh = createPrimitive(kind, options);
  const closed = ['cube', 'cylinder', 'cone', 'sphere'].includes(kind);
  assert.deepEqual([mesh.points.length, mesh.faces.length], expectedCounts[kind]);
  assert.equal(Math.max(...mesh.points.map(p => p[0])) - Math.min(...mesh.points.map(p => p[0])), 2);
  if (['triangle', 'cylinder', 'cone'].includes(kind)) {
    assert.equal(Math.max(...mesh.points.map(p => p[1])) - Math.min(...mesh.points.map(p => p[1])), 3);
  }
  boundary(mesh, closed);
  for (let level = 0; level < 3; level++) {
    const refined = createPrimitive(kind, {...options, subdivisions:level});
    boundary(refined, closed);
    const emitted = interleaved(meshSurface({topology: refined}));
    for (const [i, {ids}] of meshTriangles(refined).entries()) {
      const direction = Array.from(emitted.slice(i * 24 + 3, i * 24 + 6));
      assert.ok(Math.abs(Math.hypot(...direction) - 1) < 1e-6, kind);
      assert.ok(closed ? dot(direction, refined.points[ids[0]]) > 0 : direction[2] > .9999, kind);
    }
  }
  combined = appendPrimitive(combined, mesh);
  for (const mode of ['vertex', 'edge', 'face']) {
    assert.notDeepEqual(meshEdit(mesh, 'move', [0], [.025, 0, .01], mode).points, mesh.points, kind + mode);
  }
  for (const id of mesh.faces.keys()) {
    const extruded = meshEdit(mesh, 'extrude', [id], normal(mesh, mesh.faces[id]).map(n => n * .1), 'face');
    boundary(extruded, true);
  }
  const smoothed = meshEdit(mesh, 'smooth', [0], [], 'vertex');
  assert.notDeepEqual(smoothed.points[0], mesh.points[0]);
  boundary(smoothed, closed);
}
assert.equal(combined.faces.length,108);
const stage = {...blankStage3D(), objects:[{...newObject3D('mesh','primitives'),topology:combined}]};
assert.deepEqual(validateStage3D(JSON.parse(JSON.stringify(stage)),1).objects[0].topology, combined);
assert.throws(() => createPrimitive('circle', {segments:3.5}), /whole number/);
assert.throws(() => createPrimitive('cylinder', {height:0}), /Height/);
assert.throws(() => createPrimitive('sphere', {segments:64, latitude:48, subdivisions:2}), /Reduce/);
console.log('Seven primitives passed dimensions, topology, outward render normals, extrusion, smoothing, subdivision, and save validation.');
