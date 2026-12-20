// Native editable rest-space surface marks. The connected source component
// owns the marks (including its disconnected variants); they are not a screen
// overlay. Bounds keep recipes and painting costs predictable on older Macs.
export const humanSurfaceLayers=Object.freeze({
 head:['face','Face / skin'],brow_l:['face','Left brow'],brow_r:['face','Right brow'],
 eye_l:['face','Left eye'],eye_r:['face','Right eye'],mouth:['face','Lips'],
 hair:['hair','Hair / headwrap'],earring:['wardrobe','Jewellery'],body:['body','Torso'],
 skirt:['wardrobe','Skirt / shirt hem'],arm_l:['body','Left upper arm'],arm_r:['body','Right upper arm'],
 forearm_l:['body','Left forearm'],forearm_r:['body','Right forearm'],hand_l:['body','Left hand'],hand_r:['body','Right hand'],
 thigh_r:['body','Right thigh'],thigh_l:['body','Left thigh'],shin_l:['body','Left shin'],shin_r:['body','Right shin'],
 foot_l:['body','Left foot'],foot_r:['body','Right foot']
});
export const humanBrushes=Object.freeze({paint:'Paint',glaze:'Soft glaze',shadow:'Shadow',light:'Highlight',texture:'Grain'});
export function validateSurface(group,surface){
 if(!surface||typeof surface!=='object'||Array.isArray(surface))throw Error('Invalid surface artwork.');
 let total=0;
 for(const [id,strokes] of Object.entries(surface)){
  if(humanSurfaceLayers[id]?.[0]!==group||!Array.isArray(strokes)||strokes.length>128)throw Error('Invalid surface layer.');
  for(const s of strokes){
   if(!s||Object.keys(s).sort().join(',')!=='brush,color,opacity,points,size'||!Object.prototype.hasOwnProperty.call(humanBrushes,s.brush)||typeof s.color!=='string'||!/^#[a-f\d]{6}$/i.test(s.color)||
    !Number.isFinite(s.size)||s.size<.5||s.size>60||!Number.isFinite(s.opacity)||s.opacity<.05||s.opacity>1||!Array.isArray(s.points)||!s.points.length||s.points.length>160||
    s.points.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)||p[0]<0||p[0]>720||p[1]<0||p[1]>1150))throw Error('Invalid surface stroke.');
   total+=s.points.length;if(total>12000)throw Error('Surface has too many brush points.');
  }
 }
}
function stroke(c,s){
 c.save();c.strokeStyle=s.color;c.fillStyle=s.color;c.lineWidth=s.size;c.lineCap='round';c.lineJoin='round';c.globalAlpha=s.opacity;
 if(s.brush==='shadow')c.globalCompositeOperation='multiply';
 else if(s.brush==='light')c.globalCompositeOperation='screen';
 if(s.brush==='glaze'||s.brush==='texture'){
  const rad=s.size/2,step=Math.max(.5,rad*.4);let prior=s.points[0];
  const dab=(x,y)=>{if(s.brush==='glaze'){const g=c.createRadialGradient(x,y,0,x,y,rad);g.addColorStop(0,s.color);g.addColorStop(1,s.color+'00');c.fillStyle=g;c.beginPath();c.arc(x,y,rad,0,Math.PI*2);c.fill();}
   else{for(let i=0;i<8;i++){const a=i*2.399+Math.sin(x*7+y*3),r=rad*Math.sqrt((i+.5)/8);c.beginPath();c.arc(x+Math.cos(a)*r,y+Math.sin(a)*r,Math.max(.17,rad*.075),0,Math.PI*2);c.fill();}}};
  c.globalAlpha=s.opacity*(s.brush==='glaze'?.28:.5);dab(...prior);
  for(const p of s.points.slice(1)){const length=Math.hypot(p[0]-prior[0],p[1]-prior[1]),n=Math.max(1,Math.ceil(length/step));for(let i=1;i<=n;i++)dab(prior[0]+(p[0]-prior[0])*i/n,prior[1]+(p[1]-prior[1])*i/n);prior=p;}
 }else if(s.points.length===1){c.beginPath();c.arc(...s.points[0],s.size/2,0,Math.PI*2);c.fill();}
 else{c.beginPath();c.moveTo(...s.points[0]);for(const p of s.points.slice(1))c.lineTo(...p);c.stroke();}
 c.restore();
}
// Isolate the chosen anatomical layer, paint onto it, and mask the complete
// result to its original silhouette. The same marks follow expression plates
// and procedural anatomy warp, and move with the corresponding bone.
export function surfacePainter(base,strokes,head){
 if(!strokes?.length)return base;
 return target=>{
  const D=head?2.5:1.25,w=720,h=1150;
  const plate=document.createElement('canvas');plate.width=w*D;plate.height=Math.ceil(h*D);
  const c=plate.getContext('2d');c.scale(D,D);base(c);
  const mask=document.createElement('canvas');mask.width=plate.width;mask.height=plate.height;mask.getContext('2d').drawImage(plate,0,0);
  for(const s of strokes)stroke(c,s);
  c.save();c.setTransform(1,0,0,1,0,0);c.globalCompositeOperation='destination-in';c.drawImage(mask,0,0);c.restore();
  target.drawImage(plate,0,0,w,h);
 };
}
