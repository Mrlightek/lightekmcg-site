import {buildPackReels,assembleEpisode} from './production.mjs';
import {readPack} from './production-format.mjs';
import {readProject,fps} from './project.mjs';
import {newCaption,exportSRT,importSRT} from './captions.mjs';
import {readSequence,sequenceFrames} from './sequence.mjs';

const str=(value,name,max)=>{if(typeof value!=='string'||!value.trim()||value.length>max)throw new Error('Invalid '+name+'.');return value.trim();};
const norm=s=>s.normalize('NFKC').replace(/\s+/gu,' ').trim().toLowerCase();
const clone=x=>JSON.parse(JSON.stringify(x));
export const documentaryStages=['Research and concept','Pre-production','Characters','Environments','Animation and performance','Dailies and QA','Director approval','Final production and mastering','Distribution'];
export function documentaryPack({topic,series='WHAT_IF',duration=60,premise=''},dossier={}){
  topic=str(topic,'topic',100);
  if(!['WHAT_IF','ORIGINALS'].includes(series)||!Number.isFinite(duration)||duration<12||duration>600)throw new Error('Choose a 12–600 second documentary.');
  if(!dossier||typeof dossier!=='object'||Array.isArray(dossier)||JSON.stringify(dossier).length>350000)throw new Error('Invalid local dossier.');
  const claims=dossier.claims??[];
  if(!Array.isArray(claims)||claims.length>48)throw new Error('Use up to 48 local claims.');
  const sources=claims.map((c,i)=>{
    const statement=str(c.statement,'claim',360),url=str(c.url,'source URL',1000),evidence=str(c.evidence,'excerpt',4000),source_text=str(c.source_text,'source snapshot',22000);
    let parsed;try{parsed=new URL(url);}catch{throw new Error('Invalid source URL.');}
    if(parsed.protocol!=='https:'||parsed.username||parsed.password||!norm(source_text).includes(norm(evidence)))throw new Error('Claim '+(i+1)+' lacks matching local source evidence.');
    if(c.reviewed!==true&&!norm(evidence).includes(norm(statement)))throw new Error('Claim '+(i+1)+' needs editorial review.');
    return {id:'S'+(i+1),statement,url,evidence,source_text,reviewed:c.reviewed===true};
  });
  if(series==='ORIGINALS'&&!sources.length)throw new Error('A factual documentary needs supported local claims.');
  if(series==='WHAT_IF')premise=str(premise,'point of divergence',320);
  const chapters=[{label:'Opening',status:'TITLE',text:topic}];
  for(const s of sources)chapters.push({label:'Record '+s.id,status:'DOCUMENTED RECORD',text:s.statement,source:s.id});
  if(!sources.length)chapters.push({label:'Research',status:'RESEARCH PENDING',text:'No verified local source dossier supplied.'});
  if(series==='WHAT_IF')chapters.push({label:'Point of divergence',status:'SPECULATIVE RECONSTRUCTION',text:premise});
  chapters.push({label:'Closing',status:'EDITORIAL NOTE',text:'Illustrative visuals. Review sources before release.'});
  const total=Math.round(duration*fps);
  if(total<chapters.length*fps*2)throw new Error('Allow at least two seconds per chapter.');
  // Every scene is at most 60 seconds. Divide long chapters into editable shots.
  const segments=[];
  for(let i=0;i<chapters.length;i++){
    const chapter=chapters[i],frames=Math.floor(total/chapters.length)+(i<total%chapters.length?1:0);
    const parts=Math.ceil(frames/(60*fps));
    for(let k=0;k<parts;k++){
      const length=Math.floor(frames/parts)+(k<frames%parts?1:0);
      const label=chapter.label+(parts>1?' '+(k+1):'');
      segments.push({name:label,mode:'TITLE',lower_third:chapter.status,brief:chapter.text,duration_seconds:length/fps,
        documentary:{...chapter,frames:length},setup:{set_recipe:'documentary_illustrative',coverage:[{name:label,lens:[35,50,65][i%3],location:[[0,-8,2],[2,-6,2.2],[-2,-5,1.8]][i%3],start_seconds:0}]}});
    }
  }
  return readPack({kind:'production_template',title:topic,segments,branding:{series_title:series==='WHAT_IF'?'WHAT IF?':'Lightek Originals'},production:{summary:'Local documentary draft — illustrative visuals; source snapshots require editorial authentication.'},documentary:{version:1,series,premise,sources,totalFrames:total}});
}
export function buildDocumentaryReels(pack,id){
  readPack(pack);
  if(pack.documentary?.version!==1)throw new Error('Choose a documentary pack.');
  // Revalidate saved data before using it, including the local-source contract.
  const fresh=documentaryPack({topic:pack.title,series:pack.documentary.series,duration:pack.documentary.totalFrames/fps,premise:pack.documentary.premise},{claims:pack.documentary.sources});
  if(JSON.stringify(fresh.segments)!==JSON.stringify(pack.segments))throw new Error('Documentary plan changed; rebuild from the source dossier.');
  const reels=buildPackReels(pack,id);
  let i=0;
  for(const reel of reels)for(const clip of reel.clips){
    const shot=pack.segments[i++].documentary,scene=clip.scene;
    scene.titles[0].detail=(shot.source?'Source '+shot.source+' · ':'')+'Illustrative draft';
    scene.captions=[newCaption(id(),0,shot.frames,shot.text)];
    scene.planning.notes+= '\n'+shot.status+(shot.source?' — '+pack.documentary.sources.find(s=>s.id===shot.source).url:'')+'\nNarration draft: '+shot.text;
    scene.documentary={status:shot.status,source:shot.source??null,illustrative:true};
    readProject(scene);
  }
  if(i!==pack.segments.length)throw new Error('Documentary shot count changed.');
  verifyDocumentaryCut(pack,assembleEpisode(reels,pack.title));
  return reels;
}
// Validate the native editable cut against its source plan; do not treat it as
// rendered dailies, likeness approval, or a release decision.
export function verifyDocumentaryCut(pack,episode){
  readSequence(episode);
  if(episode.title!==pack.title||!episode.episode||episode.clips.length!==pack.segments.length||
     sequenceFrames(episode.clips)!==pack.documentary.totalFrames)throw Error('Documentary cut does not match plan');
  let cursor=0;
  const captions=episode.clips.map((clip,i)=>{
    const shot=pack.segments[i].documentary,scene=clip.scene,cue=scene.captions?.[0];
    if(clip.inFrame!==0||clip.outFrame!==shot.frames||scene.captions?.length!==1||
       cue?.start!==0||cue.length!==shot.frames||cue.text!==shot.text||
       scene.documentary?.status!==shot.status||scene.documentary?.source!==(shot.source??null)||
       scene.documentary?.illustrative!==true||scene.titles?.[0]?.text!==shot.status)
      throw Error('Documentary source or caption mismatch at shot '+(i+1));
    const item={...cue,id:'draft-'+i,start:cursor};
    cursor+=shot.frames;
    return item;
  });
  return exportSRT(captions,[[0,cursor]],fps);
}
export async function verifyDocumentaryDraft(pack,cutText,srtText){
  // Caller supplies actual saved/read-back artifact text, not a success flag.
  // Revalidate the source dossier rather than trusting a modified pack.
  const fresh=documentaryPack({topic:pack.title,series:pack.documentary.series,duration:pack.documentary.totalFrames/fps,premise:pack.documentary.premise},{claims:pack.documentary.sources});
  if(JSON.stringify(fresh.segments)!==JSON.stringify(pack.segments))throw Error('Documentary plan changed');
  const cut=JSON.parse(cutText),expected=verifyDocumentaryCut(pack,cut);
  if(expected!==srtText)throw Error('Documentary subtitle artifact mismatch');
  // Round-trip through the existing subtitle importer in each native shot.
  // Entire drafts may exceed the scene caption/time limit.
  let start=0;
  for(const clip of cut.clips){
    const length=clip.outFrame-clip.inFrame,cue=clip.scene.captions[0];
    const local=exportSRT([cue],[[0,length]],fps);
    const [parsed]=importSRT(local,[[0,length]],()=> 'readback',fps);
    if(parsed.start!==0||parsed.length!==length||parsed.text!==cue.text.trim().replace(/\n\s*\n/g,'\n'))
      throw Error('Subtitle round-trip mismatch');
    start+=length;
  }
  const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
  return {status:'verified_editable_draft',frames:start,shots:cut.clips.length,cutSha256:await digest(cutText),
    srtSha256:await digest(srtText),media:'unverified',directorApproval:'pending'};
}
export function documentaryEpisode(pack,id){return assembleEpisode(buildDocumentaryReels(pack,id),pack.title);}
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
export async function revision(value){
  const bytes=new TextEncoder().encode(JSON.stringify(canonical(value)));
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
// Local operator attestations are not render QA or permission to publish.
export async function recordPlanReview(pack,reviewer,notes){
  reviewer=str(reviewer,'reviewer',100);notes=str(notes,'review notes',2000);
  return {kind:'local-plan-review',reviewer,notes,revision:await revision({...pack,planReview:null}),recordedAt:new Date().toISOString()};
}
export async function planReviewCurrent(pack){
  const r=pack?.planReview;
  return Boolean(r?.kind==='local-plan-review'&&r.revision===await revision({...pack,planReview:null}));
}
export function documentaryWorkflow(pack,current=false){
  return documentaryStages.map((name,index)=>({name,state:index===0?(pack.documentary.sources.length?'local evidence':'research pending'):index===1?(current?'locally reviewed':'draft'):'pending',next:index===1?'Review editable plan':index===5?'Run native dailies; inspect actual media':index===6?'Director review of current rendered media':index===7?'Verify current master':index===8?'Confirm rights and delivery permissions':'Complete in existing Studio tools'}));
}
