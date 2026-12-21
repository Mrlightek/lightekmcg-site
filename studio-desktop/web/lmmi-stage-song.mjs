// Local Kaiso performance block. A frame can be evaluated independently during scrubbing.
const rigs={
  crown:[320,121,74,300,154,19,-.08],prayer:[320,141,67,303,170,16,-.08],
  solo:[445,107,52,425,135,11,-.26,1],vault:[320,117,80,319,167,24,0],
  chorus:[454,103,54,438,131,11,-.31,1],roof:[481,83,38,462,97,9,-.17],
  listen:[320,137,82,319,191,25,0],resolve:[320,135,82,319,190,25,0],
  gate:[318,136,43,318,171,12,0],sky:null,turn:[315,115,45,340,151,11,.1],garden:null,downbeat:[446,104,52,426,131,11,-.26,1]
};
// Matched image landmarks in the common 640 x 360 gate. Values are measured
// pose keys, independent of the timing curve and any camera movement.
const conductorKeys={solo:[131,137,211,224,281,192],downbeat:[127,135,204,228,283,194],chorus:[125,133,198,231,280,203]};
const transitions={crown:'prayer',prayer:'crown',listen:'vault',resolve:'vault',vault:'resolve',
  solo:'chorus',downbeat:'solo',chorus:'downbeat'};
export function compileSong(source,frames){
  const lines=source.trim().split('\n').map(x=>x.trim()).filter(Boolean);
  const match=lines[1]?.match(/^let film = LMMI\.performance\(bpm: ([\d.]+), gesture: ([\d.]+), articulation: ([\d.]+), camera: ([\d.]+), light: ([\d.]+)\)$/);
  if(lines[0]!=='func EmpireOfGrace() {'||!match||lines.at(-2)!=='return film'||lines.at(-1)!=='}')throw Error('Expected an EmpireOfGrace performance block');
  const [bpm,gesture,articulation,camera,light]=match.slice(1).map(Number);
  if(!(bpm>=35&&bpm<=210)||![gesture,articulation,camera,light].every(x=>x>=0&&x<=1.3))throw Error('Use 35–210 BPM and controls from 0 to 1.3');
  let at=0;
  const shots=lines.slice(2,-2).map((line,i)=>{
    const m=line.match(/^film\.shot\(rig: \.(\w+), frames: (\d+), push: (-?[\d.]+)(?:, toward: \.(\w+))?\)$/);
    if(!m||!Object.prototype.hasOwnProperty.call(rigs,m[1])||!(+m[2]>0)||!(Math.abs(+m[3])<=.25))throw Error('Check shot '+(i+1));
    if(m[4]&&m[4]!==transitions[m[1]])throw Error('Incompatible pose on shot '+(i+1));
    const s={name:m[1],toward:m[4],index:Object.keys(rigs).indexOf(m[1]),rig:rigs[m[1]],start:at,length:+m[2],push:+m[3]};
    at+=s.length;return s;
  });
  if(at!==frames)throw Error('Shot durations must total '+frames+' frames');
  return {shots,bpm,gesture,articulation,camera,light,frames};
}
const {sin,cos,abs,sqrt,min,max,floor}=Math;
const sat=x=>max(0,min(1,x));
function ease(x){x=sat(x);return x*x*(3-2*x);}
function oval(x,y,w,h){return ease((1-x*x/(w*w)-y*y/(h*h))*1.9);}
const W=640,H=360;
export function player(plan,images,motion){
  const pixels=new Uint8ClampedArray(W*H*4).fill(255);
  // Project a skinned relief. Sample a dense inverse map for the face, shoulders and wrist.
  const rows=[new Float32Array(322),new Float32Array(322)];
  return frame=>{
    const s=plan.shots.find(a=>frame>=a.start&&frame<a.start+a.length);
    if(!s)throw Error('Outside film');
    const src=images[s.index],t=frame/24,u=(frame-s.start)/s.length;
    const beat=(t-.15)*plan.bpm/60*Math.PI*2;
    const [open,air,bass]=motion[frame].map(x=>x/255);
    const g=plan.gesture,b=sin(beat*.25+.4),sway=(.65*b+.35*sin(t*1.45))*g;
    const nod=(.64*sin(beat+.4)+.36*sin(beat*.5))*g;
    const scale=1.01+plan.camera*(s.push>0?s.push*ease(u):-s.push*(1-ease(u)));
    const rig=s.rig,[cx,cy,r,mx,my,mw,slant,chorus]=rig||[320,170,1,0,0,1,0,0];
    const target=rigs[s.toward];
    const progress=g*ease((u-.1)/.77);
    const headRise=target?(target[4]-my)*progress:0;
    const headTurn=target?(target[3]-mx)*progress:0;
    const arm=conductorKeys[s.name],goal=conductorKeys[s.toward];
    const angle=g*(.074*sin(t*1.72)+.042*sin(beat*.5)),ca=cos(angle),sa=sin(angle);
    const yaw=.24*sway,cr=cos(yaw),sr=sin(yaw),lift=(.5-air)*.16*r*g;
    const pan=plan.camera*10*sin(t*.62),xAnchor=320+(cx-320)*.55;
    const sweep=g*(.215*sin(beat-.6)+.085*sin(beat*.5));
    const armCos=cos(sweep),armSin=sin(sweep);
    const jaw=plan.articulation*open,blink=ease(1-abs(((t+.7)%3.64)-.19)/.16)*g;
    function row(y,map){
      for(let i=0;i<=160;i++){
        let x=(i*4-xAnchor)/scale+xAnchor+pan,Y=(y-170)/scale+170;
        if(rig){
          const dx=x-cx,dy=Y-cy;
          const skull=oval(dx,dy,2.06*r,2.13*r);
          // Pitch around the neck pivot. The protruding mouth traces a longer arc than the crown.
          Y-=skull*headRise*(.76+.24*sat((dy+r)/r));
          x-=skull*headTurn;
          const head=oval(dx,dy,1.98*r,2.0*r);
          const torso=oval(dx,dy-2.45*r,2.76*r,3.85*r);
          const depth=oval(dx,dy,1.31*r,1.48*r)*r;
          const side=dx*ca+dy*sa;
          x+=head*(side*cr-dx-depth*sr-.098*r*sway)-torso*.073*r*sway;
          Y+=head*(dy*(ca-1)-dx*sa+r*(.088*nod+.044*b*g))+lift*torso;
          if(chorus){
            const elbow=arm[2];
            if(goal){
              const wrist=ease((x-elbow+5)/67);
              const influence=oval(x-222,Y-210,122,95)*ease((x-140)/50);
              x-=progress*influence*((1-wrist)*(goal[2]-arm[2])+wrist*(goal[4]-arm[4]));
              Y-=progress*influence*((1-wrist)*(goal[3]-arm[3])+wrist*(goal[5]-arm[5]));
              Y-=progress*oval(x-arm[0],Y-arm[1],64,74)*(goal[1]-arm[1]);
            }
            const w=oval(x-215,Y-212,114,82)*ease((x-146)/58);
            const a=x-elbow,h=Y-224;
            x+=w*(a*(armCos-1)+h*armSin);
            Y+=w*(h*(armCos-1)-a*armSin-9*nod);
            Y+=oval(x-126,Y-143,63,85)*7*nod;
            for(const ex of (s.index!==4?[413,442]:[422,454])){
              const ey=s.index!==4?101:97;
              Y+=oval(x-ex,Y-ey,14,14)*(Y-ey)*blink*1.7;
            }
          }
          if(s.index===5){
            const grip=oval(x-432,Y-146,30,76);
            x+=grip*4*sway;Y+=grip*5*nod;
          }
        }
        map[i*2]=x;map[i*2+1]=Y;
      }
    }
    row(0,rows[0]);
    const light=plan.light,glint=.96+light*(.07*bass+.03*sin(t*2)),fade=min(1,frame/17,(plan.frames-frame)/22);
    for(let y=0;y<H;y++){
      const a=rows[(y>>2)&1],d=rows[1-((y>>2)&1)];
      if(!(y%4))row(y+4,d);
      const h=(y%4)*.25;
      for(let k=0;k<320;k+=2){
        const X=a[k]+h*(d[k]-a[k]),Y=a[k+1]+h*(d[k+1]-a[k+1]);
        const sx=(a[k+2]+h*(d[k+2]-a[k+2])-X)*.25,sy=(a[k+3]+h*(d[k+3]-a[k+3])-Y)*.25;
        for(let j=0;j<4;j++){
          const x=k*2+j,tx=X+j*sx;
          let ty=Y+j*sy;
          let mouth=0,enamel=0,tongue=0;
          if(rig&&abs(tx-mx)<mw*2&&abs(ty-my)<mw*2){
            const v=(tx-mx)/mw,q=(ty-my)/mw-slant*v;
            const bell=oval(v,q,1.36,1.46);
            if(chorus){
              // Compress only the aperture, pinning the outside edge and chin.
              const gate=sat(1-abs(v)*.84);
              const shift=min(.46,abs(q)*2.1)*sat(1-abs(q)/1.53);
              ty+=mw*gate*shift*(q<0?-1:1)*(.94-1.22*jaw);
            }
            else{
              const slit=.014+.315*jaw;
              const norm=(q-.35*slit+.07*v*v)/slit;
              const inside=1-v*v*1.16-norm*norm;
              mouth=sat(inside*3.6)*sat(jaw*6);
              enamel=sat((-norm-.42)*5)*sat(jaw*3);
              tongue=sat((norm-.35)*2);
              ty-=mw*bell*jaw*(.37*ease((q+.19)/.42)-.08);
            }
          }
          const xx=max(0,min(638.99,tx)),yy=max(0,min(358.99,ty));
          const ix=xx|0,iy=yy|0,fx=xx-ix,fy=yy-iy;
          let p=4*(iy*W+ix),o=4*(y*W+x);
          const shade=fade*glint;
          for(let ch=0;ch<3;ch++,p++){
            const top=src[p]+fx*(src[p+4]-src[p]),bottom=src[p+2560]+fx*(src[p+2564]-src[p+2560]);
            const c=top+(bottom-top)*fy;
            pixels[o+ch]=shade*(mouth?c*(1-mouth)+mouth*((ch===0?40:11)+enamel*(ch===2?84:121)+tongue*(ch===0?83:25)):c);
          }
        }
      }
    }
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
    if(s.index===9||s.index===11||s.index===8){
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
