// Resolves only animation state. Pixel work belongs to the raster worker.
const owns = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const bound = (number, spec) => {
  const clamped = Math.min(spec.max, Math.max(spec.min, number));
  return spec.type === 'integer' ? Math.round(clamped) : clamped;
};

function propertiesFor(target, values, contracts, label) {
  if (!record(values)) throw new TypeError(label + ' must contain a property map.');
  for (const [name, value] of Object.entries(values)) {
    if (!owns(contracts, name)) throw new TypeError(label + ' has unknown property ' + name + '.');
    if (!Number.isFinite(value)) throw new TypeError(label + '.' + name + ' must be a finite number.');
    target[name] = value;
  }
}

function segmentProgress(easing, fraction) {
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

function sample(keys, frame) {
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

/** Compile a preflight-validated shot with the registered worker filter contracts. */
export function createRasterEvaluator(shot, registry) {
  const filters = new Map();
  for (const filter of shot.gimp.filters) {
    if (!owns(registry, filter.operation)) throw new TypeError('Unknown filter ' + filter.operation + '.');
    const specs = Object.assign(Object.create(null), registry[filter.operation]);
    const authored = Object.create(null);
    for (const {name, ...spec} of filter.parameters) {
      const base = specs[name];
      if (!base || owns(authored, name) || (spec.type !== 'integer' && spec.type !== 'number') ||
          (base.type === 'integer' && spec.type !== 'integer') ||
          ![spec.min, spec.max, spec.default].every(Number.isFinite) ||
          spec.min < base.min || spec.max > base.max || spec.min > spec.default || spec.default > spec.max ||
          (spec.type === 'integer' && ![spec.min, spec.max, spec.default].every(Number.isInteger))) {
        throw new TypeError(filter.id + ' has an invalid property contract for ' + name + '.');
      }
      authored[name] = spec;
      specs[name] = spec;
    }
    filters.set(filter.id, {specs, authored, tracks: new Map(), effects: []});
  }
  for (const injection of shot.js.filter_injections) {
    const filter = filters.get(injection.filter_id);
    if (!filter) throw new TypeError('Unknown animated filter ' + injection.filter_id + '.');
    for (const key of injection.keyframes) {
      const properties = Object.create(null);
      propertiesFor(properties, key.props, filter.authored, injection.filter_id);
      for (const [name, value] of Object.entries(properties)) {
        if (!filter.tracks.has(name)) filter.tracks.set(name, []);
        filter.tracks.get(name).push({frame: key.frame, value: bound(value, filter.specs[name]), easing: key.easing});
      }
    }
  }
  const cues = new Map(shot.js.fx.map(cue => [cue.id, cue]));
  for (const binding of shot.gimp.fx_bindings ?? []) {
    const filter = filters.get(binding.filter_id);
    const cue = cues.get(binding.cue_id);
    if (!filter || !cue) throw new TypeError('Unknown filter or FX cue in raster binding.');
    const props = Object.create(null);
    propertiesFor(props, binding.props, filter.authored, binding.filter_id);
    filter.effects.push({cue, props});
  }

  function applyOverrides(values, overrides, label) {
    if (!record(overrides)) throw new TypeError(label + ' must be a filter map.');
    for (const [id, props] of Object.entries(overrides)) {
      const filter = filters.get(id);
      if (!filter) throw new TypeError(label + ' has unknown filter ' + id + '.');
      propertiesFor(values[id], props, filter.authored, id);
    }
  }

  return {
    frame(frame, {continuity, overrides = {}} = {}) {
      if (!Number.isInteger(frame) || frame < 0 || frame >= shot.frame_count) {
        throw new RangeError('Frame is outside the shot.');
      }
      const values = Object.create(null);
      for (const [id, {authored}] of filters) {
        values[id] = Object.create(null);
        for (const [name, spec] of Object.entries(authored)) values[id][name] = spec.default;
      }
      if (continuity !== undefined) {
        if (continuity.state_id !== shot.continuity.state_id) throw new TypeError('Continuity state does not match the shot.');
        applyOverrides(values, continuity.filters, 'Continuity overrides');
      }
      for (const [id, {tracks, effects}] of filters) {
        for (const [name, keys] of tracks) {
          const value = sample(keys, frame);
          if (value !== undefined) values[id][name] = value;
        }
        for (const {cue, props} of effects) {
          if (cue.frame <= frame && frame < cue.frame + cue.frames) Object.assign(values[id], props);
        }
      }
      applyOverrides(values, overrides, 'Frame overrides');
      for (const [id, {specs}] of filters) {
        for (const name of Object.keys(values[id])) values[id][name] = bound(values[id][name], specs[name]);
      }
      return {frame, continuity_state_id: shot.continuity.state_id, filters: values};
    }
  };
}
