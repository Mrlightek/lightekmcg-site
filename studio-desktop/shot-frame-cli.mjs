import {readFileSync} from 'node:fs';
import {createShotEvaluator, planSequence} from './web/shot-frame.mjs';

const [shotPath, manifestPath, scenePath, quality, chunkId, previous] = process.argv.slice(2);
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const shot = read(shotPath);
const manifest = read(manifestPath);
const plan = planSequence(manifest, quality);
const chunk = plan.find(item => item.id === chunkId);
if (!chunk) throw new RangeError('Unknown chunk.');
const scene = read(scenePath);
const source = manifest.chunks.find(item => item.id === chunkId);
if (scene.continuity_hash !== source.continuity_hash) throw new Error('Chunk continuity mismatch.');
const registry = read(new URL('./web/raster-filter-contracts.json', import.meta.url));
const evaluator = createShotEvaluator(shot, scene, registry);
const output = [];
for (let frame = chunk.start; frame < chunk.end; frame++) {
  output.push(evaluator.frame(frame, {previousAvailable: previous === 'previous'}));
}
process.stdout.write(JSON.stringify(output));
