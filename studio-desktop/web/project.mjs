import {validateHeldProps} from './held-props.mjs';
import {validateSceneEffects} from './scene-effects-library.mjs';
import {validDialogueHandoff} from './lmmi-dialogue-handoff.mjs';
import {validateMotionGraphics} from './motion-graphics.mjs';
import {validateStoryDNA} from './story-dna.mjs';
import {validateCreativeCanvas} from './creative-canvas.mjs';
import {validateCreator} from './creator.mjs';
import {buildNose} from './mesh-nose.mjs';
import {validRenderedMedia,validVideoRender} from './chunk-render.mjs';
import {validateBibleLibrary,voicePresets} from './series-bible.mjs';
import {timelineFps,validateTimeline} from './timeline-edit.mjs';
import {validRack} from './voice-rack.mjs';
import {validateStoryboard} from './storyboard.mjs';
import {graphDocument,validatePinned} from './dialogue-graph.mjs';
import {validateProduction} from './production-format.mjs';
import {validateCamera3D,validateStage3D} from './stage3d-project.mjs';
import {validPortraitTrace} from './portrait-mesh.mjs';
import {validArtwork,validLipMarks} from './artwork.mjs';
import {validWishRig} from './semantic-artwork.mjs';
import {validFocus,validLighting} from './cinematography.mjs';
import {validateSet} from './measured-set.mjs';
import {validateChibiRig} from './chibi-rig.mjs';
import {validatePattern} from './score.mjs';
import {validateSession} from './music-session.mjs';
import {screenplayLimit,notesLimit} from './screenplay.mjs';

export const pocketVoicePresets=voicePresets;

export const finishColors = {
  WEAVE: '#a58b63', LEATHER: '#934a33', VELVET: '#583348', RATTAN: '#ae8248'
};
export const chairNames = {DINING: 'Dining', LOUNGE: 'Lounge', CINEMA: 'Cinema', PATIO: 'Patio'};
export const groundSurfaces = {
  room: {label:'Room floor'},
  road: {label:'Paved road', color:'#494c51'},
  grass: {label:'Grass', color:'#65794a'},
  dirt: {label:'Dirt', color:'#916b4d'},
  sand: {label:'Sand', color:'#bf9b67'}
};
export const weatherPresets = {clear:'Clear',rain:'Rain',snow:'Snow',fog:'Fog'};
export const fps = timelineFps;
export const cameraMoves = {
  locked: 'Locked',
  push: 'Push in',
  pull: 'Pull back',
  left: 'Pan left',
  right: 'Pan right',
  tilt:'Tilt up',
  snapLeft:'Snap left',
  snapRight:'Snap right'
};
export const cameraGates = {
  full: {label:'Full frame · 36 × 24 mm', width:36},
  alexa: {label:'ALEXA 35 open gate · 27.99 × 19.22 mm', width:27.99},
  raptor: {label:'V-RAPTOR 8K VV · 40.96 × 21.60 mm', width:40.96},
  system65: {label:'System 65 · 52.63 × 23.01 mm', width:52.63}
};
export const lensProfiles = [
  ['', 'Custom'], ['14:1','14 mm · Extreme Wide'], ['18:1','18 mm · Interior Wide'],
  ['24:1','24 mm · Wide'], ['35:1','35 mm · Narrative'], ['50:1','50 mm · Standard'],
  ['65:1','65 mm · Dialogue'], ['85:1','85 mm · Portrait'], ['100:1','100 mm · Detail'],
  ['135:1','135 mm · Long'], ['40:1.5','40 mm · Anamorphic 1.5×'],
  ['50:2','50 mm · Anamorphic 2×'], ['75:2','75 mm · Anamorphic 2×']
];

export function actorPose(actor,time) {
  const keys=actor.poses;
  if(!keys?.length)return {x:actor.x,depth:actor.depth,headAngle:actor.rig.headAngle};
  const next=keys.findIndex(key=>key.time>time);
  if(next<0)return keys[keys.length-1];
  if(next===0)return keys[0];
  const a=keys[next-1], b=keys[next];
  const t=(time-a.time)/(b.time-a.time);
  const weight=t*t*(3-2*t);
  return {
    x:a.x+(b.x-a.x)*weight,
    depth:a.depth+(b.depth-a.depth)*weight,
    headAngle:a.headAngle+(b.headAngle-a.headAngle)*weight
  };
}
export const floorHorizon = 360;
export const chairGroundY = 637;
export const setPropParallax = .21;
export const horizontalOffsetLimit = 1.04;
export const floorYAtDepth = depth => floorHorizon+(chairGroundY-floorHorizon)/depth;
const depthOnFloor = y => (chairGroundY-floorHorizon)/(y-floorHorizon);
export const setAnchors = {
  floor: {label:'Floor', x:.5, depth:1},
  doorway: {label:'Doorway', x:1104/1280, depth:depthOnFloor(516)},
  planter: {label:'Planter', x:203/1280, depth:depthOnFloor(600)}
};

function attachmentTarget(project, target) {
  if(target==='planter') return project.planter ?? setAnchors.planter;
  if(target==='floor'||target==='doorway') return setAnchors[target];
  return null;
}

const anchorShift = (target,pan) => target==='floor' ? 0 : pan*setPropParallax/1280;

export function chairPlacement(project, pan=0) {
  const {chair} = project;
  const link = chair.attachment;
  const anchor = link && attachmentTarget(project,link.target);
  if(!anchor) return {x:chair.x, depth:chair.depth};
  return {
    x:clamp(anchor.x+link.offsetX+anchorShift(link.target,pan),0,1),
    depth:clamp(anchor.depth+link.offsetDepth,.65,1.8)
  };
}

export function attachChair(project, target, pan=0) {
  const {chair} = project;
  const position = chairPlacement(project,pan);
  const anchor = attachmentTarget(project,target);
  chair.x = clamp(position.x,0,1);
  chair.depth = position.depth;
  if(!anchor) {
    delete chair.attachment;
    return;
  }
  chair.attachment = {
    target,
    offsetX:position.x-anchorShift(target,pan)-anchor.x,
    offsetDepth:position.depth-anchor.depth
  };
}

export const defaultNotes = [48,55,58,62,45,52,55,59,43,50,53,57,46,53,57,60];
export const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const left = {shoulder: [0.23, 0.53], elbow: [0.18, 0.75], wrist: [0.25, 0.89]};
const right = {shoulder: [0.77, 0.53], elbow: [0.82, 0.75], wrist: [0.75, 0.89]};
export const defaultRig = () => ({height: 1.72, shoulderWidth: 0.42, upperArm: 0.31,
  forearm: 0.26, headAngle: 0, left: {...left}, right: {...right}});

export function solveArm(shoulder, wrist, upper, lower, side) {
  const angle = Math.atan2(wrist[1] - shoulder[1], wrist[0] - shoulder[0]);
  const distance = clamp(Math.hypot(wrist[0] - shoulder[0], wrist[1] - shoulder[1]),
    Math.abs(upper - lower) + 0.0001, upper + lower - 0.0001);
  const bend = Math.acos(clamp((upper ** 2 + distance ** 2 - lower ** 2) /
    (2 * upper * distance), -1, 1));
  return {elbow: [shoulder[0] + upper * Math.cos(angle + side * bend),
    shoulder[1] + upper * Math.sin(angle + side * bend)],
  wrist: [shoulder[0] + distance * Math.cos(angle), shoulder[1] + distance * Math.sin(angle)]};
}

export const expressions = Object.freeze({
  neutral: {label:'Neutral',brow:0,inner:0,smile:0,lookDown:0,tilt:0},
  quiet: {label:'Quiet',brow:.11,inner:.26,smile:-.18,lookDown:.12,tilt:.38},
  concerned: {label:'Concerned',brow:.43,inner:.85,smile:-.82,lookDown:.45,tilt:.85},
  doubtful: {label:'Doubtful',brow:-.25,inner:.60,smile:-.61,lookDown:.30,tilt:-1.1},
  reassured: {label:'Reassured',brow:.26,inner:.14,smile:.72,lookDown:.06,tilt:-.72},
  resolved: {label:'Resolved',brow:-.53,inner:.36,smile:-.18,lookDown:.08,tilt:.38}
});

export const sample = () => ({
  format: 'lightek.studio', version: 1, title: 'Signed', show: 'Nerd Gang',
  scene: 'Waiting room', duration: 20, bpm: 78, music: true, musicGain: .20,
  scoreNotes: defaultNotes.slice(),
  chair: {style: 'LOUNGE', finish: 'LEATHER', x: .71, depth: 1.02, height: .85},
  actors: [
    {id: 'nevaeh', name: 'Nevaeh', x: .38, depth: 1.05, art: 'assets/nia.webp',
      mouth: [.52, .33], rig: defaultRig()},
    {id: 'havic', name: 'Havic', x: .60, depth: 1.08, art: 'assets/carter.webp',
      mouth: [.51, .29], rig: {...defaultRig(), height: 1.85}}
  ],
  shots: [
    {id: 'master', name: 'Waiting room', start: 0, focal: 35, target: 'both'},
    {id: 'nevaeh-shot', name: 'Nevaeh close-up', start: 6.0, focal: 65, target: 'nevaeh'},
    {id: 'havic-shot', name: 'Havic reverse', start: 13.0, focal: 65, target: 'havic'}
  ],
  lines: [
    {id: 'opening', actor: 'nevaeh', start: 2.0, text: 'Did you see the notice on the door?', delivery: 'concerned', reaction: 'doubtful', takes: [], active: null},
    {id: 'reply', actor: 'havic', start: 5.0, text: 'I saw it. That is why I came.', delivery: 'resolved', reaction: 'concerned', takes: [], active: null},
    {id: 'waiting', actor: 'nevaeh', start: 8.0, text: 'My next client is already on her way.', delivery: 'concerned', reaction: 'concerned', takes: [], active: null},
    {id: 'answer', actor: 'havic', start: 14.0, text: 'Then let us start with what we can fix today.', delivery: 'resolved', reaction: 'reassured', takes: [], active: null}
  ]
});

export function blankProject({title='Untitled',show='Lightek Studio'}={}) {
  return {format:'lightek.studio',version:1,title,show,scene:'Untitled scene',
    duration:20,bpm:78,music:false,musicGain:.20,scoreNotes:[],
    emptyStage:true,showChair:false,
    chair:{style:'LOUNGE',finish:'LEATHER',x:.71,depth:1.02,height:.85},
    actors:[],shots:[{id:'master',name:'Master shot',start:0,focal:35,target:'both'}],lines:[]};
}

const number = (n, min, max) => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;
const point = p => Array.isArray(p) && p.length === 2 && p.every(n => number(n, 0, 1));
const stamp = (n, d) => number(n, 0, d);
const image = v => typeof v === 'string' && ((/^assets\/(nia|carter)\.webp$/.test(v) || v === 'assets/gatekeeper.png'||/^assets\/production\/(mira|jonah|abeni)\.svg$/.test(v))
  || /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v));
const audio = v => typeof v === 'string' && /^data:audio\/(wav|wave|x-wav|mpeg|mp4|ogg|webm|aiff|aac);base64,[A-Za-z0-9+/=]+$/.test(v);
const expression = name => name===undefined
  || (typeof name==='string' && Object.prototype.hasOwnProperty.call(expressions,name));
const text = (v, max = 100) => typeof v === 'string' && v.length > 0 && v.length <= max;

export function validateActor(a) {
  if (!a || !text(a.id) || !text(a.name) ||
      (a.voiceOnly!==undefined&&typeof a.voiceOnly!=='boolean')||
      (a.voiceOnly?(a.art!==undefined||a.layers!==undefined):!image(a.art))||!point(a.mouth)
      || (a.illustrated!==undefined&&typeof a.illustrated!=='boolean')
      || (a.layers!==undefined&&!validArtwork(a.layers,image))||!validWishRig(a)
      || (a.layerMode!==undefined&&!['flat','depth'].includes(a.layerMode))
      || (a.portraitTrace!==undefined&&!validPortraitTrace(a.portraitTrace))
      || (a.lipMarks!==undefined&&!validLipMarks(a.lipMarks))
      || (a.mouthWidth!==undefined&&!number(a.mouthWidth,.03,.35))
      || (a.voice!==undefined&&!['warm','deep'].includes(a.voice))
      || (a.voicePreset!==undefined&&!pocketVoicePresets.some(([key])=>key===a.voicePreset))
      || !number(a.x,0,1) || !number(a.depth,.65,1.8) || !number(a.rig?.height,1,2.5)
      || !number(a.rig.shoulderWidth,.24,.75) || !number(a.rig.upperArm,.15,.55)
      || !number(a.rig.forearm,.15,.50) || !number(a.rig.headAngle,-35,35)
      || !point(a.rig.left?.wrist) || !point(a.rig.right?.wrist)) {
    throw new Error('A character has an invalid rig or artwork.');
  }
  if(a.chibiRig!==undefined){if(a.voiceOnly)throw Error('Voice-only actors cannot have a character rig.');validateChibiRig(a.chibiRig);}
  validateHeldProps(a);
  return a;
}

export function readProject(p) {
  if (!p || p.format !== 'lightek.studio' || p.version !== 1) {
    throw new Error('Choose a version 1 .ltkstudio project.');
  }
  resolvePropertyLinks(p);
  if(p.measuredSet!==undefined)validateSet(p.measuredSet);
  if(p.deliveryFrame!==undefined&&!['portrait','landscape'].includes(p.deliveryFrame))
    throw new Error('Choose a supported delivery frame.');
  validateProduction(p);
  if(p.motionGraphics!==undefined)validateMotionGraphics(p.motionGraphics,p.duration);
  if(p.effects!==undefined)validateSceneEffects(p.effects);
  validateCreator(p.creator);
  if(p.productionReferences!==undefined&&(!Array.isArray(p.productionReferences)||
    p.productionReferences.some(r=>!text(r?.name,160)||r.source?.kind!=='Portrait.Reference'||
      !['commit','object','project','version'].every(k=>text(r.source[k],160))||r.portrait?.name!==r.name)))
    throw Error('Invalid portrait reference.');
  if(p.productionBrief!==undefined){
    const b=p.productionBrief;
    if(b?.schema!=='production-brief/1'||!['Manual','Assisted','Autonomous'].includes(b.mode)||
      !['created','draft'].includes(b.state)||b.fps!==24||!b.identity||!Array.isArray(b.recipes)||
      !['vision','genre','audience','language','setting','format','medium','style','quality','preview','resolution','frame'].every(k=>typeof b[k]==='string')||
      !['seasons','episodes','seconds'].every(k=>Number.isInteger(b[k])&&b[k]>0))
      throw Error('Invalid Film & Television production brief.');
  }
  if(p.stage3d!==undefined){
    validateStage3D(p.stage3d,p.duration);
    if(p.stage3d.objects.some(object=>object.topology?.nose&&object.topology.nose.nostrilAngle===undefined)){
      const objects=p.stage3d.objects.map(object=>{
        const topology=object.topology;
        return topology?.nose&&topology.nose.nostrilAngle===undefined?
          {...object,topology:buildNose(topology.nose,topology)}:object;
      });
      p={...p,stage3d:validateStage3D({...p.stage3d,objects},p.duration)};
    }
  }
  if(p.use3D!==undefined&&(typeof p.use3D!=='boolean'||(p.use3D&&!p.stage3d)))throw new Error('The stage mode is invalid.');
  const actors = p.actors;
  if (!text(p.title) || !text(p.show) || !text(p.scene) || !number(p.duration, 1, 60)
      || !number(p.bpm, 40, 200) || typeof p.music !== 'boolean' || !number(p.musicGain, 0, 1)
      || !Array.isArray(actors)
      || (p.emptyStage!==undefined&&typeof p.emptyStage!=='boolean')
      || (p.showChair!==undefined&&typeof p.showChair!=='boolean')
      || !p.chair || !Object.prototype.hasOwnProperty.call(finishColors,p.chair.finish) || !Object.prototype.hasOwnProperty.call(chairNames,p.chair.style)
      || !number(p.chair.x,0,1) || !number(p.chair.depth,.65,1.8) || !number(p.chair.height,.4,1.5)) {
    throw new Error('Project geometry or settings are outside the supported range.');
  }
  actors.forEach(validateActor);
  if(actors.some(a=>a.poses!==undefined&&(!Array.isArray(a.poses)||a.poses.length>120
      ||a.poses.some((key,i)=>!key||!stamp(key.time,p.duration)||key.time>=p.duration
        ||(i>0&&!(key.time>a.poses[i-1].time))||!number(key.x,0,1)||!number(key.depth,.65,1.8)
        ||!number(key.headAngle,-35,35))))) {
    throw new Error('A character has invalid staging keyframes.');
  }
  const titles=p.titles;
  if(titles!==undefined&&(!Array.isArray(titles)||titles.length>48
      ||titles.some(title=>!title||!text(title.id)||!text(title.text,64)
        ||typeof title.detail!=='string'||title.detail.length>80
        ||(title.style!==undefined&&(!title.style||
          !['sans-serif','serif','monospace'].includes(title.style.font)||!['left','center','right'].includes(title.style.align)||
          !['ink','background','accent'].every(key=>typeof title.style[key]==='string'&&/^#[0-9a-f]{6}$/i.test(title.style[key]))||
          !number(title.style.size,18,100)||!number(title.style.detailSize,12,72)||!number(title.style.weight,100,900)||
          !number(title.style.tracking,-5,24)||!number(title.style.leading,0,50)||
          !number(title.style.x,0,100)||!number(title.style.y,0,100)||!number(title.style.opacity,0,100)||
          typeof title.style.italic!=='boolean'))
        ||!stamp(title.start,p.duration)||title.start>=p.duration
        ||!number(title.duration,Math.min(1/fps,p.duration-title.start),p.duration)||title.start+title.duration>p.duration+1e-8)
      ||new Set(titles.map(title=>title.id)).size!==titles.length)) {
    throw new Error('The lower thirds contain invalid text or timing.');
  }
  const planter = p.planter;
  if(planter !== undefined && (!planter || !number(planter.x,0,1) || !number(planter.depth,.65,1.8))) {
    throw new Error('The planter has an invalid position.');
  }
  const ground = p.ground;
  if(ground !== undefined && (!ground || !Object.prototype.hasOwnProperty.call(groundSurfaces,ground.surface)
      || (ground.color !== undefined && (typeof ground.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(ground.color)))
      || (ground.seed!==undefined&&(!Number.isInteger(ground.seed)||!number(ground.seed,0,99999)))
      || (ground.roadWidth !== undefined && !number(ground.roadWidth,20,100)))) {
    throw new Error('The ground has an invalid surface, color or road width.');
  }
  const weather=p.weather;
  if(weather!==undefined&&(!weather||!Object.prototype.hasOwnProperty.call(weatherPresets,weather.kind)
      ||!number(weather.intensity,0,100)||!number(weather.wind,-100,100))) {
    throw new Error('The weather has invalid intensity or wind.');
  }
  const attachment = p.chair.attachment;
  if(attachment !== undefined && (!attachment || !attachmentTarget(p,attachment.target)
      || (ground?.surface && ground.surface!=='room' && attachment.target!=='floor')
      || !number(attachment.offsetX,-horizontalOffsetLimit,horizontalOffsetLimit) || !number(attachment.offsetDepth,-1.15,1.15))) {
    throw new Error('The chair has an invalid placement anchor or offset.');
  }
  const ids = new Set(actors.map(a => a.id));
  if(p.storyboard!==undefined)validateStoryboard(p.storyboard,ids,fps);
  const planning=p.planning;
  if(planning!==undefined&&(!planning||typeof planning.script!=='string'||planning.script.length>screenplayLimit
      ||(planning.renderer!==undefined&&!['cycles','cycles-core','cycles-host'].includes(planning.renderer))
      ||typeof planning.notes!=='string'||planning.notes.length>notesLimit
      ||!planning.casting||typeof planning.casting!=='object'||Array.isArray(planning.casting)
      ||Object.entries(planning.casting).some(([speaker,actor])=>!text(speaker,160)||!ids.has(actor)))) {
    throw new Error('The screenplay, production notes, or casting assignments are invalid.');
  }
  if (ids.size !== actors.length || !Array.isArray(p.shots) || !p.shots.length || p.shots.length > 288 || p.shots.filter(shot=>!shot.media).length > 48
      || (!p.timelineEdited&&!p.shots.some(s => s.start === 0))
      || p.shots.some(s => !text(s.id) || !text(s.name) || !number(s.focal,8,800)
        || !stamp(s.start,p.duration) || (s.target !== 'both' && !ids.has(s.target))
        || (s.camera3d !== undefined && (!validateCamera3D(s.camera3d)||
          (s.camera3d.focusObject&&!p.stage3d?.objects.some(object=>object.id===s.camera3d.focusObject))||
          (s.camera3d.attachment&&!p.stage3d?.objects.some(object=>object.id===s.camera3d.attachment.object))))
        || (s.focus !== undefined && !validFocus(s.focus,ids))
        || (s.lighting !== undefined && !validLighting(s.lighting,ids))
        || (s.gate !== undefined && !Object.prototype.hasOwnProperty.call(cameraGates,s.gate))
        || (s.squeeze !== undefined && !number(s.squeeze,1,2.2))
        || (s.frameX !== undefined && !number(s.frameX,-25,25))
        || (s.frameY !== undefined && !number(s.frameY,-25,25))
        || (s.move !== undefined && !Object.prototype.hasOwnProperty.call(cameraMoves,s.move))
        || (s.moveAmount !== undefined && !number(s.moveAmount,1,25))
        || (s.fadeIn!==undefined&&!number(s.fadeIn,0,2)) || (s.fadeOut!==undefined&&!number(s.fadeOut,0,2)))
      || !Array.isArray(p.lines) || p.lines.length > 80
      || p.lines.some(l => !text(l.id) || !text(l.text,450) || !ids.has(l.actor) || !stamp(l.start,p.duration)
        || (l.voiceRack!==undefined&&!validRack(l.voiceRack))
        || (l.plannedDuration!==undefined&&!number(l.plannedDuration,0,60))
        || !expression(l.delivery) || !expression(l.reaction)
        || (l.level!==undefined&&!number(l.level,0,1))
        || (l.direction!==undefined&&(!l.direction||!ids.has(l.direction.listener)
          ||l.direction.listener===l.actor||!number(l.direction.hold,0,4)
          ||!['natural','notice'].includes(l.direction.look)))
        || !Array.isArray(l.takes) || l.takes.length > 12
        || (l.active !== null && !l.takes.some(t => t.id === l.active))
        || l.takes.some(t => !text(t.id) || !text(t.label) || !audio(t.audio) || !number(t.duration,0,120)
          || (t.lmmi!==undefined&&!validDialogueHandoff(t.lmmi))
          || (t.rackSource!==undefined&&(!text(t.rackSource)||t.rackSource===t.id))
          || (t.rackSettings!==undefined&&!validRack(t.rackSettings))
          || (t.lipOffset !== undefined && !number(t.lipOffset,-1000,1000))
          || !Array.isArray(t.cues) || t.cues.length > 12000
          || t.cues.some(c => !number(c.start,0,t.duration) || !number(c.end,c.start,t.duration)
            || !text(c.value,8))))) {
    throw new Error('A camera, dialogue clip, or audio take is invalid.');
  }
  if(p.scorePattern!==undefined)validatePattern(p.scorePattern);
  if(p.musicSession!==undefined)validateSession(p.musicSession);
  if(p.scoreNotes===undefined)p.scoreNotes=[];
  if(!Array.isArray(p.scoreNotes)||![0,16].includes(p.scoreNotes.length)
    ||p.scoreNotes.some(note=>!Number.isInteger(note)||!number(note,24,96))) {
    throw new Error('The optional score needs either no notes or 16 notes from 24 through 96.');
  }
  if(p.blend&&(!text(p.blend.name,1000)||!Array.isArray(p.blend.objects)
    ||!Array.isArray(p.blend.notes)||p.blend.objects.some(o=>!o||!text(o.name,1000)
      ||(o.camera&&!number(o.camera.lens,.01,100000))))) {
    throw new Error('The legacy scene data is invalid.');
  }
  for(const line of p.lines){
    if(line.utterance!==undefined)graphDocument(line.utterance);
    for(const take of line.takes)validatePinned(take);
  }
  validateCreativeCanvas(p);
  validateStoryDNA(p);
  if(p.sequenceRole!==undefined&&(!p.sequenceRole||!['opening','closing','recap'].includes(p.sequenceRole.role)||
    (!text(p.sequenceRole.revision,100)||(p.sequenceRole.sourceRevision!==undefined&&!text(p.sequenceRole.sourceRevision,100)))))throw new Error('The sequence has an invalid role or revision.');
  validateTimeline(p);
  if((p.videoRender!==undefined&&!validVideoRender(p.videoRender))
    ||p.shots.some(shot=>(shot.media!==undefined&&(!validRenderedMedia(shot.media)||!shot.edit||
      shot.edit.inFrame+shot.edit.length>shot.media.frames))||
      (shot.renderPlaceholder!==undefined&&typeof shot.renderPlaceholder!=='boolean'))){
    throw new Error('The scene has invalid rendered video information.');
  }
  validateBibleLibrary(p.seriesBibles);
  return p;
}

export const activeTake = line => line.takes.find(take => take.id === line.active);
export const lastAt = (items,time) => items.reduce((last,x) =>
  x.start <= time && (!last || x.start >= last.start) ? x : last, null);

// Mirror LOM's bounded numeric bindings during an edit, before autosave.
const linkRanges={
  stage:{x:[-12,12],y:[-6,12],z:[-12,12],rotation:[-180,180],width:[.05,12],height:[.05,12],depth:[.05,12],roughness:[0,1],metallic:[0,1],emission:[0,4]},
  actor:{x:[0,1],depth:[.65,1.8]},shot:{focal:[8,800]},material:{roughness:[0,1],metallic:[0,1]}
};
export function resolvePropertyLinks(doc){
  if(doc.propertyLinks===undefined)return;
  if(!Array.isArray(doc.propertyLinks)||doc.propertyLinks.length>512)throw Error('Invalid property links.');
  const groups=new Map([['stage',doc.stage3d?.objects],['actor',doc.actors],['shot',doc.shots]]);
  const drivers=new Map(),computed=new Map(),active=new Set();
  function point({category,bind,slot,material,field}){
    const matches=groups.get(category)?.filter(o=>o.id===bind);
    if(matches?.length!==1)throw Error('Missing or ambiguous linked object '+bind);
    let obj=matches[0],kind=category;
    if(slot!==undefined||material!==undefined){
      obj=obj.rig?.materials?.[slot];kind='material';
      if(category!=='stage'||!Number.isInteger(slot)||!obj||obj.name!==material)throw Error('Linked material changed on '+bind);
    }
    const range=linkRanges[kind][field];
    if(!Array.isArray(range)||(!Object.prototype.hasOwnProperty.call(obj,field)&&field!=='emission'))throw Error('Missing linked property '+field);
    return {key:JSON.stringify([category,bind,slot,field]),obj,field,range};
  }
  for(const {source,target,scale=1,offset=0} of doc.propertyLinks){
    const dest=point(target);
    if(drivers.has(dest.key)||![scale,offset].every(x=>Number.isFinite(x)&&Math.abs(x)<=1e12))throw Error('Invalid driver for '+dest.field);
    drivers.set(dest.key,{dest,src:point(source),scale,offset});
  }
  function read({key,obj,field,range:[min,max]}){
    if(computed.has(key))return computed.get(key);
    if(active.has(key))throw Error('Cyclic property link at '+field);
    const driver=drivers.get(key);
    let value=obj[field]===undefined?0:obj[field];
    if(driver){
      active.add(key);
      value=read(driver.src)*driver.scale+driver.offset;
      active.delete(key);
    }
    if(!Number.isFinite(value)||value<min||value>max)throw Error('Linked '+field+' must be between '+min+' and '+max);
    computed.set(key,value);
    return value;
  }
  for(const {dest} of drivers.values())read(dest);
  for(const {dest} of drivers.values())dest.obj[dest.field]=computed.get(dest.key);
}
