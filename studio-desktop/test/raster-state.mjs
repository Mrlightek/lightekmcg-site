import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {createRasterEvaluator} from '../web/raster-state.mjs';

const load = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const registry = load('../web/raster-filter-contracts.json');
const fixture = () => load('../schemas/fixtures/waiting-room.shot-pipeline.json');
const blur = state => state.filters['background-blur'];
const layer = properties => ({'background-blur': properties});

test('applies author defaults and precedence with bounded injected values', () => {
  const shot = fixture();
  shot.js.filter_injections[0].keyframes[0].frame = 4;
  shot.gimp.fx_bindings = [{cue_id: 'focus-reaction', filter_id: 'background-blur', props: {radius_x_px: 10}}];
  const engine = createRasterEvaluator(shot, registry);
  const continuity = {state_id: shot.continuity.state_id, filters: layer({radius_x_px: 3})};
  assert.equal(blur(engine.frame(0)).radius_x_px, 2);
  assert.equal(blur(engine.frame(0, {continuity})).radius_x_px, 3);
  assert.equal(blur(engine.frame(4, {continuity})).radius_x_px, 2);
  assert.equal(blur(engine.frame(24, {continuity})).radius_x_px, 10);
  assert.equal(blur(engine.frame(71)).radius_x_px, 10);
  assert.equal(blur(engine.frame(72)).radius_x_px, 6);
  const result = engine.frame(24, {continuity, overrides: layer({radius_x_px: 100, radius_y_px: -1})});
  assert.equal(blur(result).radius_x_px, 16);
  assert.equal(blur(result).radius_y_px, 0);
  assert.throws(() => engine.frame(0, {continuity: {...continuity, state_id: 'previous'}}), /does not match/);
});

test('interpolates each property separately and deterministically out of order', () => {
  const shot = fixture();
  shot.js.filter_injections[0].keyframes[0].easing = {x1: 0.42, y1: 0, x2: 0.58, y2: 1};
  delete shot.js.filter_injections[0].keyframes[1].props.radius_y_px;
  const engine = createRasterEvaluator(shot, registry);
  const frame = engine.frame(24);
  engine.frame(95);
  engine.frame(0);
  assert.deepEqual(engine.frame(24), frame);
  assert.ok(Math.abs(blur(frame).radius_x_px - 4) < 1e-6);
  assert.equal(blur(frame).radius_y_px, 2);
  assert.equal(blur(engine.frame(48)).radius_x_px, 6);
});

test('rejects invalid or undeclared values and rounds integer contracts', () => {
  const shot = fixture();
  shot.gimp.filters.push({id: 'film', layer_id: 'set', operation: 'grain', parameters: [
    {name: 'seed_offset', type: 'integer', min: 0, max: 100, default: 2}
  ]});
  const engine = createRasterEvaluator(shot, registry);
  assert.equal(engine.frame(0).filters.film.seed_offset, 2);
  assert.equal(engine.frame(0, {overrides: {film: {seed_offset: 2.5}}}).filters.film.seed_offset, 3);
  for (const value of [null, true, '3', NaN, Infinity]) {
    assert.throws(() => engine.frame(0, {overrides: layer({radius_x_px: value})}), /finite number/);
  }
  assert.throws(() => engine.frame(0, {overrides: {film: {amount: 0.5}}}), /unknown property/);
  assert.throws(() => engine.frame(0, {overrides: {alien: {amount: 0.5}}}), /unknown filter/);
  assert.throws(() => engine.frame(96), /outside the shot/);
});
