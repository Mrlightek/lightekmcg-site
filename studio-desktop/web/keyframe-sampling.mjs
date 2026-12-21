export function segmentProgress(easing, fraction) {
  if (easing === 'hold') return 0;
  if (easing === 'linear') return fraction;
  const curves = {
    ease_in: {x1: 0.42, y1: 0, x2: 1, y2: 1},
    ease_out: {x1: 0, y1: 0, x2: 0.58, y2: 1},
    ease_in_out: {x1: 0.42, y1: 0, x2: 0.58, y2: 1}
  };
  const {x1, y1, x2, y2} = typeof easing === 'string' ? curves[easing] : easing;
  const axis = (t, a, b) => 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t ** 2 * b + t ** 3;
  let lower = 0;
  let upper = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (upper + lower) / 2;
    if (axis(mid, x1, x2) < fraction) lower = mid;
    else upper = mid;
  }
  return axis((lower + upper) / 2, y1, y2);
}

export function sampleKeyframes(keys, frame) {
  let lower = 0;
  let upper = keys.length;
  while (lower < upper) {
    const mid = Math.floor((lower + upper) / 2);
    if (keys[mid].frame <= frame) lower = mid + 1;
    else upper = mid;
  }
  const before = keys[lower - 1];
  const after = keys[lower];
  if (!before) return undefined;
  if (!after || frame === before.frame) return before.value;
  const weight = segmentProgress(before.easing, (frame - before.frame) / (after.frame - before.frame));
  return before.value + (after.value - before.value) * weight;
}
