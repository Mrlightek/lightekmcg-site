// Editable, rig-attached 2D props in actor-space, drawn using the same matrices
// as the hand. Clip timing makes handoffs and prop visibility non-destructive.
export const heldPropKinds={shell:'Conch shell',boat:'Paper boat',sheet:'Folded sheet'};
const finite=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
export function validateHeldProps(actor){
 const list=actor.heldProps;if(list===undefined)return;
 if(!Array.isArray(list)||list.length>24||list.some(p=>!p||typeof p.id!=='string'||p.id.length>64||!Object.prototype.hasOwnProperty.call(heldPropKinds,p.kind)||!actor.chibiRig?.bones.some(b=>b.name===p.bone)||!finite(p.start,0,600)||!finite(p.duration,.01,600)||!finite(p.x,-.3,.3)||!finite(p.y,-.3,.3)||!finite(p.scale,.005,.2)||!finite(p.rotate,-360,360))||new Set(list.map(p=>p.id)).size!==list.length)throw Error('Invalid rig-attached props.');
}
export function paintHeldProp(c,kind){
 const grad=(x,y,x2,y2,colors)=>{const g=c.createLinearGradient(x,y,x2,y2);colors.forEach(([t,v])=>g.addColorStop(t,v));return g;};
 const shape=(d,f,stroke=null,w=.5)=>{const p=new Path2D(d);if(f){c.fillStyle=f;c.fill(p);}if(stroke){c.strokeStyle=stroke;c.lineWidth=w;c.stroke(p);}};
 if(kind==='shell'){
   shape('M-25 10 Q-34 -3 -18 -18 L-11 -31 -4 -24 3 -35 9 -18 22 -21 20 -9 Q35 5 23 18 Q10 34 -10 22 Q-21 19 -25 10Z',grad(-20,-26,25,27,[[0,'#f2dbc0'],[.4,'#d6a57c'],[.8,'#9b5c4d'],[1,'#603a3b']]),'#6a443c',.9);
   shape('M-8 -13 Q17 -18 25 4 Q25 22 9 23 Q-13 19 -12 8 Q-9 1 2 3 Q11 8 4 14 Q-4 15 -4 9',null,'#733c3c',2.1);
   shape('M-21 6 Q-10 -4 -18 -15 M-14 16 Q-2 2 -10 -17 M9 21 Q18 16 15 2 M18 16 Q30 3 17 -9',null,'#f3d0a980',1.5);
   for(let i=0;i<12;i++){const x=-20+i*3;shape('M'+x+' '+(-9+i%3)+' q3 4 1 8',null,'#b57e6478',.5);}
 }else if(kind==='boat'){
   shape('M-35 6 L-24 19 27 19 36 4 11 8 0 -21 -15 8Z',grad(-23,-15,15,21,[[0,'#ffebcd'],[.50,'#d9c8a7'],[1,'#aa9479']]),'#756657',.7);
   shape('M-35 6 L0 14 36 4 M0 -21 L0 14 M-15 8 L0 14 11 8',null,'#947c6d',1);
   // The author's important word is actual painted text, not a subtitle.
   c.fillStyle='#544b42';c.font='bold 7px sans-serif';c.textAlign='center';c.fillText('HOME',12,17);
 }else{
   shape('M-29 -18 L26 -22 32 18 -24 21Z',grad(-25,-20,26,20,[[0,'#eadcc4'],[.6,'#c5b99e'],[1,'#958d7d']]),'#7f7461',.7);
   shape('M-26 -6 L29 -11 M-1 -19 L3 18',null,'#867d6d88',.9);
 }
}
export function drawHeldProps(c,actor,matrices,w,h,t,parallax=0){
 const r=actor.chibiRig;if(!r||!actor.heldProps?.length)return;
 c.save();c.scale(w/r.canvas.w,h/r.canvas.h);
 for(const p of actor.heldProps){if(t<p.start||t>=p.start+p.duration)continue;const bone=r.bones.find(b=>b.name===p.bone),m=matrices.get(p.bone);if(!bone||!m)continue;
  const part=r.parts.find(s=>s.bone===p.bone);c.save();c.translate(parallax*((part?.depth??.5)-.5),0);c.transform(...m);c.translate(bone.pivot[0]+p.x*r.canvas.h,bone.pivot[1]+p.y*r.canvas.h);c.rotate(p.rotate*Math.PI/180);c.scale(p.scale*r.canvas.h/72,p.scale*r.canvas.h/72);paintHeldProp(c,p.kind);c.restore();
 }
 c.restore();
}
