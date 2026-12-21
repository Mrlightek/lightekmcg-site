import {surface} from './human-cinematic-face.mjs';
import {portraitRelief} from './portrait-mesh.mjs';
import {validateChibiRig} from './chibi-rig.mjs';

// Use the same UV relief as the portrait editor. Lighting is an additive change
// to the captured illumination. A neutral adjustment never grades a source texel.
function relief(study,rest=false){
  const [w,h]=study.sourceSize,depth=new Float32Array(w*h);
  if(!study.trace)return depth;
  const [left,top,width,height]=study.face.box;
  const mesh=portraitRelief(study.trace);
  const pts=mesh.vertices.map(({uv:[u,v],position:[,,z]})=>[left+width*u,top+height*v,z*width]);
  for(const [a,b,c] of mesh.triangles){
    const [x,y,z]=pts[a],[u,v,k]=pts[b],[r,s,l]=pts[c];
    const d=(u-x)*(s-y)-(r-x)*(v-y);
    if(Math.abs(d)<1e-5)continue;
    for(let j=Math.max(0,Math.ceil(Math.min(y,v,s)));j<=Math.min(h-1,Math.max(y,v,s));j++)
      for(let i=Math.max(0,Math.ceil(Math.min(x,u,r)));i<=Math.min(w-1,Math.max(x,u,r));i++){
        const p=((i-x)*(s-y)-(j-y)*(r-x))/d,q=((j-y)*(u-x)-(i-x)*(v-y))/d;
        if(p>=0&&q>=0&&p+q<=1)depth[j*w+i]=z+(k-z)*p+(l-z)*q;
      }
  }
  const form=rest?{}:study.edits[study.face.group+'_face']??{};
  const nose=form.nose??1,cheek=form.cheek??1,brow=form.brow??1,jaw=form.jaw??1;
  const [nx,ny]=study.face.nose;
  const span=study.face.eyes[1][0]-study.face.eyes[0][0];
  const [mx,my]=study.face.mouth;
  const [leftEye,rightEye]=study.face.eyes;
  const eyeY=(leftEye[1]+rightEye[1])/2;
  const mid=(leftEye[0]+rightEye[0])/2;
  const sculpt=surface(study.anatomy??{age:32,cheeks:1,nose:1},0);
  const remap=(v,a,b)=>Math.max(0,Math.min(1,(v-a)/Math.max(.01,b-a)));
  const bumps=[[nx,ny,.15,.14,.155*nose],[nx,ny-.32*span,.11,.31,.11*nose],
    [mx,my+.34*span,.38,.19,.092*jaw],
    [nx-.14*span,ny,.08,.058,.051*nose],[nx+.14*span,ny,.08,.058,.051*nose],
    ...study.face.eyes.flatMap(([x,y])=>[[x,y,.26,.14,-.05],[x,y+.38*span,.32,.2,.073*cheek],[x,y-.22*span,.3,.13,.055*brow]])];
  for(let j=Math.max(0,Math.floor(top));j<Math.min(h,top+height);j++)for(let i=Math.max(0,Math.floor(left));i<Math.min(w,left+width);i++){
    if(!depth[j*w+i])continue;
    // Register the existing cinematic head model to the still's eye line,
    // subnasale and mouth. Keep the traced mesh for the silhouette.
    const y=j-(i-mid)*(rightEye[1]-leftEye[1])/span;
    const v=y<eyeY?60+97*remap(y,top,eyeY):y<ny?157+25*remap(y,eyeY,ny):
      y<my?182+25*remap(y,ny,my):207+46*remap(y,my,top+height);
    const center=mid+(nx-mid)*remap(y,eyeY,ny)+(mx-nx)*remap(y,ny,my);
    const u=364+(i-center)*72/span+7*remap(y,eyeY,ny);
    const k=j*w+i;
    const weight=Math.min(1,depth[k]/(width*.045));
    depth[k]=depth[k]*.54+sculpt(u,v)*span/72*.51*weight;
    // Curved lid rims and lip contact in eye-line coordinates.
    const bell=t=>Math.exp(-.5*t*t);
    for(const [ex] of study.face.eyes){
      const t=(i-ex)/(.28*span),v=(y-eyeY)/span;
      if(Math.abs(t)>1.2)continue;
      const arc=1-t*t;
      depth[k]+=span*Math.max(0,arc)*(.078*bell(v/.13)+.024*bell((v+.054*arc)/.043)
        -.014*bell((v+.14*arc)/.034)+.017*bell((v-.09*arc)/.042));
    }
    const t=(i-mx)/Math.max(1,study.face.mouth[2]),arc=1-t*t;
    if(arc>0){
      const v=(y-my)/span+.06*t*t;
      depth[k]+=span*arc*(.064*bell((v+.06+.03*bell((Math.abs(t)-.3)/.17))/.053)
        +.08*bell((v-.09)/.057)-.027*bell(v/.03));
    }
    for(const [x,y,a,b,scale] of bumps)depth[j*w+i]+=span*scale*Math.exp(-.5*(((i-x)/(a*span))**2+((j-y)/(b*span))**2));
  }
  return depth;
}
const finish={gold:[.82,12],metal:[.74,16],hair:[.33,8],eye:[.69,26],lip:[.4,12],skin:[.17,6],cloth:[.09,4],stone:[.06,3],emission:[1,1],sky:[.03,1]};
export function prepareLook(study,shelf=[]){
  const maps=new WeakMap();
  validateChibiRig(study.chibiRig);
  let z,base,signature;
  const [W]=study.sourceSize;
  return (part,rgba,clay=false)=>{
    const form=study.face?study.edits[study.face.group+'_face']??{}:{};
    const next=JSON.stringify([form.nose,form.cheek,form.brow,form.jaw]);
    if(next!==signature){signature=next;z=relief(study);}
    const e=study.edits[part.name]??{};
    const onFace=study.face&&study.face.group===part.group&&/_(face|brow_[01]|eye_[01]|nose|lips)$/.test(part.name);
    const key=e.light??(onFace?form.light:0)??0;
    const shaped=onFace&&[form.nose,form.cheek,form.brow,form.jaw].some(v=>v!=null&&v!==1);
    if(shaped&&!clay)base??=relief(study,true);
    // Skin islands share one face-space material unless separately assigned.
    const skin=onFace&&part.material==='skin';
    const binding=skin&&e.texture==null?form:e;
    const tile=clay?null:shelf[binding.texture];
    if(tile&&tile.material!==part.material)throw Error('Incompatible material map');
    if(tile&&!maps.has(tile)){
      const bytes=Uint8Array.from(atob(tile.detail),s=>s.charCodeAt(0));
      if(bytes.length!==tile.size*tile.size*3)throw Error('Invalid texture map');
      maps.set(tile,bytes);
    }
    const pixels=tile&&maps.get(tile);
    if(!clay&&!tile&&!shaped&&!e.exposure&&!e.warmth&&!key&&!e.sheen)return rgba;
    const out=new Uint8ClampedArray(rgba),[spec,power]=finish[part.material];
    const lum=k=>(rgba[k]*.2126+rgba[k+1]*.7152+rgba[k+2]*.0722)/255;

    for(let i=0;i<rgba.length;i+=4){
      if(!rgba[i+3])continue;
      const x=i/4%part.w,y=Math.floor(i/4/part.w),n=(part.y+y)*W+x+part.x;
      const L=lum(i),micro=x&&x<part.w-1&&rgba[i-1]&&rgba[i+7]?lum(i+4)-lum(i-4):0;
      let dx=onFace?((z[n+1]??0)-(z[n-1]??0))*.5+(clay?0:micro*.35):micro*.65;
      let dy=onFace?((z[n+W]??0)-(z[n-W]??0))*.5:0;
      if(clay){
        const deep=onFace&&z[n]>0;
        const lum=deep?Math.min(255,42+212*Math.max(0,(.65+.62*dx+.44*dy)/Math.hypot(1,dx,dy))):24;
        out[i]=out[i+1]=out[i+2]=lum;continue;
      }
      let detail=0,mask=1;
      if(tile){
        // Rest coordinates stay fixed to the part when it moves with its bone.
        const [ox,oy,width,height]=skin?study.face.box:[part.x,part.y,part.w,part.h];
        const px=x+part.x-ox,py=y+part.y-oy;
        if(skin){
          const r=Math.hypot((px/width-.5)*2,(py/height-.5)*2);
          mask=Math.min(1,Math.max(0,(1-r)*5));
        }
        const scale=tile.size*(binding.repeat??2)/Math.max(width,height);
        const u=((px*scale)%tile.size+tile.size)%tile.size,v=((py*scale)%tile.size+tile.size)%tile.size,a=Math.floor(u),b=Math.floor(v);
        for(let j=0;j<2;j++)for(let k=0;k<2;k++){
          const pos=3*(((b+j)%tile.size)*tile.size+(a+k)%tile.size);
          const weight=mask*(skin ? .48 : 1)*(binding.detail??1)*(1-Math.abs(u-a-k))*(1-Math.abs(v-b-j))/320;
          detail+=weight*(pixels[pos]-128);
          dx+=weight*(pixels[pos+1]-128);dy+=weight*(pixels[pos+2]-128);
        }
      }
      const len=Math.hypot(1,dx,dy),d=(.8+key*dx+.32*Math.abs(key)*dy)/len;
      const add=spec*(e.sheen??0)*Math.pow(Math.max(0,Math.min(1,d+.2)),power)*Math.sqrt(L);
      let delta=0;
      if(shaped){
        const bx=((base[n+1]??0)-(base[n-1]??0))*.5+micro*.35;
        const by=((base[n+W]??0)-(base[n-W]??0))*.5;
        const keyLight=(u,v)=>(.8+.47*u+.31*v)/Math.hypot(1,u,v);
        delta=keyLight(dx,dy)-keyLight(bx,by);
      }
      const gain=2**(2*detail+(e.exposure??0)+1.5*(d-.8/len+delta));
      for(let c=0;c<3;c++){
        const tint=2**((e.warmth??0)*[.55,.03,-.62][c]);
        const pigment=tile?2**(mask*(binding.pigment??0)*Math.log2((tile.pigment[c]+1)/(skin?tile.pigment[1]+1:128))):1;
        out[i+c]=255*Math.sqrt(Math.max(0,(rgba[i+c]/255)**2*gain*tint*pigment**2+add*.4));
      }
    }
    return out;
  };
}
