// First production performance: actual editable Studio shot, pose, motion and
// prop tracks. No generated movie or external renderer is imported.
import {readProject} from './project.mjs';
import {assignedActor} from './screenplay.mjs';
import {generateSet} from './procedural-set.mjs';
import {availableIK} from './chibi-ik.mjs';
import {validateChibiRig} from './chibi-rig.mjs';
const copy=x=>JSON.parse(JSON.stringify(x));
const blend=(weight=1,fade=.25,mode='replace')=>({mode,weight,in:fade,out:fade});
const clip=(name,start,duration,weight=1,fade=.25,mode='replace')=>({name,start,duration,blend:blend(weight,fade,mode)});
const R=(...rotate)=>({rotate}),T=(...translate)=>({translate});
const gaze=(...gaze)=>({gaze});
const expression=(name,duration,tracks,ik)=>({name,duration,loop:false,tracks,...(ik?{ik}:{})});
const prop=(id,kind,bone,start,duration,scale,rotate=0,x=0,y=0)=>({id,kind,bone,start,duration,scale,rotate,x,y});
export function isGrannyOpening(project,index=0){
 const h=project.productionPack?.segments?.[index]?.screenplay?.heading;
 return index===0&&typeof h==='string'&&/GRANNY.S YARD.*CASTARA.*TOBAGO/i.test(h)&&project.scene===h.slice(0,100);
}
function actorReady(actor){
 if(!actor?.chibiRig?.meta?.characterComposition||availableIK(actor.chibiRig).length!==4)throw Error('Use the local human composer to create Granny and the Boy before staging.');
 if(!actor.chibiRig.parts.some(p=>p.name==='eye_l'&&p.variants?.left))throw Error('Open the character composition and apply the updated artwork to refresh the expression rig first.');
 return copy(actor);
}
const bone=(a,n)=>a.chibiRig.bones.find(b=>b.name===n).pivot;
function normalized(a,[x,y]){return [x/a.chibiRig.canvas.w,y/a.chibiRig.canvas.h];}
function rest(a,n){return normalized(a,bone(a,n));}
function rel(a,n,dx,dy){const p=bone(a,n),h=a.chibiRig.canvas.h;return normalized(a,[p[0]+dx*h,p[1]+dy*h]);}
function track(a,endpoint,rows,bend=endpoint.endsWith('_l')?1:-1){
 return rows.map(([t,pos,w=1,b=bend])=>[t,...pos,w,b]);
}
function install(actor,motions,clips){
 const r=actor.chibiRig;
 for(const m of motions){const {name,...animation}=m;r.animations[name]=animation;}
 r.meta.customMotions=[...new Set([...(r.meta.customMotions??[]),...motions.map(m=>m.name)])];
 r.clips=clips;delete r.manual;delete r.ik;validateChibiRig(r);
}
function mark(t,x,depth,headAngle=0){return {time:t,x,depth,headAngle};}
function frame(a){
 const r=a.chibiRig,hi=Math.max(...r.parts.map(p=>p.y+p.h)),lo=Math.min(...r.parts.map(p=>p.y)),s=(465*a.rig.height/1.72/a.depth)/Math.max(1,hi-lo);
 return {x:a.x*1280-r.canvas.w*s/2,y:718-hi*s,s};
}
function sceneTarget(a,x,y){const f=frame(a);return normalized(a,[(x-f.x)/f.s,(y-f.y)/f.s]);}
export function stageGrannyOpening(project){
 if(!isGrannyOpening(project)||project.duration<41.9||project.lines.length!==3)throw Error('Prepare the first 42-second scene and its original dialogue before staging this performance.');
 const granny=actorReady(assignedActor(project,'GRANNY')),boy=actorReady(assignedActor(project,'BOY'));
 // Set and precise camera blocking — pre-existing character graph customizations
 // are preserved, as are recorded takes and original screenplay text.
 boy.x=.468;boy.depth=.86;granny.x=.587;granny.depth=1;
 boy.poses=[mark(0,boy.x,boy.depth),mark(22.5,boy.x,boy.depth),mark(27,boy.x,boy.depth),mark(41.958,boy.x,boy.depth)];
 granny.poses=[mark(0,.88,1),mark(23.5,.88,1),mark(27.2,granny.x,granny.depth),mark(41.958,granny.x,granny.depth)];
 const bR=rest(boy,'hand_r'),bL=rest(boy,'hand_l'),bFootL=rest(boy,'foot_l'),bFootR=rest(boy,'foot_r');
 const gL=rest(granny,'hand_l'),gR=rest(granny,'hand_r');
 const bChest=rel(boy,'body',.024,.07),bFoldR=[bChest[0]+.069,bChest[1]],bFoldL=[bChest[0]-.06,bChest[1]+.008];
 // Standing hand-to-hand position in common stage space.
 const bf=frame(boy),gf=frame(granny),bShoulder=bone(boy,'arm_r'),gShoulder=bone(granny,'arm_l');
 const sharedX=(bf.x+bShoulder[0]*bf.s+gf.x+gShoulder[0]*gf.s)/2;
 const sharedY=(bf.y+bShoulder[1]*bf.s+gf.y+gShoulder[1]*gf.s)/2+48;
 const giveB=sceneTarget(boy,sharedX,sharedY),giveG=sceneTarget(granny,sharedX,sharedY);
 // A frontal 2.5D crouch, with weighted IK keeping both ankles planted.
 const crouch=expression('boy-crouch-rise',19.2,{body:T([0,0,76],[14,0,76],[18.3,0,0],[19.2,0,0]),head:R([0,5],[12,5],[18.3,0],[19.2,0])},{
  foot_l:track(boy,'foot_l',[[0,bFootL],[14,bFootL],[18.3,bFootL],[19.2,bFootL,0]],1),
  foot_r:track(boy,'foot_r',[[0,bFootR],[14,bFootR],[18.3,bFootR],[19.2,bFootR,0]],-1)
 });
 const folding=expression('fold-home-boat',6,{head:R([0,5],[1,7],[2,5],[3,6],[4,4],[6,6]),eye_l:gaze([0,3],[6,3]),eye_r:gaze([0,3],[6,3]),hand_l:R([0,0],[2,14],[3,-4],[5,12],[6,0]),hand_r:R([0,0],[1,-16],[2,-4],[4,-18],[6,0])},{
  hand_l:track(boy,'hand_l',[[0,bFoldL],[1,[bFoldL[0]+.033,bFoldL[1]-.018]],[2,bFoldL],[3,[bFoldL[0]+.028,bFoldL[1]-.019]],[4,bFoldL],[6,bFoldL]]),
  hand_r:track(boy,'hand_r',[[0,bFoldR],[1,[bFoldR[0]-.02,bFoldR[1]+.02]],[2,bFoldR],[4,[bFoldR[0]-.025,bFoldR[1]-.02]],[6,bFoldR]])
 });
 const ear=normalized(boy,[bone(boy,'head')[0]+boy.chibiRig.canvas.w*.105,bone(boy,'head')[1]+76-58]);
 const listen=expression('boy-inspect-shell',8.3,{head:R([0,3],[1.5,-7],[3.5,-5],[4.6,4],[5.6,-5],[8.3,0]),brow_l:{translate:[[0,0,0],[1.8,0,-3],[4,0,2],[7,0,-3],[8.3,0,0]]},mouth:{shape:[[0,0],[2.3,6],[4.5,2],[7.4,0]]},eye_l:gaze([0,3],[1.5,1],[4,3],[6,1],[8.3,2]),eye_r:gaze([0,3],[1.5,1],[4,3],[6,1],[8.3,2])},{
  hand_r:track(boy,'hand_r',[[0,bFoldR],[1.2,ear],[3.9,ear],[4.3,bFoldR],[5.5,ear],[6.7,ear],[8.3,bFoldR]]),
  hand_l:track(boy,'hand_l',[[0,bFoldL],[2,bFoldL],[7,bFoldL],[8.3,bL,0]])
 });
 const offer=expression('boy-offer-shell',8,{head:R([0,1],[2,-2],[5,-3],[8,0]),eye_l:gaze([0,3],[2,2],[8,2]),eye_r:gaze([0,3],[2,2],[8,2]),hand_r:R([0,0],[3,-8],[5,-8],[8,0])},{
  hand_r:track(boy,'hand_r',[[0,bFoldR],[2,rel(boy,'body',.06,-.02)],[4.8,giveB],[7.2,giveB],[8,bR,0]]),
 });
 const take=expression('granny-receive-shell',7.3,{head:R([0,0],[1.2,3],[2.5,-2],[4.7,3],[7.3,2]),brow_l:{translate:[[0,0,0],[2.3,0,-1],[6.4,0,-5],[7.3,0,-3]]},eye_l:gaze([0,3],[1.5,1],[4.5,3],[7.3,1]),eye_r:gaze([0,3],[1.5,1],[4.5,3],[7.3,1])},{
   hand_l:track(granny,'hand_l',[[0,gL,0],[1.4,giveG],[2.1,giveG],[3.8,rel(granny,'head',-.10,-.05)],[5.1,rel(granny,'head',-.10,-.05)],[6.3,rel(granny,'body',-.035,-.05)],[7.3,rel(granny,'body',-.035,-.05)]])
 });
 const returnMotion=expression('granny-return-shell',6.3,{head:R([0,2],[1.6,3],[3,0],[6.3,-2]),eye_l:gaze([0,3],[1.2,1],[6.3,1]),eye_r:gaze([0,3],[1.2,1],[6.3,1])},{
  hand_l:track(granny,'hand_l',[[0,rel(granny,'body',-.035,-.05)],[1.5,giveG],[4,giveG],[6.3,gL,0]])
 });
 const receive=expression('boy-receive-shell',5,{head:R([0,-1],[1.3,-3],[3.8,6],[5,5]),eye_l:gaze([0,2],[2,2],[3.7,3],[5,3]),eye_r:gaze([0,2],[2,2],[3.7,3],[5,3])},{
  hand_r:track(boy,'hand_r',[[0,bR,0],[1.2,giveB],[2.4,giveB],[4.1,rel(boy,'body',.03,.03)],[5,rel(boy,'body',.03,.03)]])
 });
 // Face clips use independent layered channels. Cue-specific acting is
 // authored, not inferred from an external voice or video.
 const blinks=(a,times)=>times.map(t=>clip('blink',t,a.chibiRig.animations.blink.duration,1,0,'replace'));
 install(boy,[crouch,folding,listen,offer,receive],[
  clip('idle',0,42,.9,0,'add'),clip(crouch.name,8,19.2,1,0),clip(folding.name,8,6,1,0),clip(listen.name,14,8.3,1,0),
  clip('worry',17,2.5,.6,.15),clip('glance_right',21.3,2.2,.7,.12),clip(offer.name,22.3,8,1,.26),clip('smile',23.2,2.4,.58,.28),
  clip('listen',30.8,2.8,.7,.3),clip('thinking',34.4,3,.75,.25),clip(receive.name,37,5,1,.2),
  ...blinks(boy,[9.8,12.1,15.9,19.6,24.9,29.2,34.1,39.4])
 ]);
 install(granny,[take,returnMotion],[
  clip('idle',0,42,.83,0,'add'),clip('walk',23.5,3.7,.78,.3),clip('tenderness',26.6,3.5,.82,.35),
  clip(take.name,27.5,7.3,1,.2),clip('unease',32.9,4,1,.25),clip(returnMotion.name,34.8,6.3,1,0),
  ...blinks(granny,[27.3,31.7,35.4,39.7])
 ]);
 // Transfer at the moment both IK targets agree in world space.
 boy.heldProps=[prop('home','boat','hand_r',8,6,.10,-12,0,.012),prop('shell-first','shell','hand_r',14,15.1,.066,5,0,0),prop('shell-return','shell','hand_r',38.8,3.2,.066,5,0,0)];
 granny.heldProps=[prop('laundry','sheet','hand_r',23.5,18.5,.075,5,0,.019),prop('shell-listen','shell','hand_l',29.1,9.7,.057,8,0,0)];
 const sceneId='granny-yard';
 const shot=(id,name,start,focal,target,cast,frameY=0,move='push',amount=6,frameX=0)=>({id,name,start,focal,target,frameY,frameX,move,moveAmount:amount,canvasLinks:{scene:sceneId,cast}});
 const both=[boy.id,granny.id],shots=[
  shot('yard-establish','The silent bay',0,40,'both',[],-9,'push',5),
  shot('home-insert','HOME · folded paper',8,170,boy.id,[boy.id],13,'push',4),
  shot('shell-inspect','He listens to the shell',14,115,boy.id,[boy.id],-6,'push',5),
  shot('granny-entry','Granny steps onto the verandah',23.5,54,'both',both,10,'push',4),
  shot('shell-handoff','The shell changes hands',27.2,117,'both',both,20,'push',3,4),
  shot('granny-close','Not a sound',30.5,137,granny.id,[granny.id],-17,'push',3),
  shot('granny-concern','She knows something is wrong',34.2,155,granny.id,[granny.id],-17,'push',3),
  shot('return-shell','A careful return',37,76,'both',both,7,'pull',5,2)
 ];
 const timing=[18.1,23,28.1];
 const lines=project.lines.map((l,i)=>({...l,start:timing[i]}));
 const candidate={...project,...generateSet('castara',26),procedural:{recipe:'castara',seed:26},
  emptyStage:false,actors:project.actors.map(a=>a.id===boy.id?boy:a.id===granny.id?granny:a),
  shots,lines,creativeCanvas:{version:1,scenes:[{id:sceneId,name:'The silent shell'}]},music:false,musicGain:0};
 delete candidate.measuredSet;delete candidate.ground;delete candidate.stage3d;delete candidate.use3D;delete candidate.storyboard;delete candidate.timelineEdited;
 return readProject(candidate);
}
