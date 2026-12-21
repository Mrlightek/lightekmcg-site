import {readFileSync} from 'node:fs';
import {createShotEvaluator} from './web/shot-frame.mjs';
import {openCadScene} from './web/cad-scene.mjs';
import {presets, verifyProjection} from './bridge-camera-qa.mjs';

const [shotPath,scenePath]=process.argv.slice(2);
const load=path=>JSON.parse(readFileSync(path,'utf8'));
const shot=load(shotPath), scene=load(scenePath);
const catalog=load(new URL('./web/raster-filter-contracts.json',import.meta.url));
const evaluator=createShotEvaluator(shot,scene,catalog);
const frames=Array.from({length:shot.frame_count},(_,i)=>evaluator.frame(i));
const camera=frames[0].cameras[scene.active_camera_id];
const anchor=openCadScene(scene).anchor('room').world_position_mm;
const projections=Object.fromEntries(Object.entries(presets).map(
  ([name,focal])=>[name,verifyProjection({...camera,focal_length_mm:focal},anchor,360/640)]));
process.stdout.write(JSON.stringify({frames,camera:{id:scene.active_camera_id,...camera},projections}));
