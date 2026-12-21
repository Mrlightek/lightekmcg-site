import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {planSequence, sampleKeyframes, transitionAt, createShotEvaluator} from '../web/shot-frame.mjs';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const fixture = () => read('../schemas/fixtures/waiting-room.shot-pipeline.json');

test('samples sparse easings from the outgoing key and holds endpoint values', () => {
  const keys = [{frame: 2, value: 10, easing: 'hold'}, {frame: 5, value: 20, easing: 'linear'},
                {frame: 9, value: 100, easing: 'hold'}];
  assert.equal(sampleKeyframes(keys, 0), undefined);
  assert.equal(sampleKeyframes(keys, 4), 10);
  assert.equal(sampleKeyframes(keys, 7), 60);
  assert.equal(sampleKeyframes(keys, 100), 100);
  assert.deepEqual(transitionAt({type: 'crossfade', frames: 8}, 2, true), {incoming: .25, previous: .75, black: 0});
  assert.deepEqual(transitionAt({type: 'crossfade', frames: 8}, 2), {incoming: .25, previous: 0, black: .75});
});

test('evaluates layer anchors, beats, filter animation and physics out of order', () => {
  const shot = fixture();
  const anchors = Object.fromEntries(shot.continuity.anchors.map(anchor => [anchor.id, {
    ...anchor, position_mm: anchor.position_mm, world_position_mm: anchor.position_mm,
    basis: [[1,0,0],[0,1,0],[0,0,1]]
  }]));
  const cad = {
    format: 'lightek.cad-scene', version: 1, shot_id: shot.shot_id,
    continuity_state_id: shot.continuity.state_id, continuity_hash: '0'.repeat(64),
    anchors, active_camera_id: shot.continuity.active_camera_id,
    geometry: Object.fromEntries(shot.cad.geometry.map(part => [part.id, part])),
    cameras: Object.fromEntries(shot.cad.cameras.map(camera => [camera.id, camera])),
    tracks: {geometry: {}, camera: {'slow-push': {y_mm: shot.js.motion[0].keyframes}}}
  };
  shot.js.layer_motion = [{layer_id: 'performer', property: 'anchor_x',
    keyframes: [{frame: 0, value: 0, easing: 'linear'}, {frame: 48, value: 1, easing: 'hold'}]}];
  shot.js.physics.push({id: 'stop', name: 'none', frame: 50, target_id: 'nevaeh-proxy'});
  const evaluator = createShotEvaluator(shot, cad, read('../web/raster-filter-contracts.json'));
  const middle = evaluator.frame(24);
  assert.equal(middle.layers.performer.anchor_x, .5);
  assert.equal(middle.beat.triggers[0].id, 'reaction');
  assert.equal(middle.cameras['slow-push'].focus_scale, .83);
  assert.equal(middle.filters['background-blur'].radius_x_px, 4);
  assert.notEqual(middle.geometry['nevaeh-proxy'].rotation_deg, 0);
  assert.equal(evaluator.frame(50).geometry['nevaeh-proxy'].rotation_deg, 0);
  assert.deepEqual(evaluator.frame(24), middle);
});

test('plans quality-specific contiguous ranges in assembly order', () => {
  const manifest = read('../schemas/fixtures/waiting-room.png-chunk-manifest.json');
  manifest.chunks.reverse();
  assert.deepEqual(planSequence(manifest, 'draft').map(chunk => [chunk.start, chunk.end, chunk.sequence.resolution.width]),
    [[0, 48, 540], [48, 96, 540]]);
  assert.equal(planSequence(manifest, 'final')[1].sequence.resolution.width, 1080);
  manifest.chunks[0].start_frame++;
  assert.throws(() => planSequence(manifest), /coverage/);
});
