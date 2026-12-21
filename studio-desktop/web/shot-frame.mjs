import {sampleKeyframes} from './keyframe-sampling.mjs';
import {createRasterEvaluator} from './raster-state.mjs';
import {openCadScene} from './cad-scene.mjs';

export {segmentProgress, sampleKeyframes} from './keyframe-sampling.mjs';

const axes = ['x', 'y', 'z'];
const limit = (n, min, max) => Math.max(min, Math.min(max, n));

export function transitionAt(transition, frame, previousAvailable = false) {
  if (transition.type === 'cut' || frame >= transition.frames) return {incoming: 1, previous: 0, black: 0};
  const incoming = frame / transition.frames;
  const dissolve = previousAvailable && transition.type === 'crossfade';
  return {incoming, previous: dissolve ? 1 - incoming : 0, black: dissolve ? 0 : 1 - incoming};
}

function hashNoise(seed, frame, name) {
  let hash = (seed ^ frame) >>> 0;
  for (const c of name) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
  return ((hash >>> 0) / 4294967295) * 2 - 1;
}

function applyPhysics(poses, cues, frame, fps) {
  // Analytic preview proxies with absolute time, shared by Final and Draft.
  for (const cue of cues) {
    const pose = poses[cue.target_id];
    if (!pose || cue.name === 'none') continue;
    const t = (frame - cue.frame + (cue.preroll ?? 0)) / fps;
    const mass = cue.mass ?? 1;
    const wind = cue.wind ?? [0, 0, 0];
    const gravity = cue.gravity ?? [0, 0, -9.81];
    if (cue.name === 'cloth_sway' || cue.name === 'pendulum_swing') {
      const wave = Math.sin(t * (cue.name === 'cloth_sway' ? 6 : 3) / Math.sqrt(mass));
      pose.rotation_deg += wave * limit(8 + wind[0] * 2, -40, 40);
      pose.position_mm[0] += wave * wind[0] * 16;
      continue;
    }
    if (cue.name === 'collide' && cue.partner_id && poses[cue.partner_id]) {
      const partner = poses[cue.partner_id];
      const kick = Math.min(t, .25) * (cue.restitution ?? .35) * 350;
      const direction = Math.sign(pose.position_mm[0] - partner.position_mm[0]) || 1;
      pose.position_mm[0] += kick * direction / mass;
      partner.position_mm[0] -= kick * direction;
      continue;
    }
    const z = pose.position_mm[2];
    const acceleration = Math.max(0, -gravity[2] * 1000);
    const floor = Math.min(z, 0);
    const fall = acceleration ? Math.sqrt(2 * (z - floor) / acceleration) : Infinity;
    const live = Math.min(t, fall);
    pose.position_mm[2] = z + gravity[2] * 500 * live * live;
    if (cue.name === 'bounce' && t > fall) {
      const elapsed = t - fall;
      const upward = acceleration * fall * (cue.restitution ?? .72);
      pose.position_mm[2] = floor + Math.max(0, upward * elapsed - acceleration * .5 * elapsed * elapsed);
    }
    for (let axis = 0; axis < 2; axis++) pose.position_mm[axis] += (gravity[axis] + wind[axis] / mass) * 500 * live * live;
  }
}

export function createShotEvaluator(shot, cad, registry) {
  const refs = openCadScene(cad);
  if (shot.continuity.state_id !== cad.continuity_state_id || shot.shot_id !== cad.shot_id) {
    throw new TypeError('CAD scene does not match the shot.');
  }
  const raster = createRasterEvaluator(shot, registry);
  const layerTracks = Object.create(null);
  for (const track of shot.js.layer_motion ?? []) {
    const layer = layerTracks[track.layer_id] ?? (layerTracks[track.layer_id] = Object.create(null));
    layer[track.property] = track.keyframes;
  }
  const physics = [...shot.js.physics].sort((a, b) => a.frame - b.frame);
  const frames = (tracks, frame) => (name, fallback) => sampleKeyframes(tracks?.[name] ?? [], frame) ?? fallback;
  function pose(ref, kind, id, frame) {
    const anchor = ref.mount;
    const value = frames(cad.tracks[kind][id], frame);
    const local = axes.map((axis, index) => value(axis + '_mm', anchor.position_mm[index]));
    const parent = anchor.parent_id ? refs.anchor(anchor.parent_id) : null;
    const position = parent ? parent.basis.map((row, index) =>
      row.reduce((sum, v, axis) => sum + v * local[axis], parent.world_position_mm[index])) : local;
    return {position_mm: position, basis: anchor.basis, scale: value('scale', 1), rotation_deg: value('rotation_deg', 0)};
  }

  return {
    frame(frame, {continuity, overrides, previousAvailable = false} = {}) {
      const filters = raster.frame(frame, {continuity, overrides});
      const layers = Object.create(null);
      for (const layer of shot.gimp.layers) {
        const value = frames(layerTracks[layer.id], frame);
        layers[layer.id] = {
          x_px: value('x_px', 0), y_px: value('y_px', 0),
          scale: value('scale', 1), rotation_deg: value('rotation_deg', 0),
          anchor_x: value('anchor_x', .5), anchor_y: value('anchor_y', .5), opacity: value('opacity', layer.opacity)
        };
      }
      const geometry = Object.create(null);
      for (const id of Object.keys(cad.geometry)) geometry[id] = pose(refs.target({target_type: 'geometry', target_id: id}), 'geometry', id, frame);
      const cameras = Object.create(null);
      const fx = shot.js.fx.filter(cue => cue.frame <= frame && frame < cue.frame + cue.frames)
        .map(cue => ({...cue, elapsed: frame - cue.frame, progress: (frame - cue.frame) / cue.frames,
                      noise: hashNoise(shot.continuity.seed, frame, cue.id)}));
      for (const id of Object.keys(cad.cameras)) {
        const ref = refs.camera(id);
        const value = frames(cad.tracks.camera[id], frame);
        const camera = pose(ref, 'camera', id, frame);
        camera.target_mm = ref.target.world_position_mm;
        camera.focal_length_mm = value('focal_length_mm', ref.rig.focal_length_mm);
        camera.aperture_f = value('aperture_f', ref.rig.aperture_f);
        camera.focus_scale = 1;
        for (const cue of fx) {
          if (cue.name.startsWith('shake_')) camera.rotation_deg += cue.noise * (cue.name === 'shake_heavy' ? 2 : .7);
          if (cue.name === 'dof_focus') {
            camera.aperture_f = Math.min(camera.aperture_f, 2.4);
            camera.focus_scale = .83;
          }
        }
        cameras[id] = camera;
      }
      const active = new Map();
      for (const cue of physics) {
        if (cue.frame > frame) break;
        if (cue.name !== 'none') active.set(cue.target_id, cue);
        else if (cue.target_id) active.delete(cue.target_id);
        else active.clear();
      }
      const physicsState = [...active.values()].map(cue => ({...cue, elapsed: frame - cue.frame}));
      applyPhysics(geometry, physicsState, frame, shot.fps);
      const grid = shot.js.beat_grid;
      const beat = {tick: (frame - grid.origin_frame) * grid.bpm * grid.ticks_per_beat / (60 * shot.fps),
                    triggers: grid.triggers.filter(cue => cue.frame === frame)};
      return {...filters, layers, geometry, cameras, beat, fx, physics: physicsState,
              transition: transitionAt(shot.js.transition_in, frame, previousAvailable)};
    }
  };
}

export function planSequence(manifest, quality = manifest.mux.quality) {
  if (quality !== 'draft' && quality !== 'final') throw new RangeError('Unknown sequence quality.');
  let cursor = 0;
  const plan = [...manifest.chunks].sort((a, b) => a.assembly_order - b.assembly_order).map((chunk, order) => {
    if (chunk.assembly_order !== order || chunk.start_frame !== cursor ||
        !Number.isInteger(chunk.end_frame_exclusive) || chunk.end_frame_exclusive <= cursor ||
        !chunk.sequences[quality]) throw new RangeError('Invalid sequence chunk coverage.');
    cursor = chunk.end_frame_exclusive;
    return {id: chunk.id, start: chunk.start_frame, end: cursor, sequence: chunk.sequences[quality]};
  });
  if (cursor !== manifest.frame_count || !plan.length) throw new RangeError('Incomplete sequence.');
  return plan;
}
