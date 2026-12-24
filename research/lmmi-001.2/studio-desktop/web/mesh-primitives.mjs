import {meshEdit, meshTriangles} from './mesh-topology.mjs';

// Labels describe full dimensions in the editor's local coordinates.
export const modelingPrimitives = {
  triangle: {label: 'Triangle', dimensions: ['Width', 'Height']},
  square: {label: 'Square', dimensions: ['Side']},
  circle: {label: 'Circle', dimensions: ['Diameter'], radial: true},
  cube: {label: 'Cube', dimensions: ['Side']},
  cylinder: {label: 'Cylinder', dimensions: ['Diameter', 'Height'], radial: true},
  cone: {label: 'Cone', dimensions: ['Base diameter', 'Height'], radial: true},
  sphere: {label: 'Sphere', dimensions: ['Diameter'], radial: true, latitude: true}
};

function bounded(value, min, max, label, integer = false) {
  if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
    throw new Error(label + ' must be ' + (integer ? 'a whole number ' : '') + 'from ' + min + ' to ' + max + '.');
  }
  return value;
}

export function createPrimitive(kind, {size = 1, height = 1, segments = 24, latitude = 12, subdivisions = 0} = {}) {
  if (!Object.keys(modelingPrimitives).includes(kind)) throw new Error('Choose a primitive.');
  const spec = modelingPrimitives[kind];
  const r = bounded(size, .01, 24, spec.dimensions[0]) / 2;
  const h = spec.dimensions.length === 2 ? bounded(height, .01, 24, 'Height') / 2 : r;
  const steps = spec.radial ? bounded(segments, 3, 64, 'Segments', true) : 4;
  const bands = spec.latitude ? bounded(latitude, 2, 48, 'Latitude segments', true) : 2;
  bounded(subdivisions, 0, 2, 'Subdivisions', true);

  const mesh = {points: [], edges: [], faces: []};
  const point = p => mesh.points.push(p) - 1;
  const angles = Array.from({length: steps}, (_, i) => i * 2 * Math.PI / steps);
  // From +Y, an XZ ring with increasing angle winds towards -Y.
  const ring = (radius, y) => angles.map(a => point([radius * Math.cos(a), y, radius * Math.sin(a)]));
  const square = z => [[-r,-r,z], [r,-r,z], [r,r,z], [-r,r,z]].map(point);
  const sides = (lower, upper) => lower.map((id, i) => {
    const j = (i + 1) % steps;
    return [id, upper[i], upper[j], lower[j]];
  });
  const cap = (lower, upper) => lower.map((id, i) => [id, upper, lower[(i + 1) % steps]]);

  if (kind === 'triangle') mesh.faces.push([point([-r,-h,0]), point([r,-h,0]), point([0,h,0])]);
  if (kind === 'square') mesh.faces.push(square(0));
  if (kind === 'circle') mesh.faces.push(angles.map(a => point([r * Math.cos(a), r * Math.sin(a), 0])));
  if (kind === 'cube') {
    const front = square(r), back = square(-r);
    mesh.faces.push(front, [...back].reverse(), ...sides(front, back));
  }
  if (kind === 'cylinder') {
    const lower = ring(r, -h), upper = ring(r, h);
    mesh.faces.push(lower, ...sides(lower, upper), [...upper].reverse());
  }
  if (kind === 'cone') {
    const lower = ring(r, -h), upper = point([0,h,0]);
    mesh.faces.push(lower, ...cap(lower, upper));
  }
  if (kind === 'sphere') {
    const south = point([0,-r,0]);
    const rings = Array.from({length: bands - 1}, (_, i) => {
      const a = ((i + 1) / bands - .5) * Math.PI;
      return ring(r * Math.cos(a), r * Math.sin(a));
    });
    const north = point([0,r,0]);
    mesh.faces.push(...cap(rings[0], south).map(face => [face[2], face[1], face[0]]));
    for (let i = 1; i < rings.length; i++) mesh.faces.push(...sides(rings[i - 1], rings[i]));
    mesh.faces.push(...cap(rings[rings.length - 1], north));
  }
  let result = mesh;
  // Check the face budget before materializing a dense subdivision.
  meshTriangles(mesh);
  if (subdivisions) {
    const triangles = mesh.faces.reduce((sum, face) => sum + (face.length === 3 ? 4 : face.length * 2), 0);
    const projectedTriangles = triangles * 4 ** (subdivisions - 1);
    if (projectedTriangles > 12000) throw new Error('Reduce segments or subdivisions to stay within 12,000 triangles.');
  }
  for (let i = 0; i < subdivisions; i++) result = meshEdit(result, 'subdivide-all');
  return result;
}

export function appendPrimitive(mesh, primitive) {
  const offset = mesh.points.length;
  const appended = {
    ...mesh,
    points: [...mesh.points, ...primitive.points],
    edges: [...mesh.edges, ...primitive.edges.map(edge => edge.map(id => id + offset))],
    faces: [...mesh.faces, ...primitive.faces.map(face => face.map(id => id + offset))]
  };
  meshTriangles(appended);
  return appended;
}
