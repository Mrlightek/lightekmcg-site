// Locally painted, independently rigged human character. No network or model.
import {validateChibiRig} from './chibi-rig.mjs';
const W=440,H=720;
export const kaiTemplate=Object.freeze({name:'Kai',style:Object.freeze({skin:'#8f5238',hair:'#20161b',eyes:'#655034',coat:'#244f98',pants:'#262c34',hairStyle:'curls',outfit:'jacket'})});
function canvas(){const c=document.createElement('canvas');c.width=W;c.height=H;return c;}
const color=(hex,k)=>'#'+[1,3,5].map(i=>Math.max(0,Math.min(255,Math.round(parseInt(hex.slice(i,i+2),16)*k))).toString(16).padStart(2,'0')).join('');
function gradient(c,base,x,y,x2,y2){const g=c.createLinearGradient(x,y,x2,y2);g.addColorStop(0,color(base,1.22));g.addColorStop(.42,base);g.addColorStop(1,color(base,.68));return g;}
function shape(c,d,fill,stroke,line=1.6){const p=new Path2D(d);c.fillStyle=fill;c.fill(p);if(stroke){c.strokeStyle=stroke;c.lineWidth=line;c.stroke(p);}}
function oval(c,x,y,rx,ry,fill,stroke){c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fillStyle=fill;c.fill();if(stroke){c.strokeStyle=stroke;c.lineWidth=1.3;c.stroke();}}
function line(c,pts,stroke,width=2){c.beginPath();c.moveTo(...pts[0]);for(const p of pts.slice(1))c.lineTo(...p);c.strokeStyle=stroke;c.lineWidth=width;c.lineCap='round';c.stroke();}
export function createAuthoredRig({skin='#8f5238',hair='#271b1b',eyes='#5b3829',coat='#385d82',pants='#202735',hairStyle='curls',outfit='jacket'}={}){
  if(![skin,hair,eyes,coat,pants].every(v=>/^#[\da-f]{6}$/i.test(v))||!['curls','short','waves'].includes(hairStyle)||!['jacket','shirt'].includes(outfit))throw Error('Choose valid character colors and style.');
  const bones=[{name:'root',parent:null,pivot:[220,690]}],parts=[],base=canvas(),bc=base.getContext('2d');
  function part(name,parent,pivot,z,depth,paint){
    const c=canvas(),ctx=c.getContext('2d');paint(ctx);
    bones.push({name,parent,pivot});
    parts.push({name,bone:name,x:0,y:0,w:W,h:H,z,depth,art:c.toDataURL('image/png')});
  }
  const sk=c=>gradient(c,skin,135,140,310,245),cl=c=>gradient(c,coat,140,385,288,510),pa=c=>gradient(c,pants,160,500,268,640);
  const skinEdge=color(skin,.7),hairEdge=color(hair,.6),clothEdge=color(coat,.65);
  part('body','root',[220,486],4,.42,c=>{
    shape(c,'M176 342 Q220 329 264 342 L282 474 Q282 487 268 513 Q221 530 173 513 Q158 493 158 474 Z',cl(c),clothEdge);
    shape(c,'M203 329 L201 351 Q220 374 240 351 L237 329 Z',sk(c),skinEdge);
    if(outfit==='jacket'){
      shape(c,'M203 348 L191 373 L214 390 L205 508 L177 512 L163 475 L175 355 Z',gradient(c,coat,174,360,212,470),clothEdge);
      shape(c,'M240 348 L251 373 L227 389 L234 512 L268 509 L280 473 L264 354 Z',gradient(c,coat,242,350,275,500),clothEdge);
      line(c,[[221,392],[221,507]],'#cfb896',2);for(let i=0;i<4;i++)oval(c,224,405+i*24,2.1,2.1,'#e8caa1');
      line(c,[[171,455],[194,448]],color(coat,.55),2);line(c,[[266,455],[245,448]],color(coat,.55),2);
    }else{shape(c,'M201 348 Q220 364 240 348 L236 361 Q220 375 204 361 Z',color(coat,.65));}
    line(c,[[169,491],[184,497],[257,497],[273,490]],color(coat,.75),1.4);
  });
  // Hands, lower- and upper-limb silhouettes have shared joints and tuck-under overlaps.
  for(const side of ['l','r']){
    const flip=side==='l'?1:-1,x=220+flip*49;
    const mirror=c=>{if(flip===-1){c.translate(440,0);c.scale(-1,1);}};
    part('thigh_'+side,'body',[x,505],2,.33,c=>{mirror(c);shape(c,'M231 499 Q255 493 278 507 L275 581 Q255 599 233 581 Z',pa(c),color(pants,.62));line(c,[[264,519],[262,560]],color(pants,1.25));});
    part('shin_'+side,'thigh_'+side,[x,576],1,.31,c=>{mirror(c);shape(c,'M234 569 Q254 580 273 568 L269 654 Q248 665 236 651 Z',pa(c),color(pants,.6));line(c,[[261,589],[258,637]],color(pants,1.15),1.6);});
    part('foot_'+side,'shin_'+side,[x,650],3,.34,c=>{mirror(c);shape(c,'M235 641 Q251 650 270 641 L284 665 Q296 676 285 690 L231 691 Q220 685 230 670 Z',gradient(c,'#24272f',238,645,279,684),'#141820');shape(c,'M227 682 Q258 689 288 679 L288 689 L230 692 Z','#d7d1c6');line(c,[[248,660],[270,667]],'#b6b9b4',2);});
    part('arm_'+side,'body',[220+flip*47,367],5,.58,c=>{mirror(c);shape(c,'M267 351 Q285 350 296 375 L314 431 Q307 444 289 446 L268 409 Q256 384 267 351 Z',cl(c),clothEdge);line(c,[[280,369],[296,416]],color(coat,1.24),1.5);});
    part('forearm_'+side,'arm_'+side,[220+flip*83,434],6,.61,c=>{mirror(c);shape(c,'M288 426 Q302 429 313 424 L329 486 Q318 503 302 495 L287 461 Z',cl(c),clothEdge);shape(c,'M300 478 L327 472 L331 490 L302 498 Z',color(coat,.66));});
    part('hand_'+side,'forearm_'+side,[220+flip*95,488],7,.65,c=>{mirror(c);shape(c,'M307 485 L327 480 Q336 493 334 510 Q332 522 322 526 Q312 530 307 520 L304 508 Q297 514 296 506 Z',sk(c),skinEdge);line(c,[[318,512],[320,521]],skinEdge,1);line(c,[[326,510],[329,517]],skinEdge,1);});
  }
  part('head','body',[220,330],8,.73,c=>{
    oval(c,118,232,22,31,sk(c),skinEdge);oval(c,322,232,22,31,sk(c),skinEdge);
    oval(c,119,235,11,19,color(skin,.83));oval(c,321,235,11,19,color(skin,.83));
    shape(c,'M112 161 Q135 84 220 86 Q308 88 328 163 L326 242 Q319 291 281 321 Q248 343 220 343 Q180 339 147 310 Q112 282 113 231 Z',sk(c),skinEdge,2);
    for(const x of [156,282]){const glow=c.createRadialGradient(x,266,0,x,266,30);glow.addColorStop(0,color(skin,1.16)+'7a');glow.addColorStop(1,color(skin,1.1)+'00');oval(c,x,266,30,20,glow);}
    shape(c,'M216 222 Q209 248 204 256 Q211 266 224 263 Q237 263 239 256 Q226 246 224 222 Z',gradient(c,skin,206,231,236,263));
    line(c,[[206,259],[214,262]],color(skin,.68),1.5);line(c,[[230,262],[237,258]],color(skin,.68),1.5);
    shape(c,'M140 196 Q164 176 190 190 L192 194 Q165 189 142 201 Z',hair);
    shape(c,'M249 189 Q276 176 299 196 L298 201 Q274 189 248 194 Z',hair);
  });
  part('hair','head',[220,120],10,.82,c=>{
    shape(c,'M106 221 Q89 155 117 103 Q151 43 221 45 Q289 45 323 105 Q345 151 333 218 L313 194 Q317 160 302 141 Q276 153 253 125 Q215 164 169 138 Q151 170 129 171 L127 209 Z',gradient(c,hair,123,70,316,202),hairEdge,2);
    if(hairStyle==='curls'){
      for(let i=0;i<25;i++){const a=Math.PI+i/24*Math.PI,x=220+109*Math.cos(a),y=147+79*Math.sin(a),r=14+5*Math.sin(i*2.1);oval(c,x,y,r,r,gradient(c,hair,x-r,y-r,x+r,y+r),hairEdge);}
      for(let i=0;i<9;i++){const x=132+i*22,y=112-14*Math.sin(i*.4);oval(c,x,y,16,13,gradient(c,hair,x-11,y-10,x+15,y+13),color(hair,.82));}
    }else if(hairStyle==='waves'){for(let i=0;i<8;i++)shape(c,'M'+(116+i*24)+' '+(137-15*Math.sin(i*.4))+' q18 -55 31 -29 q-12 -4 -21 34 Z',color(hair,1.18));}
    else{for(let i=0;i<8;i++)line(c,[[132+i*23,101],[153+i*18,88]],color(hair,1.14),1.8);}
  });
  for(const side of ['l','r']){const x=side==='l'?167:273;
    part('eye_'+side,'head',[x,224],11,.93,c=>{
      shape(c,'M'+(x-31)+' 224 Q'+x+' 194 '+(x+31)+' 224 Q'+x+' 247 '+(x-31)+' 224 Z','#fbf7ee',color(skin,.57),2.4);
      oval(c,x,224,15,16,gradient(c,eyes,x-10,214,x+13,236),'#352321');oval(c,x,224,7.8,9,'#141318');
      oval(c,x-5,218,4,4,'#ffffff');oval(c,x+6,229,1.7,1.7,'#e2eaff');
      line(c,[[x-31,224],[x-27,217],[x-17,210],[x,207],[x+17,210],[x+28,217],[x+31,224]],'#372422',2.8);
    });
  }
  part('mouth','head',[220,288],12,.95,c=>{
    shape(c,'M193 285 Q205 274 220 280 Q232 275 247 285 Q225 313 193 285 Z',gradient(c,color(skin,.74),210,277,228,300),color(skin,.65),1.2);
    shape(c,'M198 286 Q220 283 242 286 Q220 303 198 286 Z','#402329');shape(c,'M202 286 Q220 285 238 286 Q223 292 204 290 Z','#eee6d9');
  });
  const anim=(duration,loop,tracks)=>({duration,loop,tracks});
  const animations={
    idle:anim(4,true,{body:{scale:[[0,1,1],[2,1,1.012],[4,1,1]]},head:{rotate:[[0,0],[1,.9],[3,-.8],[4,0]]},arm_l:{rotate:[[0,0],[2,2],[4,0]]},arm_r:{rotate:[[0,0],[2,-2],[4,0]]}}),
    blink:anim(.22,false,{eye_l:{scale:[[0,1,1],[.09,1,.06],[.22,1,1]]},eye_r:{scale:[[0,1,1],[.09,1,.06],[.22,1,1]]}}),
    nod:anim(.9,false,{head:{rotate:[[0,0],[.3,4],[.6,-2],[.9,0]],translate:[[0,0,0],[.3,0,5],[.9,0,0]]}}),
    talk:anim(.55,true,{mouth:{scale:[[0,1,1],[.12,1.04,1.55],[.3,1,.85],[.45,1.05,1.4],[.55,1,1]]}}),
    wave:anim(2,false,{arm_l:{rotate:[[0,0],[.45,-130],[1.6,-130],[2,0]]},forearm_l:{rotate:[[0,0],[.45,-18],[.75,22],[1,-18],[1.3,22],[1.6,-18],[2,0]]}}),
    run:anim(.82,true,{thigh_l:{rotate:[[0,-32],[.41,30],[.82,-32]]},thigh_r:{rotate:[[0,30],[.41,-32],[.82,30]]},shin_l:{rotate:[[0,8],[.22,-58],[.41,5],[.82,8]]},shin_r:{rotate:[[0,5],[.41,8],[.63,-58],[.82,5]]},arm_l:{rotate:[[0,34],[.41,-34],[.82,34]]},arm_r:{rotate:[[0,-34],[.41,34],[.82,-34]]},forearm_l:{rotate:[[0,-42],[.82,-42]]},forearm_r:{rotate:[[0,42],[.82,42]]},body:{translate:[[0,0,0],[.2,0,-15],[.41,0,0],[.62,0,-15],[.82,0,0]]}}),
    dance:anim(2,true,{body:{rotate:[[0,0],[.5,7],[1,0],[1.5,-7],[2,0]],translate:[[0,0,0],[.5,14,6],[1,0,-7],[1.5,-14,6],[2,0,0]]},arm_l:{rotate:[[0,-30],[.5,-85],[1,-40],[1.5,-15],[2,-30]]},arm_r:{rotate:[[0,40],[.5,15],[1,30],[1.5,85],[2,40]]},thigh_l:{rotate:[[0,0],[.5,16],[1,0],[1.5,-14],[2,0]]},thigh_r:{rotate:[[0,0],[.5,-14],[1,0],[1.5,16],[2,0]]},head:{rotate:[[0,0],[.5,-8],[1,0],[1.5,8],[2,0]]}}),
    startled:anim(1.2,false,{body:{translate:[[0,0,0],[.18,0,-12],[.45,0,6],[1.2,0,0]],rotate:[[0,0],[.18,-5],[.6,2],[1.2,0]]},head:{rotate:[[0,0],[.18,8],[.6,-2],[1.2,0]]},eye_l:{scale:[[0,1,1],[.18,1.12,1.28],[.7,1,1],[1.2,1,1]]},eye_r:{scale:[[0,1,1],[.18,1.12,1.28],[.7,1,1],[1.2,1,1]]},mouth:{scale:[[0,1,1],[.18,.8,1.9],[.7,1,1],[1.2,1,1]]},arm_l:{rotate:[[0,0],[.18,-72],[.6,-32],[1.2,0]]},arm_r:{rotate:[[0,0],[.18,72],[.6,32],[1.2,0]]}}),
    walk:anim(1.2,true,{thigh_l:{rotate:[[0,-18],[.6,18],[1.2,-18]]},thigh_r:{rotate:[[0,18],[.6,-18],[1.2,18]]},shin_l:{rotate:[[0,0],[.3,-23],[.6,0],[1.2,0]]},shin_r:{rotate:[[0,0],[.6,0],[.9,-23],[1.2,0]]},arm_l:{rotate:[[0,14],[.6,-14],[1.2,14]]},arm_r:{rotate:[[0,-14],[.6,14],[1.2,-14]]},body:{translate:[[0,0,0],[.3,0,-5],[.6,0,0],[.9,0,-5],[1.2,0,0]]}})
  };
  const rig=validateChibiRig({format:'chibirig',version:1,mode:'authored',canvas:{w:W,h:H},bones,parts,animations,clips:[{name:'idle',start:0,duration:60},{name:'blink',start:1.8,duration:.22},{name:'blink',start:5.5,duration:.22}],meta:{tool:'Studio ChibiRig native author',style:{skin,hair,eyes,coat,pants,hairStyle,outfit}}});
  // Rest image provides existing project thumbnails, layout and asset export.
  return (async()=>{for(const p of [...parts].sort((a,b)=>a.z-b.z)){const i=new Image();i.src=p.art;await i.decode();bc.drawImage(i,0,0);}return {rig,art:base.toDataURL('image/png')};})();
}
