import {rigImages} from './cinema-performance.mjs';
import {validateGuardian,loadGuardian,paintGuardian} from './guardian-ident.mjs';
import {validateCinematicPlate,loadCinematicPlates,paintCinematicPlate} from './cinematic-plates.mjs';
// Native canvas production graphics. Read and render the editable project
// contract; no external assets, proprietary template, or network service.
const caches=new Map();
const kinds=new Set(['brand','receipt','statement','choice','title','cinema','guardian']);
const isText=(v,n=120)=>typeof v==='string'&&v.length>0&&v.length<=n;
const finite=(v,a,b)=>typeof v==='number'&&Number.isFinite(v)&&v>=a&&v<=b;
export function validateMotionGraphics(g,duration){
  if(!g||g.version!==1||g.aspect!=='9:16'||!Array.isArray(g.cards)||!g.cards.length||g.cards.length>24)throw Error('Invalid motion graphics sequence.');
  if(g.logo!==undefined&&(typeof g.logo!=='string'||!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(g.logo)||g.logo.length>2e6))throw Error('Invalid embedded brand PNG.');
  let at=0,embeddedBytes=0;
  for(const c of g.cards){
    if(!c||!kinds.has(c.kind)||!finite(c.seconds,.5,c.kind==='cinema'?60:20)||!isText(c.heading,90)||!Array.isArray(c.lines)||c.lines.length>5||c.lines.some(l=>!isText(l,100)))throw Error('Invalid graphics card.');
    if(c.kind==='cinema'){validateCinematicPlate(c);embeddedBytes+=c.planes.reduce((n,p)=>n+p.image.length+rigImages(p).reduce((sum,a)=>sum+a.length,0),0);if(embeddedBytes>18e6)throw Error('Cinema scene exceeds embedded image budget.');}
    if(c.kind==='guardian'){validateGuardian(c);embeddedBytes+=c.hall.length+c.art.length+(c.backdrop?.source.length??0)+(c.sound?.source.length??0);if(embeddedBytes>18e6)throw Error('Ident scene exceeds embedded asset budget.');}
    if(c.kind==='brand'&&!g.logo)throw Error('Brand card needs an image.');
    if(c.kind==='receipt'&&(c.lines.length!==3||c.lines.some(r=>!r.includes('|')||r.split('|').length!==2||r.split('|').some(v=>!v.trim()))))throw Error('Receipt card needs three label/value rows.');
    if(c.kind==='title'&&c.lines.length<1)throw Error('Title card needs a subtitle.');
    if(c.kind==='choice'&&c.lines.length!==2)throw Error('Choice card needs two lines.');
    at+=c.seconds;
  }
  if(Math.abs(at-duration)>1e-5)throw Error('Graphics card duration must match the project.');
  if(g.signature!==undefined){
    if(!Array.isArray(g.signature)||g.signature.length<1||g.signature.length>8||g.signature.some(n=>!n||!finite(n.at,0,duration-.05)||!Number.isInteger(n.midi)||!finite(n.midi,24,76)||!finite(n.strength,.1,1)||(n.kind!==undefined&&!['tone','impact','riser','cinema-surge','cinema-strike','cinema-air'].includes(n.kind))||(n.duration!==undefined&&!finite(n.duration,.06,4))))throw Error('Invalid sonic signature.');
  }
  return g;
}
export async function loadMotionGraphics(g){
  if(g?.logo&&!caches.has(g.logo)){const img=new Image();img.src=g.logo;await img.decode();caches.set(g.logo,img)}
  for(const card of g?.cards??[]){if(card.kind==='cinema')await loadCinematicPlates(card,caches);else if(card.kind==='guardian')await loadGuardian(card);}
}
const clamp=x=>Math.max(0,Math.min(1,x));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
const lerp=(a,b,t)=>a+(b-a)*t;
const color={black:'#08090c',paper:'#f3ebd7',gold:'#dcb571',bright:'#ffe4ad',grey:'#99958c',red:'#e59880'};
function text(c,t,x,y,size,fill=color.paper,weight=600,align='left',family='Arial'){
  c.font=weight+' '+size+'px '+family;c.textAlign=align;c.textBaseline='alphabetic';c.fillStyle=fill;c.fillText(t,x,y);
}
function tracked(c,t,x,y,size,spacing,fill,weight=600,center=false){
  c.font=weight+' '+size+'px Arial';c.textBaseline='alphabetic';c.textAlign='left';
  const w=[...t].reduce((a,ch)=>a+c.measureText(ch).width,0)+spacing*(t.length-1);let xx=center?x-w/2:x;
  c.fillStyle=fill;for(const ch of t){c.fillText(ch,xx,y);xx+=c.measureText(ch).width+spacing}
}
function wrapped(c,t,x,y,max,size,leading,fill=color.paper,weight=700){
  c.font=weight+' '+size+'px Arial';const ws=t.split(/\s+/);let l='';
  for(const w of ws){const candidate=l?l+' '+w:w;if(c.measureText(candidate).width>max&&l){text(c,l,x,y,size,fill,weight);y+=leading;l=w;}else l=candidate;}
  if(l){text(c,l,x,y,size,fill,weight);y+=leading;}return y;
}
function line(c,x1,y1,x2,y2,stroke,width=1){c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.strokeStyle=stroke;c.lineWidth=width;c.stroke()}
const seed=(i)=>{const x=Math.sin(i*71.13+18.31)*43758.5453;return x-Math.floor(x)};
function background(c,w,h,t,mode){
  const grad=c.createRadialGradient(w*.49,h*.42,0,w*.5,h*.48,h*.72);grad.addColorStop(0,mode==='brand'?'#282116':'#211e1b');grad.addColorStop(.54,'#111116');grad.addColorStop(1,'#040508');c.fillStyle=grad;c.fillRect(0,0,w,h);
  // Deep, measured diagonal structure and subtle drifting dust, not a flicker.
  c.save();c.globalAlpha=.16;
  for(let i=-3;i<8;i++){const x=i*w*.30+Math.sin(t*.15)*18;line(c,x,-20,x+w*.68,h+20,'#66563c',1.6)}
  c.globalAlpha=1;
  for(let i=0;i<95;i++){const x=seed(i*3)*w,y=(seed(i*3+1)*h+t*(2+seed(i*3+2)*10))%h;c.fillStyle='rgba(244,207,144,'+(.025+seed(i+20)*.07)+')';c.fillRect(x,y,1.5,1.5)}
  c.restore();
  const vignette=c.createRadialGradient(w*.5,h*.51,h*.14,w*.5,h*.51,h*.75);vignette.addColorStop(0,'#0000');vignette.addColorStop(1,'#000a');c.fillStyle=vignette;c.fillRect(0,0,w,h);
}
function fade(c,progress){c.globalAlpha*=smooth(progress)}
function brand(c,g,card,w,h,t){
  const cx=w/2,cy=h*.43,z=lerp(1.18,1,smooth(t/2.2));
  c.save();c.translate(cx,cy);c.scale(z,z);
  // Three gold ribs at depth approach the central light aperture.
  for(let i=0;i<3;i++){const k=smooth((t-.10-i*.26)/.70);c.save();c.globalAlpha=k*.65;
    const a=lerp(360,210+i*34,k);line(c,-a,-310+i*35,-a+220, -120+i*35,'#905c26',3);
    line(c,a,310-i*35,a-220,120-i*35,'#905c26',3);c.restore()}
  const reveal=smooth((t-.45)/.95),img=caches.get(g.logo);
  if(img){c.save();c.globalAlpha=reveal;c.shadowColor='#b3833f';c.shadowBlur=40*reveal;c.drawImage(img,-w*.235,-w*.235,w*.47,w*.47);c.restore()}
  c.restore();
  c.save();fade(c,(t-1.1)/.6);
  tracked(c,card.heading,cx,h*.67,w*.111,w*.010,color.bright,800,true);
  if(card.lines[0])tracked(c,card.lines[0].toUpperCase(),cx,h*.713,w*.024,w*.005,color.grey,500,true);
  c.restore();
  const p=smooth((t-.7)/.72);c.save();c.globalAlpha=.55*p;const span=w*.30*p;
  line(c,cx-span,h*.75,cx+span,h*.75,color.gold,1.6);c.restore()
}
function receipt(c,card,w,h,t){
  const a=smooth(t/.44),slide=(1-a)*100,margin=w*.09;
  c.save();c.globalAlpha=a;c.translate(0,slide);
  tracked(c,card.heading.toUpperCase(),margin,h*.15,w*.034,w*.004,color.gold,700);
  const x=margin,y=h*.24,rw=w-2*margin,rh=h*.51;
  c.save();c.translate(x+rw/2,y+rh/2);c.rotate(-.025*(1-smooth(t/2)));
  c.shadowColor='#000b';c.shadowBlur=50;c.shadowOffsetY=25;c.fillStyle=color.paper;c.fillRect(-rw/2,-rh/2,rw,rh);c.shadowBlur=0;c.shadowColor='transparent';c.shadowOffsetX=0;c.shadowOffsetY=0;
  const left=-rw/2+rw*.08,right=rw/2-rw*.08;
  tracked(c,'EARNINGS STATEMENT',left,-rh*.36,w*.033,w*.002,'#312d29',800);
  line(c,left,-rh*.275,right,-rh*.275,'#766e60',2);
  card.lines.forEach((row,i)=>{
    const [label,...rest]=row.split('|');const val=rest.join('|');
    const v=smooth((t-(.35+i*.85))/.38);c.save();c.globalAlpha=v;
    const yy=-rh*.15+i*rh*.208;
    const ink=i===2?'#8d2d20':'#242122';
    tracked(c,label.toUpperCase(),left,yy,w*.027,w*.0014,ink,700);
    text(c,val,right,yy+w*.085,w*(i===2?.128:.081),ink,800,'right');
    if(i<2)line(c,left,yy+w*.117,right,yy+w*.117,'#b9af9c',1.2);
    c.restore();
  });
  c.restore();c.restore();
  c.save();fade(c,(t-2.0)/.5);tracked(c,'THE BALANCE IS NOT A MISTAKE.',margin,h*.84,w*.030,w*.0015,color.gold,700);c.restore();
}
function statement(c,card,w,h,t){
  const margin=w*.09,p=smooth(t/.45);
  // Long contract lines, depth and a moving redaction window.
  c.save();c.globalAlpha=.38;const base=h*.23;
  for(let j=0;j<3;j++){const z=j*30+(1-p)*180;const xx=margin+35+j*25,yy=base-24*j+z;
    c.fillStyle=j===2?'#32302a':'#252428';c.fillRect(xx,yy,w*.74,h*.45);
    c.strokeStyle='#665a47';c.lineWidth=1;c.strokeRect(xx,yy,w*.74,h*.45);
    for(let i=0;i<11;i++)line(c,xx+45,yy+70+i*43,xx+w*.57-seed(i+j)*140,yy+70+i*43,'#777064',3)}
  c.restore();
  c.fillStyle='#08090ce8';c.fillRect(0,h*.34,w,h*.40);
  c.save();fade(c,t/.38);tracked(c,card.heading.toUpperCase(),margin,h*.40,w*.032,w*.002,color.gold,700);
  let y=h*.49;for(let i=0;i<card.lines.length;i++){c.save();fade(c,(t-.18-i*.58)/.45);y=wrapped(c,card.lines[i],margin,y,w*.82,w*(i===0?.079:.061),w*.092,i===0?color.paper:color.gold,800);c.restore();y+=w*.045;}c.restore();
}
function choice(c,card,w,h,t){
  const margin=w*.09;tracked(c,card.heading.toUpperCase(),margin,h*.155,w*.033,w*.004,color.gold,700);
  // One continuing horizontal claim line, then a junction into two choices.
  const x=w*.14,y=h*.27,xx=w*.86;
  const draw=smooth(t/.72);line(c,x,y,x+(xx-x)*draw,y,color.gold,4);
  c.fillStyle=color.gold;c.beginPath();c.arc(x,y,10,0,Math.PI*2);c.fill();
  c.save();fade(c,(t-.3)/.45);
  let yy=wrapped(c,card.lines[0],margin,h*.42,w*.82,w*.076,w*.089,color.paper,800);
  c.restore();line(c,margin,h*.61,w-margin,h*.61,'#725f43',2);
  c.save();fade(c,(t-1.4)/.48);wrapped(c,card.lines[1],margin,h*.70,w*.82,w*.093,w*.107,color.red,800);c.restore();
}
function titleCard(c,card,w,h,t){
  c.save();fade(c,t/.38);
  const m=w*.09;
  tracked(c,card.heading,w/2,h*.40,w*.145,w*.004,color.bright,900,true);
  line(c,m,h*.455,w-m,h*.455,color.gold,2);
  const words=card.lines[0].toUpperCase().split(' ');let a='',b=[];
  c.font='800 '+w*.067+'px Arial';for(const word of words){const q=a?a+' '+word:word;if(c.measureText(q).width>w*.82&&a){b.push(a);a=word}else a=q}if(a)b.push(a);
  b.forEach((v,i)=>text(c,v,w/2,h*.548+i*w*.083,w*.067,color.paper,800,'center'));
  if(card.lines[1]){c.save();fade(c,(t-1.05)/.5);tracked(c,card.lines[1].toUpperCase(),w/2,h*.80,w*.034,w*.002,color.gold,700,true);c.restore()}
  if(card.lines[2])tracked(c,card.lines[2].toUpperCase(),w/2,h*.91,w*.022,w*.003,color.grey,500,true);
  c.restore();
}
export function paintMotionGraphics(canvas,project,time){
  const g=project.motionGraphics,c=canvas.getContext('2d');
  c.save();c.setTransform(1,0,0,1,0,0);c.fillStyle='#040508';c.fillRect(0,0,canvas.width,canvas.height);
  const w=1080,h=g.aspect==='9:16'?1920:608,scale=Math.min(canvas.width/w,canvas.height/h);
  c.translate((canvas.width-w*scale)/2,(canvas.height-h*scale)/2);c.scale(scale,scale);
  c.beginPath();c.rect(0,0,w,h);c.clip();
  const t=Math.max(0,Math.min(time,g.cards.reduce((sum,next)=>sum+next.seconds,0)-1e-6));
  let at=0,card=g.cards[g.cards.length-1];
  for(const next of g.cards){if(t<at+next.seconds){card=next;break}at+=next.seconds}
  const local=Math.max(0,Math.min(card.seconds,t-at));background(c,w,h,time,card.kind);
  if(card.kind==='guardian')paintGuardian(c,card,w,h,local);
  else if(card.kind==='cinema')paintCinematicPlate(c,card,w,h,local,caches);
  else if(card.kind==='brand')brand(c,g,card,w,h,local);
  else if(card.kind==='receipt')receipt(c,card,w,h,local);
  else if(card.kind==='statement')statement(c,card,w,h,local);
  else if(card.kind==='choice')choice(c,card,w,h,local);
  else titleCard(c,card,w,h,local);
  c.restore();
}
// Native procedural sonic mark in the shared sound mix path. No samples or
// external inference. Three struck resonators with low-frequency impact.
export function mixMotionSignature(output,graphic,rate){
  for(const cue of graphic?.signature??[]){
    const start=Math.round(cue.at*rate),freq=440*2**((cue.midi-69)/12),count=Math.min(output.length-start,Math.round(rate*(cue.duration??1.8)));
    let seed=(start+17)|0,lo=0,mid=0,slow=0,top=0,phase=0;
    for(let i=0;i<count;i++){
      if(cue.kind==='cinema-surge'||cue.kind==='cinema-strike'||cue.kind==='cinema-air'){
        // Non-resonant cinematic Foley synthesis: shaped broadband movement,
        // a short descending kick transient, and a dry granular afterwash.
        // No struck resonator, bell harmonics, or sustained melodic pitch.
        seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
        const noise=(seed>>>0)/2147483648-1,t=i/rate,p=i/Math.max(1,count-1);
        const coeff=hz=>1-Math.exp(-2*Math.PI*hz/rate);
        slow+=(noise-slow)*coeff(48);lo+=(noise-lo)*coeff(190);
        mid+=(noise-mid)*coeff(1350);top+=(noise-top)*coeff(7200);
        const airy=top-mid,grit=mid-lo,body=lo-slow;
        const inout=Math.min(1,t/.018,(count-i)/(rate*.045));
        let sample=0;
        if(cue.kind==='cinema-surge'){
          const swell=Math.sin(Math.PI*Math.min(.999,p))**1.13;
          const chop=.66+.34*Math.sin(2*Math.PI*(3.5*t+2.2*t*t))**2;
          const bass=Math.tanh((slow+.45*body)*14);
          sample=swell*chop*(.32*bass+.48*body+.34*grit+.24*airy*(.2+.8*p));
        }else if(cue.kind==='cinema-strike'){
          phase+=2*Math.PI*(36+105*Math.exp(-t*38))/rate;
          const kick=Math.sin(phase)*Math.exp(-t*16)*.63;
          const click=(.52*grit+.30*airy)*Math.exp(-t*26);
          const crunch=(.68*body+.38*grit+.24*slow)*Math.exp(-t*8);
          sample=Math.tanh((kick+click+crunch)*1.16);
        }else{
          const env=(1-p)**1.65*Math.min(1,t/.085);
          const wash=(.30*body+.22*grit+.18*airy)*(.6+.4*Math.sin(17*t)**2);
          sample=env*wash;
        }
        output[start+i]+=sample*inout*cue.strength;continue;
      }
      if(cue.kind==='riser'||cue.kind==='impact'){
        seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;const noise=(seed>>>0)/2147483648-1;
        lo+=(noise-lo)*.013;mid+=(noise-mid)*.12;const t=i/rate,tail=Math.min(1,(count-i)/(rate*.15));
        let wave;
        if(cue.kind==='impact'){const env=Math.min(1,t/.005)*Math.exp(-t*4);
          wave=env*(.56*Math.sin(2*Math.PI*(42*t+2.2*(1-Math.exp(-10*t))))+.16*lo+.10*mid+.13*(noise-mid)*Math.exp(-t*26)+.10*Math.sin(2*Math.PI*freq*3.17*t)*Math.exp(-t*6));
        }else{const rise=Math.min(1,t/(count/rate*.84))**2;wave=rise*(.18*lo+.22*mid+.14*Math.sin(2*Math.PI*(29*t+7*t*t))+.04*(noise-mid));}
        output[start+i]+=wave*tail*cue.strength;continue;
      }
      const t=i/rate,attack=Math.min(1,t/.012),tail=Math.min(1,(count-i)/(rate*.16));
      const base=(Math.sin(2*Math.PI*freq*t)*.24+Math.sin(2*Math.PI*freq*2*t)*.055+Math.sin(2*Math.PI*freq*3.009*t)*.026)*Math.exp(-t*3.6);
      const strike=(Math.sin(2*Math.PI*(46*t+1.8*(1-Math.exp(-t*33))))*.26*Math.exp(-t*12));
      output[start+i]+=(base+strike)*attack*tail*cue.strength;
    }
  }
}

// Portable effects recipes use the exact same cards, image layers and cues as rendering.
export function effectFile(graphics,duration){
 validateMotionGraphics(graphics,duration);return {format:'lightek.effects',version:1,duration,graphics:JSON.parse(JSON.stringify(graphics))};
}
export function readEffectFile(doc){
 if(doc?.format!=='lightek.effects'||doc.version!==1||!finite(doc.duration,.5,60))throw Error('Invalid effects recipe.');
 return validateMotionGraphics(doc.graphics,doc.duration);
}
