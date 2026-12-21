import {chibiMatrices,multiply,sampleTrack} from './chibi-rig.mjs';
import {bodyMotions} from './performance-library.mjs';
import {captureCutout} from './pose-capture.mjs';

const W=640,H=360,{min,max,floor,ceil,sin,cos,abs,PI}=Math;
const clamp=x=>max(0,min(1,x));
const smooth=x=>clamp(x)**2*(3-2*clamp(x));

// Antialiased scan conversion. Every sprite owns its pixels and is transformed as a rigid plane.
export function extract(part,source,occlusion){
  const xs=part.outline.map(p=>p[0]),ys=part.outline.map(p=>p[1]);
  const x=max(0,min(...xs)-2),y=max(0,min(...ys)-2),w=min(W,max(...xs)+3)-x,h=min(H,max(...ys)+3)-y;
  const data=new Uint8ClampedArray(w*h*4);
  for(let j=0;j<h;j++){
    for(let sub=0;sub<4;sub++){
      const v=y+j+(sub+.5)/4,edges=[];
      for(let a=0,b=xs.length-1;a<xs.length;b=a++){
        if((ys[a]>v)!==(ys[b]>v))edges.push(xs[a]+(v-ys[a])*(xs[b]-xs[a])/(ys[b]-ys[a])-x);
      }
      edges.sort((a,b)=>a-b);
      for(let n=0;n<edges.length;n+=2)for(let k=floor(edges[n]);k<edges[n+1];k++){
        data[4*(j*w+k)+3]+=64*(min(k+1,edges[n+1])-max(k,edges[n]));
      }
    }
    for(let k=0;k<w;k++){
      const i=(j*w+k)*4,p=(y+j)*W+x+k,a=data[i+3];
      if(a)occlusion[p]=1;
      for(let c=0;c<3;c++)data[i+c]=source[p*4+c]*a/255;
    }
  }
  return {...part,x,y,w,h,data};
}

// Solve hidden scenery once. Motion never reads back or stretches the previous frame.
function cleanPlate(source,holes){
  const canvas=new Uint8ClampedArray(source);
  const mask=holes.slice();
  for(let n=0;n<7;n++){
    const prev=mask.slice();
    for(let i=W;i<mask.length-W;i++)if(prev[i-1]||prev[i+1]||prev[i-W]||prev[i+W])mask[i]=1;
  }
  const region=mask.slice();
  const queue=[];
  for(let i=0;i<mask.length;i++)if(!mask[i])queue.push(i);
  for(let n=0;n<queue.length;n++){
    const i=queue[n];
    for(const j of [i-W,i+W,i-1,i+1])if(mask[j]){
      mask[j]=0;queue.push(j);
      for(let c=0;c<3;c++)canvas[j*4+c]=canvas[i*4+c];
    }
  }
  for(const step of [9,6,4,3,2,1,1]){
    const copy=canvas.slice();
    for(let i=0;i<holes.length;i++)if(region[i]){
      const k=i*4;
      for(let c=k;c<k+3;c++)canvas[c]=(copy[c+step*4]+copy[c-step*4]+(copy[c+step*4*W]??copy[c])+(copy[c-step*4*W]??copy[c]))*.25;
    }
  }
  // Feather the holdout only on the clean side of the matte.
  const distance=holes.slice();
  for(let edge=1;edge<=7;edge++){
    const prev=distance.slice();
    for(let i=W;i<distance.length-W;i++)if(!prev[i]&&(prev[i-1]||prev[i+1]||prev[i-W]||prev[i+W])){
      distance[i]=1;
      const mix=smooth((edge-3)/4);
      for(let k=i*4;k<i*4+3;k++)canvas[k]+=mix*(source[k]-canvas[k]);
    }
  }
  return {x:0,y:0,w:W,h:H,data:canvas};
}
export function buildStage(definitions,image){
  const mask=new Uint8Array(W*H);
  const cast=definitions.map(r=>({...r,parts:r.parts.map(p=>extract(p,image,mask))}));
  return {cast,plate:cleanPlate(image,mask)};
}

function layer(out,p,m){
  const [a,b,c,d,dx,dy]=m,det=a*d-b*c;
  const ox=a*p.x+c*p.y+dx,oy=b*p.x+d*p.y+dy;
  const w=p.w,h=p.h,src=p.data;
  const left=max(0,floor(ox+min(0,a*w)+min(0,c*h))),right=min(W,ceil(ox+max(0,a*w)+max(0,c*h)));
  const top=max(0,floor(oy+min(0,b*w)+min(0,d*h))),end=min(H,ceil(oy+max(0,b*w)+max(0,d*h)));
  for(let y=top;y<end;y++){
    let u=((left-ox)*d-(y-oy)*c)/det,v=((y-oy)*a-(left-ox)*b)/det;
    for(let x=left;x<right;x++,u+=d/det,v-=b/det){
      if(u<0||v<0||u>=w-1||v>=h-1)continue;
      const ix=u|0,iy=v|0,k=(iy*w+ix)*4,q=k+w*4,o=4*(y*W+x);
      const fx=u-ix,fy=v-iy;
      const l=(1-fx)*(1-fy),r=fx*(1-fy),j=fy*(1-fx),s=fy*fx;
      const alpha=src[k+3]*l+src[k+7]*r+src[q+3]*j+src[q+7]*s;
      if(!alpha)continue;
      const remain=1-alpha/255;
      for(let e=0;e<3;e++)out[o+e]=out[o+e]*remain+src[k+e]*l+src[k+e+4]*r+src[q+e]*j+src[q+e+4]*s;
    }
  }
}
function point(m,x,y){return [m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];}
function face(out,rig,world,jaw,blink){
  const [x,y,w,slope,open]=rig.lip;
  const [cx,cy]=point(world,x,y),scale=Math.hypot(world[0],world[1]),radius=w*scale;
  const angle=Math.atan2(world[1],world[0])+slope,ca=cos(angle),sa=sin(angle);
  const half=radius*(.68+.16*jaw),height=radius*(.016+.246*jaw);
  // Separate lip contact, enamel, cavity and lower lip. Do not move cheek pixels.
  for(let j=floor(cy-radius);j<cy+radius;j++)for(let i=floor(cx-radius);i<cx+radius;i++){
    const u=((i-cx)*ca+(j-cy)*sa)/half;
    if(abs(u)>=1)continue;
    const arc=1-u*u,v=-(i-cx)*sa+(j-cy)*ca+u*u*radius*.058;
    const high=-height*.33*arc,low=height*1.67*arc;
    const edge=clamp(min(v-high+.7,low-v+.8));
    const k=4*(j*W+i);
    const lip=clamp(1-abs(v-low-1.2)/(radius*.135))*arc;
    const tooth=clamp((high+.12*radius*jaw-v)*1.4),shine=clamp(1-abs(v-low-2))*arc;
    if(open&&v>low&&v<radius*.54*arc){
      const fill=clamp((.54*radius*arc-v)*1.5);
      for(let e=0;e<3;e++)out[k+e]=out[k+e]*(1-fill)+fill*[126,62,41][e];
    }
    for(let e=0;e<3;e++){
      const cavity=[39,11,13][e]+tooth*[126,112,87][e]+clamp(v/height)*[20,5,7][e];
      out[k+e]=(out[k+e]*(1-lip)+lip*([113,49,39][e]+shine*25))*(1-edge)+edge*cavity;
    }
  }
  if(blink>0)for(const [ex,ey,r] of rig.eyes){
    const [px,py]=point(world,ex,ey);
    for(let q=-r;q<=r;q++)for(let h=-5;h<4;h++){
      const line=(1-(q/r)**2)*blink*5-3;
      if(h>line)continue;
      const k=4*(Math.round(py+h)*W+Math.round(px+q));
      for(let e=0;e<3;e++)out[k+e]=h>line-1?[39,13,10][e]:[127,65,42][e];
    }
  }
}
export function captureConducting(landmarks){
  const frames=landmarks.map(([sx,sy,ex,ey,wx,wy],i)=>({time:i*.5,joints:{
    leftShoulder:[sx/W,sy/H,1],leftElbow:[ex/W,ey/H,1],leftWrist:[wx/W,wy/H,1]}}));
  return captureCutout({aspect:W/H,frames});
}
export function pose(rig,plan,s,t,beat,air,keys){
  const g=plan.gesture,dir=s.toward==='crown'||s.toward==='vault'?-1:1;
  const arc=smooth((t*24-s.start)/s.length);
  const tracks={},put=(bone,rotate,x=0,y=0)=>{tracks[bone]={rotate:[[0,rotate*g]],translate:[[0,x*g,y*g]]};};
  if(rig.name==='Lead'){
    const sway=sampleTrack(bodyMotions.dance.tracks.body.translate,(t*plan.bpm/150)%1.6,[0,0]);
    const accent=sampleTrack(bodyMotions.bow.tracks.head.rotate,(t*.8)%2.4,[0])[0];
    const amp=rig.lip[2]/19;
    put('body',.54*sin(beat*.25),sway[0]*.25*amp,(sway[1]*.17-3*air)*amp);
    put('torso',.7*sin(t*1.72),0,-1.25*air);
    put('head',dir*(arc-.5)*5+1.6*sin(t*2)+.32*accent,1.6*sin(t*1.75),amp*(dir*(arc-.5)*5+1.2*sin(beat)));
    put('arm_l',1.6*sin(t*2));put('arm_r',-2*sin(t*2.1));
    put('forearm_r',3.6*sin(beat*.5));put('hand_r',4*sin(t*3));
  }else if(rig.capture){
    const cycle=(1-cos(beat*.5))*.5;
    const sample=key=>sampleTrack(keys.bones[key].map(([u,p])=>[u,p[1][2]*180/PI]),cycle,[0])[0];
    put('body',1.7*sin(beat*.5),1.8*sin(t),-2*air);
    put('head',4*sin(beat-.55)+3*cos(t));
    put('arm_l',sample('upper_arm_R')-4.5+7*sin(beat-.4));
    put('forearm_l',sample('forearm_R')-8+14*sin(beat-1.02));
    put('hand_l',17*sin(beat-1.45));
  }
  // Blend phrase accents with the measured conducting cycle at the wrist.
  const ik=rig.capture&&!plan.keys?.some(k=>k.shot===s&&k.actor===rig.name&&/arm/.test(k.bone))?{hand_l:[[0,(244+11*sin(beat*.5))/W,
    (191+30*sin(beat-.65)-17*air)/H,.48*g,1]]}:undefined;
  for(const key of plan.keys??[]){
    if(key.shot!==s||key.actor!==rig.name)continue;
    const track=tracks[key.bone]??={};
    track.rotate=[[0,sampleTrack(track.rotate,0,[0])[0]+sampleTrack(key.values,t*24-s.start,[0])[0]]];
  }
  return chibiMatrices({...rig,manual:{...tracks,...rig.manual},ik},t);
}
export function renderStage(out,stage,plan,s,t,motion,keys){
  const [open,air,bass]=motion.map(x=>x/255),beat=(t-.15)*plan.bpm/60*PI*2;
  const u=(t*24-s.start)/s.length;
  const z=plan.camera*(s.push>0?s.push*smooth(u):-s.push*(1-smooth(u)));
  const camera=depth=>{
    const k=1.023+z*(.67+depth*.49);
    return [k,0,0,k,320*(1-k)+sin(t*.53)*plan.camera*(3-7*depth),172*(1-k)];
  };
  layer(out,stage.plate,camera(0));
  for(const rig of stage.cast){
    const matrices=pose(rig,plan,s,t,beat,air,keys);
    for(const p of rig.parts){
      const m=multiply(camera(p.depth),matrices.get(p.bone));
      layer(out,p,m);
      if(p.name==='head'&&rig.lip){
        const blink=smooth(1-abs((t%3.74)-.31)/.14)*plan.gesture;
        const jawKey=plan.keys?.find(k=>k.shot===s&&k.actor===rig.name&&k.bone==='mouth');
        const jaw=jawKey?sampleTrack(jawKey.values,t*24-s.start,[0])[0]/30:open*plan.articulation;
        face(out,rig,m,clamp(jaw),blink);
      }
    }
  }
  return bass;
}
