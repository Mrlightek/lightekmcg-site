'use strict';

const fs = require('node:fs');
const cad = JSON.parse(fs.readFileSync('outputs/cad.json', 'utf8'));
const profile = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const { ticks, x, y, fps } = profile;
if (!Array.isArray(ticks) || !Array.isArray(x) || !Array.isArray(y) ||
    ticks.length < 2 || ticks.length > 12 || x.length !== ticks.length || y.length !== ticks.length ||
    ![fps, ...ticks, ...x, ...y].every(Number.isSafeInteger) || [...ticks, ...x, ...y].some(n => n < 0)) {
  throw new Error('Provide equal-length, non-negative integer tick, x and y arrays');
}
const frames = ticks.map((tick, index) => ({
  tick,
  x: x[index],
  y: y[index],
  path: 'outputs/frame-' + String(index + 1).padStart(4, '0') + '.png'
}));
fs.writeFileSync('outputs/sequence.json', JSON.stringify({
  ...cad, width: 96, height: 64, mm_per_pixel: 5, fps, frames
}));
