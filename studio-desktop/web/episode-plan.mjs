import {parseScreenplay,speakerKey,screenplayLimit} from './screenplay.mjs';

function location(heading){
  if(/\b(veranda[h]?|castara)\b/i.test(heading))return 'castara';
  if(/\b(quay|wharf|dock|pier|harbou?r)\b/i.test(heading))return 'quay';
  if(/\b(coast|beach|shore|bay)\b/i.test(heading))return 'coast';
  if(/\b(road|street|avenue|lane)\b/i.test(heading))return 'street';
  return /^EXT\./i.test(heading)?'park':'interior';
}

// Expand optional conflict beats before parsing so the drafted lines remain editable.
export function episodePlan(script,title,production3D=false){
  if(typeof script!=='string'||!script.trim()||script.length>screenplayLimit)throw Error('Save a screenplay first.');
  const expanded=script.replace(/^\s*\[\[BEAT\s+(.+?)\]\][ \t]*$/gim,(_,body)=>{
    const fields=body.split('|').map(x=>x.trim());
    const [lead,partner,goal,obstacle]=fields;
    if(fields.length!==4||fields.some(x=>!x)||speakerKey(lead)===speakerKey(partner))
      throw Error('Use [[BEAT speaker | listener | goal verb phrase | obstacle sentence]].');
    return ['','@'+lead,'We need to '+goal.replace(/[.!?]+$/,'')+'.','','@'+partner,
      obstacle.replace(/[.!?]+$/,'')+'. How do you plan to do that?','','@'+lead,
      'Help me, and we might have a chance.',''].join('\n');
  });
  const drafts=new Map();
  let marker='__DIALOGUE__';
  while(expanded.includes(marker))marker+='_';
  const source=expanded.replace(/^[ \t]*\[\[DRAFT\b(.*?)\]\][ \t]*$/gim,(_,body)=>{
    const parts=body.split('|').map(s=>s.trim());
    const [a,b,brief]=parts;
    if(!production3D||parts.length!==3||!brief||brief.length>600||!speakerKey(a)||!speakerKey(b)||speakerKey(a)===speakerKey(b))
      throw Error('Use [[DRAFT speaker | listener | dramatic brief]] with Nevaeh.produce3D().');
    const id=marker+drafts.size;
    drafts.set(id,brief);
    return ['','@'+a,id,'','@'+b,id,'','@'+a,id,''].join('\n');
  });
  const designs=Object.create(null);
  let animationFPS=24,samples=16;
  const bookends={};
  if(production3D){
    for(const line of source.split(/\r?\n/)){
      if(/^\s*\[\[SAMPLES\b/i.test(line)){
        const quality=line.trim().match(/^\[\[SAMPLES (4|8|16|32|64)\]\]$/i);
        if(!quality)throw Error('Choose 4, 8, 16, 32 or 64 samples per pixel.');
        samples=Number(quality[1]);
      }
      const card=line.trim().match(/^\[\[(PROLOGUE|EPILOGUE) (.+?)\]\]$/i);
      if(card){
        if(card[2].length>220)throw Error('Keep bookend narration below 220 characters.');
        bookends[card[1].toLowerCase()]=card[2];
      }
      if(/^\s*\[\[ANIMATION\b/i.test(line)){
        const fps=line.trim().match(/^\[\[ANIMATION (4|6|8|12|24)\]\]$/i);
        if(!fps)throw Error('Choose 4, 6, 8, 12 or 24 animation frames per second.');
        animationFPS=Number(fps[1]);
      }
      if(!/^\s*\[\[CAST\b/i.test(line))continue;
      const row=line.trim().match(/^\[\[CAST (.+?)\]\]$/i);
      const [name,age,hair,face,complexion,wardrobe,...extra]=(row?.[1]||'').split('|').map(x=>x.trim());
      if(!name||extra.length||!age||!(Number(age)>=0&&Number(age)<=1)||!['wrap','coils'].includes(hair)||
          !['rounded','angular','balanced'].includes(face)||!['warm','deep'].includes(complexion)||
          !['indigo','terracotta'].includes(wardrobe))throw Error('Invalid anatomical CAST cue.');
      designs[speakerKey(name)]={age:Number(age),hair,face,complexion,wardrobe};
    }
  }
  const parsed=parseScreenplay(source);
  if(!parsed.scenes.length)throw Error('Start each scene with an INT. or EXT. heading.');
  if(parsed.scenes.length>358)throw Error('Leave room for opening and closing titles within 360 clips.');
  const roles=new Set();
  for(const scene of parsed.scenes){
    if(scene.directions.length)throw Error('Scene '+scene.heading+' contains 3D stage directions. Episode production supports the 2D stage.');
    if(scene.shots.some(x=>!Number.isFinite(x.time)))throw Error('Invalid camera cue in '+scene.heading);
    for(const cue of scene.dialogue){
      if(cue.speaker.length>100||cue.text.length>450)throw Error('Shorten the speaker or dialogue at line '+cue.line+'.');
      if(drafts.has(cue.text))cue.brief=drafts.get(cue.text);
      roles.add(cue.speaker);
    }
  }
  if(production3D)for(const name of Object.keys(designs))roles.add(name);
  for(const scene of parsed.scenes){
    const cast=new Set(scene.dialogue.map(d=>d.speaker));
    for(const action of scene.actions){
      const words=' '+speakerKey(action).replace(/[^\p{L}\p{N}]+/gu,' ')+' ';
      for(const name of roles)if(words.includes(' '+name+' '))cast.add(name);
      const match=action.match(/^([\p{Lu}][\p{L}'-]*)\s+(?:walks|runs|enters|crosses|waves|nods|dances|exits)\b/u);
      if(match)cast.add(speakerKey(match[1]));
      if(production3D){
        const solo=action.match(/^([\p{Lu}][\p{L}'-]*)\s+(?:steps|smiles|reaches)\b/u);
        if(solo)cast.add(speakerKey(solo[1]));
      }
    }
    if(cast.size>8)throw Error('Stage up to eight characters in '+scene.heading+'.');
    scene.cast=[...cast];
    scene.recipe=location(scene.heading);
    if(production3D){
      scene.designs=designs;
    }
  }
  return {...(production3D?{animationFPS,samples,bookends:Object.keys(bookends).length?bookends:null}:{}),title:(parsed.title||title).slice(0,100),scenes:parsed.scenes};
}
