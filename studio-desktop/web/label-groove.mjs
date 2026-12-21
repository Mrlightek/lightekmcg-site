import {newTrack,newClip,validateSession,sessionSeconds} from './music-session.mjs';

// Derive editable clips from the release's measured accents. Never replace existing music.
export async function arrangeLabel(session,master,load){
  const model=master.groove;
  if(!model||!Number.isFinite(model.bpm)||model.bpm<40||model.bpm>240)throw Error('Missing tempo profile.');
  const offset=sessionSeconds(session);
  if(!session.tracks.length)session.tempo=model.bpm;
  const beat=60/session.tempo;
  for(const [lane,step] of [['Drums',.5],['Bass',1],['Harmony',2]]){
    const track=newTrack(master.title+' · '+lane);
    const accents=model[lane];
    const peak=Math.max(...accents);
    const sounds=[];
    for(let k=1;k<=4;k++){
      const id=master.id+'-'+lane.toLowerCase()+k;
      let a=session.sources.find(s=>s.labelId===id);
      if(!a){
        const {master:m,data}=await load(id);
        if(m.id!==id||m.parentDigest!==master.sha256||m.kind!=='sample')throw Error('Sample source mismatch.');
        a={id:crypto.randomUUID(),labelId:id,title:m.title,kind:'embedded',duration:m.duration,peaks:m.peaks??[],data};
        session.sources.push(a);
      }
      sounds.push(a);
    }
    for(let b=0;b<32;b+=step){
      const accent=accents[Math.floor(b)%8]/(peak||1);
      if((lane==='Bass'&&b<4)||(lane==='Drums'&&(b>=30||b%1&&accent<.53)))continue;
      const index=(Math.floor(b/8)+Math.floor(b/step)%2+(b>=24?1:0))%4;
      const sample=sounds[index];
      const clip=newClip(sample,offset+b*beat);
      clip.out=Math.min(sample.duration,step*beat);
      clip.fadeOut=.012;
      clip.gainDb=-1-7*(1-accent)-(b%1?4:0);
      track.clips.push(clip);
    }
    session.tracks.push(track);
  }
  return validateSession(session);
}
