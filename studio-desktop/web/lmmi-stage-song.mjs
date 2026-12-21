import {singerTrack} from './stage-singing.mjs';
import {buildStage,renderStage,captureConducting} from './rig-stage.mjs';
// Local Kaiso performance block. A frame can be evaluated independently during scrubbing.
const names=['crown','prayer','solo','vault','chorus','roof','listen','resolve','gate','sky','turn','garden','downbeat'];
const transitions={crown:'prayer',prayer:'crown',listen:'vault',resolve:'vault',vault:'resolve',
  solo:'chorus',downbeat:'solo',chorus:'downbeat'};
export function compileSong(source,frames){
  const lines=source.trim().split('\n').map(x=>x.trim()).filter(Boolean);
  const match=lines[1]?.match(/^let film = LMMI\.performance\(bpm: ([\d.]+), gesture: ([\d.]+), articulation: ([\d.]+), camera: ([\d.]+), light: ([\d.]+)\)$/);
  if(!/^func [A-Za-z_]\w*\(\) \{$/.test(lines[0]??'')||!match||lines.at(-2)!=='return film'||lines.at(-1)!=='}')throw Error('Expected an EmpireOfGrace performance block');
  const [bpm,gesture,articulation,camera,light]=match.slice(1).map(Number);
  if(!(bpm>=35&&bpm<=210)||![gesture,articulation,camera,light].every(x=>x>=0&&x<=1.3))throw Error('Use 35–210 BPM and controls from 0 to 1.3');
  let at=0;
  const commands=lines.slice(2,-2);
  const corrections=new Map();
  for(const line of commands.filter(x=>x.startsWith('film.viseme('))){
    const m=line.match(/^film\.viseme\(cue: (\d+), shape: \.([A-HX])\)$/);
    if(!m||+m[1]<1||corrections.has(+m[1]))throw Error('Use one shape per numbered singing cue');
    corrections.set(+m[1],m[2]);
  }
  const shots=commands.filter(line=>!line.startsWith('film.key(')&&!line.startsWith('film.viseme(')).map((line,i)=>{
    const m=line.match(/^film\.shot\(rig: \.(\w+), frames: (\d+), push: (-?[\d.]+)(?:, toward: \.(\w+))?\)$/);
    if(!m||!names.includes(m[1])||!(+m[2]>0)||!(Math.abs(+m[3])<=.25))throw Error('Check shot '+(i+1));
    if(m[4]&&m[4]!==transitions[m[1]])throw Error('Incompatible pose on shot '+(i+1));
    const s={name:m[1],toward:m[4],index:names.indexOf(m[1]),start:at,length:+m[2],push:+m[3]};
    at+=s.length;return s;
  });
  if(at!==frames)throw Error('Shot durations must total '+frames+' frames');
  const keys=[];
  for(const line of commands.filter(x=>x.startsWith('film.key('))){
    const k=line.match(/^film\.key\(shot: (\d+), actor: \.(\w+), joint: \.(\w+), frame: (\d+), degrees: (-?\d+(?:\.\d+)?)\)$/);
    const shot=k&&shots[+k[1]-1];
    if(!shot||+k[4]>=shot.length||Math.abs(+k[5])>90)throw Error('Check shot, joint frame and angle (±90°)');
    let track=keys.find(a=>a.shot===shot&&a.actor===k[2]&&a.bone===k[3]);
    if(!track){track={shot,actor:k[2],bone:k[3],values:[]};keys.push(track);}
    if(track.values.some(v=>v[0]===+k[4]))throw Error('Duplicate joint key');
    track.values.push([+k[4],+k[5]]);
    track.values.sort((a,b)=>a[0]-b[0]);
  }
  return {shots,bpm,gesture,articulation,camera,light,frames,keys,corrections};

}
const {sin,cos,abs,sqrt,min,max,floor}=Math;
const sat=x=>max(0,min(1,x));
function ease(x){x=sat(x);return x*x*(3-2*x);}
const W=640,H=360;
export function player(plan,images,motion,rigs,take){
  if(plan.corrections?.size){
    if(!take||[...plan.corrections.keys()].some(i=>i>take.cues.length))throw Error('Unknown singing cue');
    take={...take,cues:take.cues.map((c,i)=>({...c,value:plan.corrections.get(i+1)??c.value}))};
  }
  const sing=singerTrack(take);
  for(const key of plan.keys??[]){
    const actor=rigs[key.shot.index]?.find(a=>a.name===key.actor);
    if(!actor?.bones.some(b=>b.name===key.bone))throw Error('Unknown joint '+key.actor+'.'+key.bone);
  }
  const pixels=new Uint8ClampedArray(W*H*4).fill(255);
  const cache=new Map();
  const keys=captureConducting([[149,191,211,224,255,199],[149,191,204,228,255,206],[149,191,198,231,257,216]]);
  return frame=>{
    const s=plan.shots.find(a=>frame>=a.start&&frame<a.start+a.length);
    if(!s)throw Error('Outside film');
    const t=frame/24;
    if(!cache.has(s.index))cache.set(s.index,buildStage(rigs[s.index],images[s.index]));
    const bass=renderStage(pixels,cache.get(s.index),plan,s,t,motion[frame],keys,sing(t));
    const light=plan.light,fade=min(1,frame/17,(plan.frames-frame)/22);
    if(fade<1)for(let k=0;k<pixels.length;k+=4)for(let c=0;c<3;c++)pixels[k+c]*=fade;
    function glow(x,y,r,power){
      for(let v=max(0,floor(y-r));v<min(H,y+r);v++)for(let w=max(0,floor(x-r));w<min(W,x+r);w++){
        const m=max(0,1-((w-x)**2+(v-y)**2)/(r*r));
        const f=m*m*power*light*fade,o=(v*W+w)*4;
        pixels[o]+=f;pixels[o+1]+=f*.72;pixels[o+2]+=f*.31;
      }
    }
    for(let n=0;n<148;n++){
      const z=.25+((n*.618+t*.044)%1);
      const px=((n*87.35+sin(t*.65+n)*21)%790-395)/z+320;
      const py=180+(((n*47.86+12000-t*(8+n%14))%490)-245)/z;
      glow(px,py,1.8/z,(70+60*sin(n+2*t)+55*bass)*min(1,z));
    }
    if(s.index===9||s.index===11){
      for(let n=0;n<540;n++){
        const q=n*.028+t*.65,R=74+n*.13;
        const z=600+R*sin(q)*.72;
        glow(320+600*R*cos(q)/z,170+600*R*sin(q)*.68/z,2.4,45*(1+sin(q*4+t*3)));
      }
    }
    glow(260+180*sin(t*.54),56,115,17+26*bass);
    return pixels;
  };
}
