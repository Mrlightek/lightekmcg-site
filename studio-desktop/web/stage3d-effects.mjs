import {motionPosition} from './stage3d-motion.mjs';

export function stageSparks(stage,time,emit){
  for(const object of stage.objects){
    const [x,y,z]=motionPosition(stage,object,time);
    const effect=object.power, t=time-(effect?.start??0), power=effect?.kind!=='none'&&effect&&t>=0&&t<effect.duration;
    const spark={color:effect?.color??'#7ddcff',roughness:.4,metallic:0};
    if(power){
      const f=t/effect.duration, radius=effect.radius??1.5, center=[x,y+object.height*.55,z];
      const speed=effect.speed??3, progress=1-Math.pow(1-f,3);
      const bead=(point,size=.13,glow=1.7)=>emit(spark,point,[size,size,size],glow);
      if(effect.kind==='strength'){
        emit(spark,[x+object.width*.55,y+.42+radius*progress,z+.4],[.55,.35,.42],1.4);
      }else if(effect.kind==='shield'||effect.kind==='solar'){
        for(let i=0;i<36;i++){
          const angle=i*Math.PI/18, r=radius*progress;
          if(effect.kind==='shield'){
            const a=Math.cos(angle)*r,b=Math.sin(angle)*r;
            bead([center[0]+a,center[1]+b,z],.12);
            bead([center[0]+a,center[1],z+b],.12);
            bead([center[0],center[1]+a,z+b],.12);
          }else{
            const beam=Math.floor(i/3)*Math.PI/6, distance=r*(.43+(i%3)*.24);
            bead([x+Math.cos(beam)*distance,center[1]+distance*(.14+Math.sin(beam)*.25),z+Math.sin(beam)*distance],
              .12+(i%3)*.025,2.8);
          }
        }
      }else if(effect.kind==='speed'||effect.kind==='flight'){
        const angle=object.rotation*Math.PI/180, length=Math.min(24,speed*effect.duration);
        for(let i=0;i<18;i++){
          const u=Math.max(0,f-i*.024),distance=length*u;
          const height=effect.kind==='flight'?radius*Math.sin(Math.PI*u*.5):0;
          bead([center[0]+Math.sin(angle)*distance,center[1]+height,z+Math.cos(angle)*distance],
            .14*(1-i/24),2.2*(1-i/20));
        }
      }else{
        const ring=effect.kind==='impact', orbit=effect.kind==='orbit';
        for(let i=0;i<(ring?24:12);i++){
          const angle=i*Math.PI/(ring?12:6)+t*(orbit?4:1);
          const spread=ring?.3+f*radius*2:object.width*.6+.28;
          const size=(ring?.18:.14)*(1-f*.7);
          const height=ring?.12:object.height*(.48+Math.sin(angle*2+t)*.35);
          bead([x+Math.cos(angle)*spread,y+height,z+Math.sin(angle)*spread],size,1.5*(1-f));
        }
      }
    }
    if(object.motion?.trail&&time>object.motion.start){
      for(let i=1;i<=9;i++){
        const past=Math.max(object.motion.start,time-i*.035),old=motionPosition(stage,object,past);
        if(Math.hypot(old[0]-x,old[1]-y,old[2]-z)<i*.018)continue;
        const d=.03+(10-i)*.012;
        emit(spark,[old[0],old[1]+object.height*.35,old[2]],[d,d,d],(10-i)*.3);
      }
    }
  }
}
