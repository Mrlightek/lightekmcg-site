// Editable 2.5D compositing shots on the existing graphics timeline.
// Coordinates are normalized to the output frame. Depth controls camera parallax.
const number=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const validImage=v=>typeof v==='string'&&/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v)&&v.length<=4e6;
const validKeys=(keys,duration,fields)=>Array.isArray(keys)&&keys.length>=1&&keys.length<=48&&keys[0].at===0&&keys.every((k,i)=>k&&number(k.at,0,duration)&&(!i||k.at>keys[i-1].at)&&fields.every(([f,a,b])=>number(k[f],a,b)));
export function validateCinematicPlate(card){
  if(!Array.isArray(card.planes)||!card.planes.length||card.planes.length>12)throw Error('Cinema shot requires image planes.');
  const ids=new Set();
  for(const p of card.planes){
    if(!p||typeof p.id!=='string'||!p.id||ids.has(p.id)||!validImage(p.image)||!number(p.x,-1,2)||!number(p.y,-1,2)||!number(p.width,.01,4)||!number(p.height,.01,4)||!number(p.depth,0,2)||(p.shadow!==undefined&&typeof p.shadow!=='boolean')||!validKeys(p.performance,card.seconds,[['opacity',0,1],['scale',.1,4],['offsetY',-2,2]]))throw Error('Invalid cinema plane.');
    ids.add(p.id);
  }
  if(!validKeys(card.camera,card.seconds,[['x',-1,2],['y',-1,2],['zoom',.5,5]]))throw Error('Invalid cinema camera.');
  if(card.weather!==undefined&&(!card.weather||!number(card.weather.haze,0,1)||!number(card.weather.embers,0,1)))throw Error('Invalid cinema atmosphere.');
  if(card.flashes!==undefined&&(!Array.isArray(card.flashes)||card.flashes.length>12||card.flashes.some(f=>!f||!number(f.at,0,card.seconds)||!number(f.strength,0,1)||!number(f.x,0,1)||!number(f.y,0,1))))throw Error('Invalid cinema light cue.');
}
export async function loadCinematicPlates(card,cache){
  for(const p of card.planes){if(cache.has(p.image))continue;const image=new Image();image.src=p.image;await image.decode();cache.set(p.image,image)}
}
const clamp=v=>Math.min(1,Math.max(0,v));
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
function at(keys,time,f){
  const next=keys.findIndex(k=>k.at>time);if(next===0)return keys[0][f];if(next<0)return keys[keys.length-1][f];
  const a=keys[next-1],b=keys[next],s=smooth((time-a.at)/(b.at-a.at));return mix(a[f],b[f],s);
}
const rand=i=>{const n=Math.sin(i*93.149+12.7)*43758.5453;return n-Math.floor(n)};
export function paintCinematicPlate(c,card,w,h,t,cache){
  c.fillStyle='#010306';c.fillRect(0,0,w,h);
  const cx=at(card.camera,t,'x'),cy=at(card.camera,t,'y'),zoom=at(card.camera,t,'zoom');
  // A brief physical flash influences the entire lens exposure; deterministic, no rapid strobing.
  let flash=0;for(const light of card.flashes??[]){if(t>=light.at)flash+=light.strength*Math.exp(-(t-light.at)*13)}
  for(const p of card.planes){
    const image=cache.get(p.image);if(!image)continue;
    const z=1+(zoom-1)*p.depth,x=(.5+(p.x-cx)*z)*w,y=(.5+(p.y-cy)*z+at(p.performance,t,'offsetY'))*h;
    const scale=at(p.performance,t,'scale'),pw=p.width*w*z*scale,ph=p.height*h*z*scale;
    c.save();c.globalAlpha=at(p.performance,t,'opacity');if(p.shadow){c.shadowColor='#000b';c.shadowBlur=30;c.shadowOffsetY=20}
    c.drawImage(image,x-pw/2,y-ph/2,pw,ph);c.restore();
  }
  const haze=card.weather?.haze??0,embers=card.weather?.embers??0;
  // Layered anamorphic mist and moving near-field dust. Drift is independent of camera.
  for(let i=0;i<5;i++){
    const y=h*(.67+i*.069),x=w*(.49+Math.sin(t*.55+i*2.1)*.3);
    c.save();c.translate(x,y);c.scale(1,.16);
    const g=c.createRadialGradient(0,0,0,0,0,w*(.8+rand(i)*.4));g.addColorStop(0,'rgba(125,172,237,'+(haze*(.07+rand(i+9)*.08))+')');g.addColorStop(1,'rgba(70,110,201,0)');
    c.fillStyle=g;c.fillRect(-w*1.3,-w*1.3,w*2.6,w*2.6);c.restore();
  }
  if(embers>0)for(let i=0;i<90;i++){
    const z=rand(i*5),x=((rand(i*5+1)*1.26+t*(.022+z*.032)+1)%1.26-.13)*w,y=((rand(i*5+2)+1-t*(.025+z*.05))%1)*h;
    c.globalAlpha=embers*(.06+z*.32);c.fillStyle=i%5?'#99c3f2':'#ffc28e';c.beginPath();c.ellipse(x,y,.7+z*2.5,.6+z*1.2,-.35,0,Math.PI*2);c.fill();
  }
  c.globalAlpha=1;
  for(const light of card.flashes??[]){const age=t-light.at;if(age<0||age>.32)continue;const a=light.strength*Math.exp(-age*17);
    const z=zoom,xx=(.5+(light.x-cx)*z)*w,yy=(.5+(light.y-cy)*z)*h;
    const glow=c.createRadialGradient(xx,yy,0,xx,yy,w*.45);glow.addColorStop(0,'rgba(201,231,255,'+(a*.7)+')');glow.addColorStop(.3,'rgba(58,107,255,'+(a*.3)+')');glow.addColorStop(1,'rgba(58,107,255,0)');c.fillStyle=glow;c.fillRect(0,0,w,h);
    c.save();c.globalAlpha=a*.8;c.strokeStyle='#d8eeff';c.lineWidth=2.8;c.beginPath();c.moveTo(xx,yy);
    for(let i=1;i<=10;i++)c.lineTo(xx+(i*.043+Math.sin(i*4.37+light.at)*.027)*w,yy-i*.023*h+(rand(i+3)*.028-.014)*h);c.stroke();c.restore()
  }
  if(flash>0){c.fillStyle='rgba(157,195,255,'+Math.min(.11,flash*.11)+')';c.fillRect(0,0,w,h)}
  // Optical falloff, black before initial exposure, and final held frame.
  const v=c.createRadialGradient(w*.5,h*.43,h*.18,w*.5,h*.5,h*.65);v.addColorStop(0,'#0000');v.addColorStop(1,'#000c');c.fillStyle=v;c.fillRect(0,0,w,h);
  const start=1-smooth(t/.27);if(start>0){c.fillStyle='rgba(0,0,0,'+start+')';c.fillRect(0,0,w,h)}
}
