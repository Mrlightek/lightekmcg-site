import {evaluate,finish} from './lmmi-engine.mjs';
import {drawCastaraStage} from './castara-stage.mjs';
import {drawHeldProps} from './held-props.mjs';
import {paintSceneEffects} from './scene-effects-library.mjs';
import {drawChibi,chibiArtSources,chibiMatrices} from './chibi-rig.mjs';
import {loadMotionGraphics,paintMotionGraphics} from './motion-graphics.mjs';
import {shotCast,shotPlace} from './creative-canvas.mjs';
import {prepareStageAttention} from './stage-third-eye.mjs';
import {eyeCameraViews} from './stage-eye-state.mjs';
import {captionFrame,paintCaptions,seriesAspect} from './caption-paint.mjs';
import {cameraMoveProgress} from './storyboard-camera.mjs';
import {pictureAt} from './timeline-edit.mjs';
import {loadStageTextures} from './stage3d-assets.mjs';
import {stormFlash} from './stage3d-motion.mjs';
import {renderStage3D} from './stage3d-render.mjs';
import {artworkRoles,cutoutChain,orderedLayers} from './artwork.mjs';
import {drawWishArtwork,wishArtSources} from './semantic-artwork.mjs';
import {focusAmount} from './cinematography.mjs';
import {effectLayer,portraitLight,practicalLight,softLayer} from './shot-effects.mjs';
import {drawLanternAction,drawQuay} from './quay-stage.mjs';
import {drawWindwardCoast} from './windward-coast.mjs';
import {drawMeasuredStage} from './measured-stage.mjs';
import {lastAt, solveArm, chairPlacement, floorHorizon, floorYAtDepth, setPropParallax, setAnchors, groundSurfaces, fps, actorPose, cameraGates} from './project.mjs';
import {speakingPortrait,speechPose} from './mouth.mjs';
import {animateUpperFace,upperFacePose} from './upper-face.mjs';
import {drawPortraitRelief} from './portrait-mesh.mjs';
import {applyMouthReaction,dialogueReaction} from './reaction.mjs';

const images = new Map();
const chairAtlas = './assets/chairs-3.4.9.webp';
const chairRows = ['DINING', 'LOUNGE', 'CINEMA', 'PATIO'];
const chairColumns = ['WEAVE', 'LEATHER', 'VELVET', 'RATTAN'];
const chairCell = 320;
const chairGroundAnchor = .875;
const floorStart = 516;
const floorEnd = 1360;

export async function loadArt(project) {
  if(project.motionGraphics){await loadMotionGraphics(project.motionGraphics);return;}
  await loadStageTextures(project.stage3d);
  const sources = new Set([chairAtlas, ...project.actors.filter(actor=>!actor.voiceOnly).flatMap(actor => [actor.art,...chibiArtSources(actor.chibiRig),...wishArtSources(actor)])]);
  const entries=await Promise.all([...sources].map(async url => {
    if(images.has(url))return [url,images.get(url)];
    const image=new Image();
    image.src=url;
    await image.decode();
    return [url,image];
  }));
  for(const url of images.keys())if(!sources.has(url))images.delete(url);
  for(const [url,image] of entries)images.set(url,image);
}

function rect(c, color, x, y, w, h) {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
}

function ellipse(c,color,x,y,rx,ry) {
  c.fillStyle = color; c.beginPath(); c.ellipse(x,y,rx,ry,0,0,Math.PI*2); c.fill();
}

function path(c, color, points, width = 0) {
  c.beginPath();
  points.forEach(([x,y],i) => i ? c.lineTo(x,y) : c.moveTo(x,y));
  if (width) { c.lineWidth = width; c.strokeStyle = color; c.stroke(); }
  else { c.fillStyle = color; c.fill(); }
}

function room(c, pan, planter) {
  const wall = c.createLinearGradient(100,0,1050,625);
  wall.addColorStop(0,'#58483f'); wall.addColorStop(.46,'#9e8168'); wall.addColorStop(1,'#3d3837');
  rect(c,wall,-5600,-2600,12500,3120);
  rect(c,'#393636',-5600,floorStart,12500,2780);
  const floorScale = (floorStart-floorHorizon)/(floorEnd-floorHorizon);
  for (let x=-3400; x<=4680; x+=224) {
    path(c,'#29252565',[[640+(x-640)*floorScale,floorStart],[x,floorEnd]],1.6);
  }
  // Equally spaced boards in depth spread farther apart toward the camera.
  for (let i=1;i<7;i++) {
    const y = floorHorizon+(floorStart-floorHorizon)/(1-i*.125);
    rect(c,'#29252565',-600,y,2450,1.5);
  }
  rect(c,'#272829',-600,503,2450,13);
  rect(c,'#57463c',-600,495,2450,7);

  c.save(); c.translate(pan*.12,0);
  rect(c,'#342b28',64,32,362,289); rect(c,'#bcaa83',74,40,342,272);
  const glass=c.createLinearGradient(80,30,450,320);
  glass.addColorStop(0,'#f7df9d'); glass.addColorStop(.6,'#9bb5aa'); glass.addColorStop(1,'#586d76');
  rect(c,glass,80,47,329,253);
  for (let i=0;i<9;i++) rect(c,i%2?'#637d78':'#758c83',84+i*36,154+(i*53)%75,28,143-(i*53)%75);
  for (const x of [186,299]) rect(c,'#5f5446',x,47,7,253);
  rect(c,'#5f5446',80,171,329,7); rect(c,'#44362d',58,305,374,17);
  const sunlight=c.createLinearGradient(100,400,760,670);
  sunlight.addColorStop(0,'#d9b77a48');sunlight.addColorStop(1,'#d9b77a00');
  path(c,sunlight,[[89,514],[425,514],[861,706],[317,706]]);
  c.restore();

  c.save(); c.translate(pan*setPropParallax,0);
  rect(c,'#372e2b',1020,62,167,449); rect(c,'#605047',1030,73,147,429);
  rect(c,'#846858',1043,90,121,224); rect(c,'#ac7d64',1046,94,115,215);
  rect(c,'#d8cbb4',1067,145,73,99); rect(c,'#946852',1077,157,51,5);
  for (const y of [173,181,189,209,217]) rect(c,'#8f8779',1078,y,46,2);
  ellipse(c,'#b99057',1146,380,8,8);
  for (const [x,y] of [[527,100],[625,122]]) {
    rect(c,'#534239',x,y,77,102); rect(c,'#d0baa2',x+5,y+5,67,92);
    rect(c,'#92775e',x+11,y+11,55,80); ellipse(c,'#ad9c76',x+38,y+45,14,27);
  }
  const planterScale = setAnchors.planter.depth/planter.depth;
  c.translate(planter.x*1280,floorYAtDepth(planter.depth));
  c.scale(planterScale,planterScale);
  c.translate(-setAnchors.planter.x*1280,-floorYAtDepth(setAnchors.planter.depth));
  path(c,'#2c4034',[[194,553],[184,439],[199,491],[205,405],[214,495],[252,439],[217,557]],6);
  for(const [x,y] of [[178,450],[195,476],[213,437],[237,465],[218,482]]) ellipse(c,'#52624b',x,y,19,8);
  path(c,'#75534a',[[170,540],[236,540],[226,600],[179,600]]);
  c.restore();
}

const surfaceMarks = Array.from({length:280},(_,i)=>{
  const n = i+1;
  return {x:-1800+(n*197%4601), depth:1/(.15+(n*149%997)/1000*5.8), size:1+(n*23%11)};
});

function exterior(c,{surface,color,roadWidth=64,seed=0}) {
  const sky=c.createLinearGradient(0,-180,0,floorHorizon+12);
  sky.addColorStop(0,'#72a4ca');
  sky.addColorStop(1,surface==='sand'?'#f6dcad':'#e4ecda');
  rect(c,sky,-5600,-2600,12500,6000);
  path(c,'#aeb79b',[[-1300,344],[-270,313],[42,339],[255,305],[412,332],[620,293],
    [790,327],[1020,302],[1288,334],[1635,301],[2600,328],[2600,366],[-1300,366]]);
  const paved=surface==='road';
  const baseColor=color ?? groundSurfaces[surface].color;
  rect(c,paved?'#797d55':baseColor,-5600,floorHorizon,12500,3000);

  const plane = (x,y) => [640+(x-640)*(y-floorHorizon)/360,y];
  const far=floorHorizon+1, near=1560;
  const roadHalf=roadWidth*6.4;
  if(paved) {
    const strip=(left,right,top,bottom,fill)=>path(c,fill,
      [plane(left,top),plane(right,top),plane(right,bottom),plane(left,bottom)]);
    strip(640-roadHalf-26,640+roadHalf+26,far,near,'#96907a');
    strip(640-roadHalf,640+roadHalf,far,near,baseColor);
    for(const side of [-1,1]){
      const line=640+side*(roadHalf-18);
      strip(line-2,line+2,far,near,'#e5e1cc');
    }
    for(let i=0;i<20;i++){
      const inverseDepth=.7+i*.23;
      strip(635,645,floorHorizon+300/(inverseDepth+.10),floorHorizon+300/inverseDepth,'#d6b66b');
    }
  }
  const light=c.createLinearGradient(0,floorHorizon,0,980);
  light.addColorStop(0,'#e9d9ad72');
  light.addColorStop(.5,'#ffffff00');
  light.addColorStop(1,'#29241d35');
  rect(c,light,-1300,floorHorizon,3900,1740);

  c.save();
  for(const mark of surfaceMarks) {
    const {depth,size}=mark;
    const x=seed?((mark.x+1800+seed*67)%4601)-1800:mark.x;
    const y=floorHorizon+360*depth;
    const [px,py]=plane(x,y);
    const w=Math.max(.5,size*depth);
    const grass=surface==='grass'||(paved&&Math.abs(x-640)>roadHalf+26);
    if(grass){
      path(c,size%2?'#263c294d':'#bad08364',[[px,py],[px-w*.28,py-w*.8],[px+w*.12,py-w*.1]],Math.max(.45,w*.14));
    } else {
      ellipse(c,size%2?'#30271f2f':'#f2ddbd45',px,py,w*(surface==='sand'?2.2:1),Math.max(.35,w*.13));
    }
  }
  c.restore();
}

function drawChair(c,p) {
  const size = 224 * p.height / .85 / p.depth;
  const x = p.x * 1280;
  const y = floorYAtDepth(p.depth);
  const column = chairColumns.indexOf(p.finish), row = chairRows.indexOf(p.style);
  // The baked contact shadows share the feet's ground anchor.
  c.drawImage(images.get(chairAtlas), column*chairCell, row*chairCell, chairCell, chairCell,
    x-size*.5, y-size*chairGroundAnchor, size, size);
}

function actorFrame(a) {
  const img = images.get(a.art);
  const height = 465 * a.rig.height / 1.72 / a.depth;
  if(a.chibiRig?.meta?.characterComposition){
    const r=a.chibiRig,min=Math.min(...r.parts.map(p=>p.y)),max=Math.max(...r.parts.map(p=>p.y+p.h)),s=height/Math.max(1,max-min);
    return [a.x*1280-r.canvas.w*s*.5,718-max*s,r.canvas.w*s,r.canvas.h*s];
  }
  const h = a.portraitTrace ? height * .59 : height;
  const w = h * (img ? img.width / img.height : .67);
  return [a.x*1280-w*.5, 718-height, w, h];
}

// Give adjacent triangle clips a small overlap so independently antialiased
// edges never expose the background through the portrait.
function clipTriangle(c, points) {
  const edges=points.map(([x,y],i)=>{
    const [nextX,nextY]=points[(i+1)%3];
    const dx=nextX-x, dy=nextY-y, length=Math.hypot(dx,dy);
    return [dy/length,-dx/length,(dy*x-dx*y)/length+1.15];
  });
  const expanded=edges.map(([ax,ay,a],i)=>{
    const [bx,by,b]=edges[(i+2)%3], det=ax*by-ay*bx;
    return Math.abs(det)<.001?points[i]:[(a*by-ay*b)/det,(ax*b-a*bx)/det];
  });
  c.beginPath();
  c.moveTo(...expanded[0]);c.lineTo(...expanded[1]);c.lineTo(...expanded[2]);
  c.closePath();c.clip();
}

// Rotate the head as one piece and blend the tilt through the neck.
function warpPortrait(c,img,w,h,angle) {
  if(!angle){c.drawImage(img,0,0,w,h);return;}
  function at(x,y) {
    const progress=Math.min(1,Math.max(0,(.59-y/h)/.18));
    const weight=progress*progress*(3-2*progress);
    const radians=angle*weight, dx=x-w*.5, dy=y-h*.46;
    return [w*.5+dx*Math.cos(radians)-dy*Math.sin(radians),
      h*.46+dx*Math.sin(radians)+dy*Math.cos(radians)];
  }
  const breaks=[0,.41,.43,.45,.47,.49,.51,.53,.55,.57,.59,1];
  for(let i=0;i<breaks.length-1;i++){
    const y=h*breaks[i], bottom=h*breaks[i+1], height=bottom-y;
    const a=at(0,y),b=at(w,y),d=at(0,bottom),e=at(w,bottom);
    c.save();clipTriangle(c,[a,b,d]);
    c.transform((b[0]-a[0])/w,(b[1]-a[1])/w,(d[0]-a[0])/height,(d[1]-a[1])/height,...a);
    c.drawImage(img,0,-y,w,h);c.restore();
    c.save();clipTriangle(c,[b,e,d]);
    const dx=[e[0]-d[0],e[1]-d[1]], dy=[e[0]-b[0],e[1]-b[1]];
    c.transform(dx[0]/w,dx[1]/w,dy[0]/height,dy[1]/height,b[0]-dx[0],b[1]-dx[1]);
    c.drawImage(img,0,-y,w,h);c.restore();
  }
}

function layeredPortrait(actor,base,view,time,face={},speech=[0,1]) {
  const layers=Object.keys(artworkRoles).filter(role=>actor.layers?.[role]);
  if(!layers.length)return base;
  const c=effectLayer('character-artwork',base.naturalWidth,base.naturalHeight);
  const {width,height}=c.canvas;
  if(actor.modelGuide?.schema==='character-wish-rig/1'){drawWishArtwork(c,actor,images,width,height,time,face,speech,(640-view.x)*.002/1280*width);return c.canvas;}
  if(actor.modelGuide?.schema!=='character-guide/1')c.drawImage(base,0,0);
  for(const role of layers){
    const layer=actor.layers[role];
    const art=images.get(layer.art);
    if(!art||!layer.opacity)continue;
    const scale=Math.min(width/art.naturalWidth,height/art.naturalHeight);
    const w=art.naturalWidth*scale,h=art.naturalHeight*scale;
    const pan=actor.layerMode==='depth'?(640-view.x)*layer.depth*.002/1280:0;
    let source=art;
    const mask=images.get(layer.mask);
    if(mask){
      const stencil=effectLayer('cutout-mask',art.naturalWidth,art.naturalHeight);
      stencil.drawImage(art,0,0);
      stencil.globalCompositeOperation='destination-in';
      stencil.drawImage(mask,0,0,art.naturalWidth,art.naturalHeight);
      stencil.globalCompositeOperation='source-over';
      source=stencil.canvas;
    }
    c.save();
    c.globalAlpha=layer.opacity;
    for(const {pivot,angle} of cutoutChain(actor.layers,role,time)){
      c.translate(pivot[0]*width,pivot[1]*height);c.rotate(angle);c.translate(-pivot[0]*width,-pivot[1]*height);
    }
    c.drawImage(source,(width-w)/2+(layer.x+pan)*width,(height-h)/2+layer.y*height,w,h);
    c.restore();
  }
  c.globalAlpha=1;
  return c.canvas;
}

function drawActor(c,a,p,time,showRig,light,softness,view) {
  const base=images.get(a.art);
  if(!base)return;
  if(a.chibiRig){
    const poseTransform=actorPose(a,time),[x,y,w,h]=actorFrame({...a,...poseTransform});
    const target=light||softness>0?effectLayer('portrait',1312,752):c;
    target.save();if(target!==c)target.translate(16,16);
    cameraTransform(target,view);target.translate(x,y);
    const speechShape=speechPose(p,a,time),speech=speechShape[0],reaction=dialogueReaction(p,a,time);
    const opts={speech,speechShape,reaction,headAngle:poseTransform.headAngle+reaction.tilt,parallax:a.layerMode==='depth'?(640-view.x)*.08:0,guides:showRig};
    if(p.procedural?.recipe==='castara'){target.save();target.globalAlpha=.38;target.fillStyle='#1f2823';target.beginPath();target.ellipse(w*.5,(718-y)-4,w*.20,5,0,0,Math.PI*2);target.fill();target.restore();}
    drawChibi(target,a.chibiRig,images,w,h,time,opts);
    if(a.heldProps?.length)drawHeldProps(target,a,chibiMatrices(a.chibiRig,time,opts),w,h,time,opts.parallax);
    portraitLight(target,light,w,h);target.restore();
    if(target!==c)c.drawImage(softLayer(target.canvas,softness*12),-16,-16);
    return;
  }
  const poseTransform=actorPose(a,time);
  const [x,y,w,h]=actorFrame({...a,...poseTransform});
  const reaction=dialogueReaction(p,a,time);
  const rock=Math.sin(time*2+a.x*5)*2, bend=(poseTransform.headAngle+reaction.tilt)*Math.PI/180;
  const lineY=h*.48;
  const pose=applyMouthReaction(speechPose(p,a,time),reaction);
  const face=upperFacePose(p,a,time,reaction);
  const img=layeredPortrait(a,base,view,time,face,pose);
  const portrait=a.illustrated?img:animateUpperFace(speakingPortrait(img,a,pose),a,face);
  const isolated=light||softness>0?effectLayer('portrait',1312,752):null;
  const target=isolated ?? c;
  target.save();
  if(isolated)target.translate(16,16);
  cameraTransform(target,view);
  target.translate(x,y+rock);
  if(a.illustrated)target.drawImage(portrait,0,0,w,h);
  else if(a.portraitTrace)drawPortraitRelief(target,portrait,w,h,a.portraitTrace,bend,pose,face);
  else warpPortrait(target,portrait,w,h,bend);
  portraitLight(target,light,w,h);
  target.restore();
  if(isolated)c.drawImage(softLayer(isolated.canvas,softness*12),-16,-16);
  if(!showRig||a.illustrated)return;
  c.save();
  cameraTransform(c,view);
  c.translate(x,y+rock);
  if(a.portraitTrace){
    const drawPath=(points,color)=>path(c,color,points.map(([u,v])=>[u*w,v*h]),1.2);
    drawPath([...a.portraitTrace.outline,a.portraitTrace.outline[0]],'#ffd17c');
    for(const lid of a.portraitTrace.lids)drawPath([...lid,lid[0]],'#69d9df');
    for(const [u,v] of a.portraitTrace.eyes)ellipse(c,'#69d9df',u*w,v*h,2.5,2.5);
    const seam=a.portraitTrace.mouth, [cx,cy]=seam[Math.floor(seam.length/2)];
    const span=Math.max(.005,seam[seam.length-1][0]-seam[0][0]);
    drawPath(a.lipMarks?[a.lipMarks[0],a.lipMarks[2],a.lipMarks[1]]:seam.map(([u,v])=>
      [a.mouth[0]+(u-cx)*(a.mouthWidth??.17)/span,a.mouth[1]+v-cy]),'#69d9df');
    c.restore();return;
  }
  if(a.lipMarks){
    for(const [mx,my] of a.lipMarks)ellipse(c,'#69d9df',mx*w,my*h,3,3);
  }else if(a.art.startsWith('data:')){
    const [mx,my]=a.mouth;
    const half=(a.mouthWidth ?? .17)*w/2;
    path(c,'#69d9df',[[mx*w-half,my*h],[mx*w+half,my*h]],2);
    ellipse(c,'#69d9df',mx*w,my*h,3,3);
  }
  const bodyWidth = a.rig.shoulderWidth/a.rig.height*h;
  const shoulders = [w*.5-bodyWidth*.5,w*.5+bodyWidth*.5];
  const neck = [w*.5,lineY], pelvis = [w*.5,h*.89];
  path(c,'#ffd17c',[neck,pelvis],2);
  for (const [i, side] of ['left','right'].entries()) {
    const shoulder = [shoulders[i], h*.55], target = a.rig[side].wrist.map((v,j)=>v*[w,h][j]);
    const upper = a.rig.upperArm/a.rig.height*h, lower = a.rig.forearm/a.rig.height*h;
    const arm = solveArm(shoulder,target,upper,lower,i===0?1:-1);
    path(c,'#ffd17c',[neck,shoulder,arm.elbow,arm.wrist],2);
    for(const point of [shoulder,arm.elbow,arm.wrist]) ellipse(c,'#ffd17c',...point,5,5);
  }
  for(const point of [neck,pelvis]) ellipse(c,'#ffd17c',...point,5,5);
  c.restore();
}

export function cameraView(project,time) {
  prepareStageAttention(project,time);
  const edit=project.timelineEdited?pictureAt(project,time):null;
  const fallback=lastAt(project.shots,time)??project.shots[0];
  const origin=edit?(edit.start-edit.inFrame)/fps:fallback.start;
  const shot=edit?{...edit.item,start:origin}:fallback;
  const target=shotCast(project,shot).find(a=>a.id===shot.target);
  const end=edit?origin+edit.sourceLength/fps:
    project.shots.reduce((next,cut)=>cut.start>shot.start?Math.min(next,cut.start):next,project.duration);
  const fraction=Math.min(1,Math.max(0,(time-origin)/Math.max(1/fps,end-origin-1/fps)));
  const progress=fraction*fraction*(3-2*fraction);
  const amount=(shot.moveAmount ?? 12)/100;
  const gate=cameraGates[shot.gate ?? 'full'];
  // Fit the desqueezed horizontal gate into the 16:9 delivery frame.
  const effectiveWidth=gate.width*(shot.squeeze ?? 1);
  let scale=shot.focal/35*cameraGates.full.width/effectiveWidth;
  let x=(target?actorPose(target,time).x*1280:640)+(shot.frameX ?? 0)*12.8;
  let y=(target?470:360)+(shot.frameY ?? 0)*7.2;
  const motion=cameraMoveProgress(shot.move,progress);
  switch(shot.move) {
    case 'push': scale*=1+amount*progress; break;
    case 'pull': scale*=1+amount*(1-progress); break;
    case 'snapLeft':
    case 'left': x-=1280*amount*motion/scale; break;
    case 'snapRight':
    case 'right': x+=1280*amount*motion/scale; break;
    case 'tilt': y-=720*amount*progress; break;
  }
  return {shot,scale,x,y,progress,time,effectiveWidth,gap:project.timelineEdited&&!edit};
}

function backdrop(c, project, pan, time) {
  if(project.measuredSet){drawMeasuredStage(c,project.measuredSet);return;}
  if(project.emptyStage){rect(c,'#222029',-6500,-3500,14300,8000);return;}
  if(project.procedural?.recipe==='quay'){drawQuay(c,time,project.procedural.seed);return;}
  if(project.procedural?.recipe==='castara'){drawCastaraStage(c,time,pan,project.procedural.seed);return;}
  if(project.procedural?.recipe==='coast'){drawWindwardCoast(c,time,pan,project.procedural.seed);return;}
  const outside=project.ground && project.ground.surface!=='room';
  if(outside) exterior(c,project.ground);
  else room(c,pan,project.planter ?? setAnchors.planter);
  if(project.showChair!==false)drawChair(c,{...project.chair,...chairPlacement(project,pan)});
}

function cast(c,project,time,selected,view) {
  const {shot}=view;
  const lights=shot.lighting?.cast ?? {};
  shotCast(project,shot).filter(actor=>!actor.voiceOnly).sort((a,b)=>actorPose(b,time).depth-actorPose(a,time).depth)
    .forEach(actor=>{
      const light=Object.prototype.hasOwnProperty.call(lights,actor.id)?lights[actor.id]:null;
      drawActor(c,actor,project,time,selected===actor.id,light,focusAmount(shot.focus,time-shot.start,actor.id),view);
    });
  const hand=shot.canvasLinks?.lantern;
  const actor=hand&&project.procedural?.recipe==='quay'&&shot.canvasLinks?.place!=='empty'?
    shotCast(project,shot).find(person=>person.id===hand):null;
  if(actor){
    const [x,y,w,h]=actorFrame({...actor,...actorPose(actor,time)});
    c.save();
    cameraTransform(c,view);
    drawLanternAction(c,{x,y,w,h,mirror:actor.x>.5,progress:view.progress,time});
    c.restore();
  }
}

function vignette(c) {
  const shade=c.createRadialGradient(640,330,230,640,340,760);
  shade.addColorStop(0,'#1f121400');shade.addColorStop(1,'#180f1178');
  rect(c,shade,0,0,1280,720);
}

function guides(c) {
  c.save();
  c.strokeStyle='#ffffff80';
  c.lineWidth=1.6;
  for(const fraction of [1/3,2/3]) {
    path(c,c.strokeStyle,[[1280*fraction,0],[1280*fraction,720]],1.6);
    path(c,c.strokeStyle,[[0,720*fraction],[1280,720*fraction]],1.6);
  }
  c.strokeStyle='#ffffffaa';c.setLineDash([6,5]);
  c.strokeRect(64,36,1152,648);c.restore();
}

function cameraTransform(c,{scale,x,y}) {
  c.translate(640,360);c.scale(scale,scale);c.translate(-x,-y);
}

// Fixed seeds make weather scrub, play, and export at the same positions.
const particles=Array.from({length:360},(_,i)=>({
  x:(i*713)%1327,y:(i*311)%769,size:.25+(i*37%101)/101
}));
const wrap=(value,period)=>((value%period)+period)%period;

function weatherLayer(c,weather,time,foreground) {
  if(!weather||weather.kind==='clear'||weather.intensity===0)return;
  const strength=weather.intensity/100;
  if(weather.kind==='fog'){
    if(!foreground){
      const fog=c.createLinearGradient(0,210,0,720);
      fog.addColorStop(0,`rgba(211,220,223,${.22*strength})`);
      fog.addColorStop(.45,`rgba(220,226,226,${.65*strength})`);
      fog.addColorStop(1,`rgba(192,206,213,${.32*strength})`);
      rect(c,fog,0,0,1280,720);
    }
    return;
  }
  const rain=weather.kind==='rain';
  const count=Math.round(strength*(rain?360:240));
  const wind=weather.wind/100;
  c.save();
  for(let i=foreground?1:0;i<count;i+=2){
    const seed=particles[i], depth=foreground?1:.5, scale=depth*seed.size;
    const drift=wind*(rain?170:75)*depth;
    const phase=seed.x*.018+time*2;
    const x=wrap(seed.x+time*drift+Math.sin(phase)*(rain?4:18)*scale,1327)-20;
    const speed=(rain?420:46)*(.55+scale);
    const y=wrap(seed.y+time*speed,769)-20;
    c.globalAlpha=(rain?.27:.67)*(.45+scale*.45);
    if(rain)path(c,'#d3e4f5',[[x-drift*scale*.032,y-22*scale],[x,y]],.55+scale);
    else ellipse(c,'#f1f4f7',x,y,2.3*scale,2.3*scale);
  }
  c.restore();
}

// The real-time preview is a projection of the canonical film set, not a
// second editable stage. Native ray tracing remains the look reference.
export function filmStagePreview(project){
  const stage=project.stage3d,film=project.filmScene;
  if(!stage||!film?.stageBinding)return stage;
  const materials=new Map(film.filmMaterials.map(m=>[m.id,m]));
  const color=c=>'#'+c.map(v=>Math.round(Math.pow(v,1/2.2)*255).toString(16).padStart(2,'0')).join('');
  const objects=film.filmObjects.filter(o=>o.shape==='cube'&&o.rotation[0]===0&&o.rotation[2]===0).map(o=>{
    const m=materials.get(o.material);return {id:'film-preview-'+o.id,name:o.name,kind:'box',x:o.position[0],y:o.position[1]-o.size[1]/2,z:o.position[2],width:o.size[0],height:o.size[1],depth:o.size[2],rotation:o.rotation[1],color:color(m.color),roughness:m.roughness,metallic:m.metalness};
  });
  return {...stage,objects:[...stage.objects,...objects]};
}

function drawBackground(c,project,time,view) {
  const {shot}=view;
  const world=project.use3D!==false?filmStagePreview(project):null;
  const softness=world?0:focusAmount(shot.focus,time-shot.start,'');
  const target=softness>0?effectLayer('set',1312,752):c;
  target.save();
  if(target!==c)target.translate(16,16);
  if(world){
    const density=c.getTransform().a;
    const stage=renderStage3D(world,view,Math.round(1280*density),Math.round(720*density));
    target.drawImage(stage,0,0,1280,720);
  }else{
    cameraTransform(target,view);
    backdrop(target,shotPlace(project,shot),(640-view.x)/3,time);
  }
  if(shot.lighting?.practical)practicalLight(target,shot.lighting.practical);
  target.restore();
  if(target!==c)c.drawImage(softLayer(target.canvas,softness*10),-16,-16);
  weatherLayer(c,project.weather,time,false);
}

function drawCast(c,project,time,view,selected) {
  if(!project.stage3d||project.use3D===false)cast(c,project,time,selected,view);
}

function finishFrame(c,project,time,includeEffects=true) {
  if(includeEffects)paintSceneEffects(c,project,time);
  weatherLayer(c,project.weather,time,true);
  const storm=project.use3D!==false?project.stage3d?.storm:null, flash=stormFlash(storm,time);
  if(flash>.04){
    c.save();
    c.globalAlpha=Math.min(1,flash);
    const seed=Math.floor((time-storm.start)/storm.interval), x=400+((seed*199)%610);
    const points=Array.from({length:10},(_,i)=>[x+i*9+Math.sin(i*3.23+seed)*31,i*39]);
    path(c,'#a3caff80',points,9);
    path(c,'#e8f4ff',points,2);
    path(c,'#abbfff',[[points[4][0],156],[x-39,200],[x-78,277]],1.4);
    c.restore();
  }
  vignette(c);
  if(project.deliveryFrame!=='portrait')lowerThird(c,project,time);
}

export const defaultTitleStyle={font:'sans-serif',align:'left',ink:'#fff5ea',background:'#201a1a',accent:'#f1b071',
  size:32,detailSize:21,weight:700,tracking:0,leading:10,x:5,y:92,opacity:93,italic:false};

function styleTitle(c,title,frameWidth=1280){
  const style=title.style, padding=16;
  const font=(size,weight)=>(style.italic?'italic ':'')+weight+' '+size+'px '+style.font;
  const measure=text=>[...text].reduce((width,char)=>width+c.measureText(char).width,0)+Math.max(0,[...text].length-1)*style.tracking;
  c.font=font(style.size,style.weight);
  const headlineWidth=measure(title.text);
  c.font=font(style.detailSize,400);
  const detailWidth=title.detail?measure(title.detail):0;
  const width=Math.min(1200,frameWidth-28,Math.max(headlineWidth,detailWidth)+2*padding);
  const height=2*padding+style.size+(title.detail?style.leading+style.detailSize:0);
  const align=style.align==='center'?.5:style.align==='right'?1:0;
  const edge=frameWidth<1280?14:0;
  const x=Math.max(edge,Math.min(frameWidth-width-edge,frameWidth*style.x/100-width*align));
  const y=Math.max(0,Math.min(720-height,720*style.y/100-height));
  c.save();c.globalAlpha=style.opacity/100;
  rect(c,style.background,x,y,width,height);rect(c,style.accent,x,y,4,height);
  c.restore();
  c.fillStyle=style.ink;
  c.textBaseline='middle';
  const line=(text,at)=>{
    const widthText=measure(text), fit=Math.min(1,(width-padding*2)/Math.max(1,widthText));
    c.save();c.translate(x+padding+(width-padding*2-widthText*fit)*align,at);c.scale(fit,1);
    if(style.tracking){
      for(const char of text){c.fillText(char,0,0);c.translate(c.measureText(char).width+style.tracking,0);}
    }else c.fillText(text,0,0);
    c.restore();
  };
  c.font=font(style.size,style.weight);line(title.text,y+padding+style.size/2);
  if(title.detail){c.font=font(style.detailSize,400);line(title.detail,y+padding+style.size+style.leading+style.detailSize/2);}
}

function lowerThird(c,project,time,frameWidth=1280) {
  const title=lastAt((project.titles ?? []).filter(item=>time<item.start+item.duration-1e-8),time);
  if(!title)return;
  c.save();
  if(title.style){styleTitle(c,title,frameWidth);c.restore();return;}
  c.textBaseline='alphabetic';
  c.font='bold 32px -apple-system, system-ui, sans-serif';
  const headlineWidth=c.measureText(title.text).width;
  c.font='21px -apple-system, system-ui, sans-serif';
  const detailWidth=c.measureText(title.detail).width;
  const width=Math.min(960,frameWidth-88,Math.max(headlineWidth,detailWidth)+50);
  const height=title.detail?92:62;
  const x=64,y=660-height;
  rect(c,'#201a1aee',x,y,width,height);
  rect(c,'#f1b071',x,y,4,height);
  c.fillStyle='#fff5ea';
  c.font='bold 32px -apple-system, system-ui, sans-serif';
  c.fillText(title.text,x+24,y+42,width-48);
  if(title.detail) {
    c.fillStyle='#f1cba7';
    c.font='21px -apple-system, system-ui, sans-serif';
    c.fillText(title.detail,x+24,y+72,width-48);
  }
  c.restore();
}

function centerStage(context,width,height){
  const scale=Math.max(width/1280,height/720);
  context.translate((width-1280*scale)/2,(height-720*scale)/2);
  context.scale(scale,scale);
}

function captionOverlay(context,project,time,width,height,showGuides){
  const frame=captionFrame(width,height,seriesAspect(project));
  paintCaptions(context,project,time,frame,showGuides);
  if(showGuides&&frame.w<width-1){
    context.save();context.strokeStyle='#9de2dcc0';context.strokeRect(frame.x,frame.y,frame.w,frame.h);context.restore();
  }
}

function portraitTitles(context,project,time,width,height){
  if(project.deliveryFrame!=='portrait')return;
  const frame=captionFrame(width,height,9/16);
  context.save();
  context.translate(frame.x,frame.y);
  context.scale(frame.h/720,frame.h/720);
  lowerThird(context,project,time,405);
  context.restore();
}

export function pictureFade(project,time,clip=pictureAt(project,time)){
  const shot=clip?.item;
  if(!shot?.fadeIn&&!shot?.fadeOut)return 0;
  const position=time-clip.start/fps, remaining=(clip.start+clip.length)/fps-time;
  return Math.min(1,Math.max(0,shot.fadeIn?1-position/shot.fadeIn:0,shot.fadeOut?1-remaining/shot.fadeOut:0));
}

function fadePicture(context,project,time,width,height){
  const amount=pictureFade(project,time);
  if(amount)rect(context,'rgba(5,13,22,'+amount+')',0,0,width,height);
}

export function renderCaptionMonitor(canvas,project,time,showGuides){
  const context=canvas.getContext('2d');
  context.clearRect(0,0,canvas.width,canvas.height);
  fadePicture(context,project,time,canvas.width,canvas.height);
  captionOverlay(context,project,time,canvas.width,canvas.height,showGuides);
}

export function renderDeliveryOverlay(canvas,project,time){
  const context=canvas.getContext('2d');
  context.save();
  centerStage(context,canvas.width,canvas.height);
  finishFrame(context,project,time,false);
  context.restore();
  portraitTitles(context,project,time,canvas.width,canvas.height);
  fadePicture(context,project,time,canvas.width,canvas.height);
  paintCaptions(context,project,time,{x:0,y:0,w:canvas.width,h:canvas.height});
}

import {grade} from './cast-grade.mjs';
export function stage(canvas,project,time,selected=null,showGuides=false,delivery=false) {
  ungradedStage(canvas,project,time,selected,showGuides,delivery);
  grade(canvas,project.visualProfile,project.productionBrief?.medium==='2D'?project.productionBrief.style:null);
}
function ungradedStage(canvas,project,time,selected,showGuides,delivery) {
  if(!['lmmi.multimedia/1.2','lmmi.multimedia/1.3','lmmi.multimedia/1.4','lmmi.multimedia/1.5','lmmi.multimedia/1.6','lmmi.multimedia/1.7','lmmi.multimedia/1.8','lmmi.multimedia/1.9','lmmi.multimedia/1.10','lmmi.multimedia/1.11'].includes(project.lmmi?.schema))return drawFrame(canvas,project,time,selected,showGuides,delivery);
  const frame=evaluate(project,time);
  drawFrame(canvas,frame.doc,frame.time,selected,showGuides,delivery);
  finish(canvas,frame.post);
}
function drawFrame(canvas,project,time,selected,showGuides,delivery) {
  if(project.motionGraphics){paintMotionGraphics(canvas,project,time);paintSceneEffects(canvas.getContext('2d'),project,time,canvas.width,canvas.height);return;}
  const c=canvas.getContext('2d'), view=cameraView(project,time);
  const eyes=project.use3D!==false?eyeCameraViews(project.stage3d,view):null;
  if(eyes){
    const open=eyes.some(channel=>channel.eye.open>0);
    c.save();centerStage(c,canvas.width,canvas.height);
    if(open&&!view.gap){
      const density=c.getTransform().a;
      c.drawImage(renderStage3D(filmStagePreview(project),view,Math.round(1280*density),Math.round(720*density)),0,0,1280,720);
    }else rect(c,'#000',0,0,1280,720);
    paintSceneEffects(c,project,time);c.restore();
    return;
  }
  c.clearRect(0,0,canvas.width,canvas.height);
  c.save();centerStage(c,canvas.width,canvas.height);
  if(view.gap)rect(c,'#000',0,0,1280,720);
  else{
    drawBackground(c,project,time,view);
    drawCast(c,project,time,view,selected);
  }
  finishFrame(c,project,time);
  c.restore();
  portraitTitles(c,project,time,canvas.width,canvas.height);
  fadePicture(c,project,time,canvas.width,canvas.height);
  if(delivery)paintCaptions(c,project,time,{x:0,y:0,w:canvas.width,h:canvas.height});
  else captionOverlay(c,project,time,canvas.width,canvas.height,showGuides);
}

// Stack transparent passes in the same order as the Canvas preview.
// Each pass is clipped independently before the native GPU composites it.
export function stageLayers(canvas,project,time,selected,showGuides) {
  const c=canvas.getContext('2d'), view=cameraView(project,time);
  const width=canvas.width,height=canvas.height/3;
  c.clearRect(0,0,canvas.width,canvas.height);
  const passes=[
    c=>drawBackground(c,project,time,view),
    c=>drawCast(c,project,time,view,selected),
    c=>{finishFrame(c,project,time);if(showGuides)guides(c);}
  ];
  for(let i=0;i<passes.length;i++) {
    c.save();c.translate(0,i*height);
    c.beginPath();c.rect(0,0,width,height);c.clip();
    c.scale(width/1280,height/720);
    passes[i](c);c.restore();
    if(i===2){
      c.save();c.translate(0,i*height);
      captionOverlay(c,project,time,width,height,showGuides);
      c.restore();
    }
  }
}


export function stageOverlay(canvas,project,time,showGuides){
  const c=canvas.getContext('2d'), {shot}=cameraView(project,time);
  c.clearRect(0,0,canvas.width,canvas.height);
  c.save();c.scale(canvas.width/1280,canvas.height/720);
  if(shot.lighting?.practical)practicalLight(c,shot.lighting.practical);
  weatherLayer(c,project.weather,time,false);
  finishFrame(c,project,time);
  if(showGuides)guides(c);
  c.restore();
  captionOverlay(c,project,time,canvas.width,canvas.height,showGuides);
}
