import {footprint} from './measured-set.mjs';

export function shotRegisters(course,{scene,clip,frame,fps,height,aspect,prop,preview},options) {
  const width=Math.round(height*aspect);
  const [w,h]=options.preset==='draft'?[Math.max(1,Math.floor(width/2)),Math.max(1,Math.floor(height/2))]:[width,height];
  if(course==='graphics'){
    if(!preview)throw new Error('Capture the shot preview to sample its colors.');
    const pixels=preview.getContext('2d');
    const sample=point=>pixels.getImageData(point.x,point.y,1,1).data[0];
    return [sample(options.foreground),sample(options.background),options.alpha,w,h];
  }
  if(course==='cad'){
    const door=scene.measuredSet?.doorway;
    if(!door?.enabled||scene.measuredSet.walls?.back===false||!prop)
      throw new Error('Set up a measured doorway and select a Stage prop, then capture the shot.');
    const mm=value=>Math.round(value*1000);
    return [mm(door.x),mm(prop.x-door.x),mm(door.width),mm(footprint(prop)[0]*2),options.margin];
  }
  if(course==='motion')return [clip.start,clip.start+clip.length-1,frame,
    Math.max(1,Math.round(60*fps/scene.bpm)),options.transition];
  if(course==='pipeline')return [clip.start,clip.length,
    Math.max(1,Math.round((scene.videoRender?.chunkSeconds??3)*fps)),Math.ceil(w*h*4/1024),options.ready];
  return [clip.inFrame,clip.inFrame+clip.length,options.handles,clip.sourceLength,fps];
}

export function operand(text) {
  const input=text.trim();
  if(/^r[0-9]+$/i.test(input))return {ref:Number(input.slice(1))};
  if(/^-?[0-9]+$/.test(input)&&Math.abs(Number(input))<=100000)return Number(input);
  throw new Error('Use a register like r0 or a whole number between −100000 and 100000.');
}
