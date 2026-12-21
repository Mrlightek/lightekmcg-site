import {speechPose} from './mouth.mjs';

export function singerTrack(take){
  if(!take)return ()=>null;
  if(take.alignment!=='rhubarb'||!take.cues?.length||!take.cues.every((c,i)=>
    /^[A-HX]$/.test(c.value)&&c.start>=(take.cues[i-1]?.end??0)&&c.end>c.start&&c.end<=take.duration+.001))
    throw Error('Invalid singing cues');
  const actor={id:'Lead'};
  const project={lines:[{actor:actor.id,active:'song',start:0,takes:[{...take,id:'song'}]}]};
  return time=>speechPose(project,actor,time);
}

// Columns along the upper and lower inner lip edges in source pixels.
// Only the three singing portraits have a visible oral cavity.
const margins={
  2:[[-9,-2,-2],[-7,-4,2],[-5,-5,4],[0,-5,5],[5,-5,2],[10,-5,-1],[12,-4,-4]],
  4:[[-9,0,0],[-6,-3,4],[0,-5,5],[5,-6,3],[10,-6,0],[13,-5,-5]],
  12:[[-8,2,2],[-5,-1,6],[0,-2,7],[5,-3,5],[10,-4,2],[12,-3,-3]]
};
export function jawSampler(index,rig,shape,strength){
  const edges=margins[index];
  if(!edges||!shape||!strength)return null;
  const [cx,cy]=rig.lip;
  const [open,width,teeth,round,,,lift]=shape;
  const ratio=Math.min(1.12,Math.max(0,open*strength));
  // Project the jaw hinge onto the head plane. Keep the photographed lip,
  // enamel, chin and cavity textures attached to their respective surfaces.
  return (x,y,uv)=>{
    let u=x-cx,v=y-cy;
    if(u<-11||u>17||v<-10||v>18)return;
    const side=Math.min(1,Math.max(0,Math.min((u+11)/3,(17-u)/5)));
    const falloff=side*Math.min(1,(v+10)/5,(18-v)/10);
    const q=u+falloff*((u-2)*(1/width-1)*.56+round*.6);
    const j=edges.findIndex(p=>p[0]>=q);
    if(j<=0)return;
    const a=edges[j-1],b=edges[j],s=(q-a[0])/(b[0]-a[0]);
    const top=a[1]+s*(b[1]-a[1]),bottom=a[2]+s*(b[2]-a[2]);
    const gap=bottom-top,close=gap*(1-ratio);
    const upper=top+close*.28-lift*Math.abs(q-2)-teeth*.22;
    const lower=upper+gap*ratio;
    const d=v<=upper?top-upper:v>=lower?bottom-lower:
      top+(v-upper)/ratio-v;
    uv[0]+=q-u;
    uv[1]+=d*falloff;
  };
}
