export const finishColors = {
  WEAVE: '#a58b63', LEATHER: '#934a33', VELVET: '#583348', RATTAN: '#ae8248'
};
export const chairNames = {DINING: 'Dining', LOUNGE: 'Lounge', CINEMA: 'Cinema', PATIO: 'Patio'};
export const fps = 24;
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

const number = (n, min, max) => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;
const point = p => Array.isArray(p) && p.length === 2 && p.every(n => number(n, 0, 1));
const stamp = (n, d) => number(n, 0, d);
const image = v => typeof v === 'string' && (/^assets\/(nia|carter)\.webp$/.test(v)
  || /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v));
const audio = v => typeof v === 'string' && /^data:audio\/(wav|wave|x-wav|mpeg|mp4|ogg|webm|aiff|aac);base64,[A-Za-z0-9+/=]+$/.test(v);
const expression = name => name===undefined
  || (typeof name==='string' && Object.prototype.hasOwnProperty.call(expressions,name));
const text = (v, max = 100) => typeof v === 'string' && v.length > 0 && v.length <= max;

export function readProject(p) {
  if (!p || p.format !== 'lightek.studio' || p.version !== 1) {
    throw new Error('Choose a version 1 .ltkstudio project.');
  }
  const actors = p.actors;
  if (!text(p.title) || !text(p.show) || !text(p.scene) || !number(p.duration, 1, 60)
      || !number(p.bpm, 40, 200) || typeof p.music !== 'boolean' || !number(p.musicGain, 0, 1)
      || !actors?.length || !Array.isArray(actors) || actors.length > 8
      || !p.chair || !Object.prototype.hasOwnProperty.call(finishColors,p.chair.finish) || !Object.prototype.hasOwnProperty.call(chairNames,p.chair.style)
      || !number(p.chair.x,0,1) || !number(p.chair.depth,.65,1.8) || !number(p.chair.height,.4,1.5)) {
    throw new Error('Project geometry or settings are outside the supported range.');
  }
  for (const a of actors) {
    if (!text(a.id) || !text(a.name) || !image(a.art) || !point(a.mouth)
        || !number(a.x,0,1) || !number(a.depth,.65,1.8) || !number(a.rig?.height,1,2.5)
        || !number(a.rig.shoulderWidth,.24,.75) || !number(a.rig.upperArm,.15,.55)
        || !number(a.rig.forearm,.15,.50) || !number(a.rig.headAngle,-35,35)
        || !point(a.rig.left?.wrist) || !point(a.rig.right?.wrist)) {
      throw new Error('A character has an invalid rig or artwork.');
    }
  }
  const ids = new Set(actors.map(a => a.id));
  if (ids.size !== actors.length || !Array.isArray(p.shots) || !p.shots.length || p.shots.length > 48
      || !p.shots.some(s => s.start === 0)
      || p.shots.some(s => !text(s.id) || !text(s.name) || !number(s.focal,14,135)
        || !stamp(s.start,p.duration) || (s.target !== 'both' && !ids.has(s.target)))
      || !Array.isArray(p.lines) || p.lines.length > 80
      || p.lines.some(l => !text(l.id) || !text(l.text,450) || !ids.has(l.actor) || !stamp(l.start,p.duration)
        || !expression(l.delivery) || !expression(l.reaction)
        || !Array.isArray(l.takes) || l.takes.length > 12
        || (l.active !== null && !l.takes.some(t => t.id === l.active))
        || l.takes.some(t => !text(t.id) || !text(t.label) || !audio(t.audio) || !number(t.duration,0,120)
          || !Array.isArray(t.cues) || t.cues.length > 12000
          || t.cues.some(c => !number(c.start,0,t.duration) || !number(c.end,c.start,t.duration)
            || !text(c.value,8))))) {
    throw new Error('A camera, dialogue clip, or audio take is invalid.');
  }
  if(p.scoreNotes===undefined)p.scoreNotes=defaultNotes.slice();
  if(!Array.isArray(p.scoreNotes)||p.scoreNotes.length!==16
    ||p.scoreNotes.some(note=>!Number.isInteger(note)||!number(note,24,96))) {
    throw new Error('The score needs 16 MIDI notes from 24 through 96.');
  }
  if(p.blend&&(!text(p.blend.name,1000)||!Array.isArray(p.blend.objects)
    ||!Array.isArray(p.blend.notes)||p.blend.objects.some(o=>!o||!text(o.name,1000)
      ||(o.camera&&!number(o.camera.lens,.01,100000))))) {
    throw new Error('The legacy scene data is invalid.');
  }
  return p;
}

export const activeTake = line => line.takes.find(take => take.id === line.active);
export const lastAt = (items,time) => items.reduce((last,x) =>
  x.start <= time && (!last || x.start >= last.start) ? x : last, null);
