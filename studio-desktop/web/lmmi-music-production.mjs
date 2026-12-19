import {arrangeTemplate,musicTemplates} from './lmmi-music-templates.mjs';

const text=(value,max=100)=>typeof value==='string'&&value.trim().length>0&&value.length<=max;
const key=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(value);
const finite=(value,min,max)=>Number.isFinite(value)&&value>=min&&value<=max;
const copy=value=>JSON.parse(JSON.stringify(value));
const asset=value=>typeof value==='string'&&/^data:audio\/(?:wav|wave|mpeg|mp4|aac|ogg|webm|x-wav|aiff);base64,[A-Za-z0-9+/=]+$/.test(value);
const palette={coral:['#ff874e','#283b73','#f6c888'],lagoon:['#65d9f3','#16355f','#80dbc0'],orchid:['#e093eb','#392b70','#ffa3b0']};
export const productionPalette=Object.keys(palette);
const core=()=>globalThis.LightekMusicCore;
const mixerTarget=(score,id)=>id==='master'?{master:true}:core().mixerState(score).buses.some(bus=>bus.id===id)?{bus_id:id}:{track_id:id};

export function activeMusic(production){
  return production?.arrangements.find(item=>item.id===production.active);
}

export function validateMusicArtist(artist){
  if(!artist||artist.version!==1||!key(artist.id)||!Number.isInteger(artist.revision)||artist.revision<1||
    !text(artist.name)||!text(artist.genres,140)||!text(artist.identity,240)||!text(artist.wardrobe,160)||
    !text(artist.performance,160)||!text(artist.character,160)||
    !Array.isArray(artist.range)||artist.range.length!==2||!artist.range.every(value=>Number.isInteger(value)&&finite(value,0,127))||
    artist.range[0]>=artist.range[1])throw new Error('Enter an artist identity and a valid low-to-high MIDI range.');
  if(artist.voice!==undefined){
    const {identity,profile,version}=artist.voice??{};
    if(version!==1||!key(identity?.id)||!text(identity?.name)||!Number.isInteger(identity?.revision)||identity.revision<1||
      !['lower','higher'].includes(profile?.foundation)||!Number.isInteger(profile.pitch)||!finite(profile.pitch,36,76)||
      !finite(profile.resonance,.75,1.3)||!finite(profile.breath,0,.5)||!finite(profile.brightness,0,1)||
      !finite(profile.vibrato,0,1))throw new Error('Choose a versioned original LMMI voice identity.');
  }
  return artist;
}

export function validateMusicProduction(production){
  if(!production||production.version!==1||!musicTemplates.some(item=>item.id===production.template)||
    !Object.prototype.hasOwnProperty.call(palette,production.art)||!Array.isArray(production.arrangements)||
    !production.arrangements.length||production.arrangements.length>10||!activeMusic(production))
    throw new Error('The music production contains an invalid arrangement or template.');
  if(production.artist!==undefined)validateMusicArtist(production.artist);
  const ids=new Set(), knownRecordings=new Map();
  let bytes=0;
  for(const item of production.arrangements){
    if(!key(item.id)||ids.has(item.id)||!text(item.label)||item.parent!==undefined&&!ids.has(item.parent)||
      !Number.isInteger(item.revision)||item.revision<1||!Array.isArray(item.recordings)||item.recordings.length>8)
      throw new Error('The arrangement history or recordings are invalid.');
    ids.add(item.id);
    const score=core().validate(item.score);
    if(item.mastering!==undefined&&(!item.mastering||!finite(item.mastering.ceiling,-12,-.1)||
      typeof item.mastering.normalize!=='boolean'))throw new Error('Choose a sample peak ceiling between -12 and -0.1 dBFS.');
    if(score.tracks.some(track=>!['kick','snare','hat','clap','bass','keys','pad','lead'].includes(track.instrument)))
      throw new Error('Import audio into the recording lane.');
    const recordings=new Set();
    for(const clip of item.recordings){
      if(!clip||!key(clip.id)||recordings.has(clip.id)||!text(clip.name)||!asset(clip.audio)||
        !finite(clip.seconds,.01,30)||!finite(clip.beat,0,score.bars*4)||
        clip.beat*60/score.tempo+clip.seconds>core().seconds(score)+1e-7||!finite(clip.gain,0,1))
        throw new Error('Keep each recording inside the arrangement and under 30 seconds.');
      recordings.add(clip.id);
      if(!knownRecordings.has(clip.id)){bytes+=clip.audio.length;knownRecordings.set(clip.id,clip.audio);}
      else if(knownRecordings.get(clip.id)!==clip.audio)throw new Error('A recording ID refers to different audio.');
    }
  }
  // Bound the actual persisted size, including copies in arrangement branches.
  const encoded=production.arrangements.reduce((size,item)=>size+item.recordings.reduce((n,clip)=>n+clip.audio.length,0),0);
  if(bytes>12_000_000||encoded>32_000_000)throw new Error('This project has reached its embedded recording limit.');
  return production;
}

export function newMusicProduction(template,title,id){
  const recipe=musicTemplates.find(item=>item.id===template);
  if(!recipe)throw new Error('Choose an available music template.');
  const arrangement=(label,take)=>({id:id(),label,revision:1,score:arrangeTemplate(recipe,label,take),recordings:[]});
  const arrangements=[arrangement(title,0)];
  if(template==='album')arrangements.push(arrangement('Second track',1),arrangement('Final track',2));
  return validateMusicProduction({version:1,template,art:'lagoon',active:arrangements[0].id,arrangements});
}

function moveSection(score,from,before){
  const clips=score.playlist;
  const at=clips.findIndex(clip=>clip.id===from);
  const target=clips.findIndex(clip=>clip.id===before);
  if(at<0||target<0||at===target)throw new Error('Choose two different sections.');
  const [clip]=clips.splice(at,1);
  clips.splice(target,0,clip);
  let bar=0;
  for(const part of clips){
    part.bar=bar;
    bar+=score.patterns.find(pattern=>pattern.id===part.pattern_id).bars*part.repeat;
  }
}

export function changeMusic(production,command,id){
  if(!production)throw new Error('Choose a Music & Audio production template.');
  const next=copy(production);
  const current=activeMusic(next), score=current.score;
  let label;
  switch(command.kind){
    case 'music-select': next.active=command.id;label='Open arrangement';break;
    case 'music-append': {
      const imported=copy(command.arrangement);
      delete imported.parent;
      imported.id=id();
      imported.revision=1;
      next.arrangements.push(imported);
      next.active=imported.id;
      label='Add editable album track';break;
    }
    case 'music-track-name':
      if(!text(command.name))throw new Error('Enter a name for this arrangement.');
      current.label=score.name=command.name.trim();
      label='Rename arrangement';break;
    case 'music-track-order': {
      const at=next.arrangements.indexOf(current), target=at+(command.direction==='up'?-1:1);
      if(next.template!=='album'||!['up','down'].includes(command.direction)||!next.arrangements[target]||
        current.parent||next.arrangements[target].parent)throw new Error('Choose adjacent album tracks to reorder.');
      [next.arrangements[at],next.arrangements[target]]=[next.arrangements[target],current];
      label='Change album track order';break;
    }
    case 'music-track-remove': {
      const at=next.arrangements.indexOf(current);
      if(next.template!=='album'||next.arrangements.length<2||next.arrangements.some(item=>item.parent===current.id))
        throw new Error('Keep at least one album track and retain parents of alternate arrangements.');
      next.arrangements.splice(at,1);
      next.active=next.arrangements[Math.min(at,next.arrangements.length-1)].id;
      label='Remove track from album';break;
    }
    case 'music-branch': {
      if(!text(command.name))throw new Error('Enter a name for the new arrangement.');
      const variant={...copy(current),id:id(),parent:current.id,revision:1,label:command.name.trim()};
      variant.score.name=variant.label;
      if(command.cinematic){
        variant.score.tempo=Math.max(55,Math.round(score.tempo*.78));
        variant.score.swing=0;
        for(const track of variant.score.tracks){
          if(['snare','hat','clap'].includes(track.instrument))track.muted=true;
          if(track.instrument==='pad'){track.gain=.43;track.cutoff=2400;}
          if(track.instrument==='bass'||track.instrument==='kick')track.gain*=.44;
          if(track.instrument==='lead'){track.delay=.18;track.cutoff=4200;}
          if(track.instrument==='keys')track.gain*=.73;
        }
        variant.recordings=variant.recordings.map(clip=>({...clip,gain:0}));
      }
      next.arrangements.push(variant);next.active=variant.id;
      label=command.cinematic?'Create soundtrack variation':'Create alternate arrangement';break;
    }
    case 'music-order': moveSection(score,command.id,command.before);label='Move section';break;
    case 'music-connect': {
      const clip=score.playlist.find(item=>item.id===command.id);
      const pattern=score.patterns.find(item=>item.id===command.pattern);
      if(!clip||!pattern||pattern.bars!==score.patterns.find(item=>item.id===clip.pattern_id).bars)
        throw new Error('Connect a reusable pattern with the same bar length.');
      clip.pattern_id=pattern.id;
      label='Connect '+pattern.name+' to the selected section';break;
    }
    case 'music-block': {
      const clip=score.playlist.find(item=>item.id===command.id);
      if(!clip||!Number.isInteger(command.repeat)||!finite(command.repeat,1,8)||!finite(command.velocity,0,1))
        throw new Error('Choose a section, repeat count and intensity.');
      clip.repeat=command.repeat;clip.velocity=command.velocity;
      let bar=0;
      for(const item of score.playlist){
        item.bar=bar;bar+=score.patterns.find(pattern=>pattern.id===item.pattern_id).bars*item.repeat;
      }
      score.bars=bar;label='Apply section behavior';break;
    }
    case 'music-note': {
      const pattern=score.patterns.find(item=>item.id===command.pattern);
      const lane=pattern?.tracks.find(item=>item.track_id===command.track);
      if(!lane||!Number.isInteger(command.pitch)||!finite(command.pitch,0,127)||
        !finite(command.beat,0,pattern.bars*4-.25)||command.beat*4%1)
        throw new Error('Choose a sixteenth-note position in an available track.');
      const isDrum=core().drums.includes(score.tracks.find(track=>track.id===command.track)?.instrument);
      const at=lane.notes.findIndex(note=>Math.floor(note.beat*4)===command.beat*4&&(isDrum||note.pitch===command.pitch));
      if(at>=0)lane.notes.splice(at,1);
      else lane.notes.push({beat:command.beat,pitch:command.pitch,length:.24,velocity:.72});
      label=at<0?'Add note':'Remove note';break;
    }
    case 'music-mix': {
      const track=score.tracks.find(item=>item.id===command.id);
      if(!track||!finite(command.gain,0,1.5)||!finite(command.cutoff,100,18000)||
        !finite(command.delay,0,.6)||!finite(command.pan??track.pan,-1,1)||typeof command.muted!=='boolean')
        throw new Error('Enter valid track mixer settings.');
      Object.assign(track,{gain:command.gain,cutoff:command.cutoff,delay:command.delay,pan:command.pan??track.pan,
        muted:command.muted,solo:command.solo??track.solo});
      label='Apply track mix';break;
    }
    case 'music-instrument': {
      const track=score.tracks.find(item=>item.id===command.id);
      const drums=core().drums;
      if(!track||!core().instruments.slice(0,8).includes(command.instrument)||
        drums.includes(track.instrument)!==drums.includes(command.instrument))
        throw new Error('Choose an instrument compatible with these notes.');
      track.instrument=command.instrument;
      label='Connect instrument';break;
    }
    case 'music-bus': {
      if(!text(command.name)||!finite(command.gain,0,1.5)||!finite(command.pan,-1,1))
        throw new Error('Name the group and choose valid mixer settings.');
      score.version=Math.max(4,score.version);
      const mixer=score.mixer??=core().mixerState(score);
      const settings={name:command.name.trim(),gain:command.gain,pan:command.pan,muted:command.muted,solo:command.solo};
      if(command.id){
        const bus=mixer.buses.find(item=>item.id===command.id);
        if(!bus)throw new Error('Choose an existing mix group.');
        Object.assign(bus,settings);
      }else mixer.buses.push({id:id(),effects:[],...settings});
      label='Apply mix group';break;
    }
    case 'music-route': {
      const channel=score.tracks.find(track=>track.id===command.id);
      if(!channel||command.bus&&!core().mixerState(score).buses.some(bus=>bus.id===command.bus))
        throw new Error('Choose an existing channel and destination.');
      score.version=Math.max(4,score.version);
      channel.bus_id=command.bus||null;
      label='Route channel output';break;
    }
    case 'music-add-track': {
      if(!text(command.name)||!core().instruments.slice(0,8).includes(command.instrument))
        throw new Error('Name the new track and choose a built-in instrument.');
      const track={...core().track(command.instrument,command.name.trim()),id:id(),gain:.35};
      score.tracks.push(track);
      for(const pattern of score.patterns)pattern.tracks.push({track_id:track.id,notes:[]});
      label='Add instrument track';break;
    }
    case 'music-insert': {
      if(command.id==='master')score.mixer??=core().mixerState(score);
      const owner=core().automationOwner(score,mixerTarget(score,command.id));
      if(!owner||!Object.prototype.hasOwnProperty.call(core().effectSpecs,command.effect))
        throw new Error('Choose a supported insert effect.');
      score.version=Math.max(4,score.version);
      (owner.effects??=[]).push({...core().newEffect(command.effect),id:id()});
      label='Insert effect';break;
    }
    case 'music-effect': {
      const owner=core().automationOwner(score,mixerTarget(score,command.id));
      const effect=owner?.effects?.find(item=>item.id===command.effectId);
      if(!effect)throw new Error('Choose an existing insert.');
      if(command.remove){
        owner.effects=owner.effects.filter(item=>item!==effect);
        if(score.automation)score.automation=score.automation.filter(lane=>lane.effect_id!==effect.id);
      }else if(command.direction==='up'||command.direction==='down'){
        const at=owner.effects.indexOf(effect), next=at+(command.direction==='up'?-1:1);
        if(!owner.effects[next])throw new Error('The effect is already at that end of the chain.');
        [owner.effects[at],owner.effects[next]]=[owner.effects[next],owner.effects[at]];
      }else{
        effect.params=Object.fromEntries(Object.keys(core().effectSpecs[effect.kind].params).map(key=>[key,Number(command[key])]));
        effect.enabled=!command.muted;
      }
      label=command.remove?'Remove insert':'Apply insert settings';break;
    }
    case 'music-automation': {
      const target=mixerTarget(score,command.id);
      if(!core().automationOwner(score,target))
        throw new Error('Choose an existing channel for automation.');
      const spec=core().automationSpecs(target,score)[command.parameter];
      if(!spec||!finite(command.beat,0,score.bars*4)||
        !finite(command.value,spec.min,spec.max)||!['linear','hold'].includes(command.curve))
        throw new Error('Choose a beat and a value within the control range.');
      score.version=Math.max(target.track_id?3:7,score.version);
      let lane=core().automationLane(score,target,command.parameter);
      if(!lane){
        lane={...target,parameter:command.parameter,enabled:true,points:[]};
        (score.automation??=[]).push(lane);
      }
      const beat=Number(command.beat.toFixed(6));
      lane.points=lane.points.filter(point=>point.beat!==beat);
      if(!command.remove)lane.points.push({beat,value:command.value,curve:command.curve});
      label=command.remove?'Remove automation point':'Write automation point';break;
    }
    case 'music-master': {
      if(!finite(command.gain,0,1.5))throw new Error('Choose an output level between 0 and 1.5.');
      score.version=Math.max(4,score.version);
      (score.mixer??=core().mixerState(score)).master.gain=command.gain;
      current.mastering={ceiling:command.ceiling,normalize:command.normalize};
      label='Apply mastering settings';break;
    }
    case 'music-tempo': {
      if(!Number.isInteger(command.tempo)||!finite(command.tempo,40,240))throw new Error('Enter a tempo from 40 to 240 BPM.');
      score.tempo=command.tempo;label='Change song tempo';break;
    }
    case 'music-recording': {
      const {name,audio,seconds,beat}=command;
      current.recordings.push({id:id(),name,audio,seconds,beat,gain:.68});
      label='Add audio to the recording lane';break;
    }
    case 'music-recording-mix': {
      const recording=current.recordings.find(item=>item.id===command.id);
      if(!recording||!finite(command.gain,0,1)||!finite(command.beat,0,score.bars*4))
        throw new Error('Enter a valid recording position and volume.');
      if(command.remove)current.recordings=current.recordings.filter(item=>item!==recording);
      else Object.assign(recording,{beat:command.beat,gain:command.gain});
      label=command.remove?'Remove recording from arrangement':'Apply recording placement';break;
    }
    case 'music-artist': {
      const {name,genres,identity,wardrobe,performance,character,low,high}=command;
      next.artist={...next.artist,version:1,id:next.artist?.id??id(),revision:(next.artist?.revision??0)+1,
        name,genres,identity,wardrobe,performance,character,range:[low,high]};
      label='Save artist identity';break;
    }
    case 'music-artist-import': next.artist=copy(validateMusicArtist(command.artist));label='Reuse artist identity';break;
    case 'music-link-voice':
      if(!next.artist)throw new Error('Create an artist before linking a voice.');
      next.artist={...next.artist,revision:next.artist.revision+1,voice:copy(command.voice)};
      label='Link LMMI voice identity';break;
    case 'music-art': next.art=command.color;label='Edit artwork palette';break;
    default: throw new Error('Choose a supported music edit.');
  }
  if(['music-order','music-connect','music-block','music-note','music-mix','music-instrument','music-add-track','music-insert','music-effect','music-bus','music-route',
    'music-automation','music-master','music-tempo','music-recording','music-recording-mix'].includes(command.kind))
    current.revision++;
  return {production:validateMusicProduction(next),label};
}

export function importMusicMidi(bytes,name,id){
  const score=core().fromMidi(bytes,name);
  score.version=2;
  score.patterns=[];
  score.playlist=[];
  for(let bar=0;bar<score.bars;bar+=8){
    const bars=Math.min(8,score.bars-bar), start=bar*4, end=(bar+bars)*4, pattern_id=id();
    score.patterns.push({id:pattern_id,bars,name:'Bars '+(bar+1)+'–'+(bar+bars),tracks:score.tracks.map(track=>({
      track_id:track.id,notes:track.notes.filter(note=>note.beat>=start&&note.beat<end)
        .map(note=>({...note,beat:note.beat-start,length:Math.min(note.length,end-note.beat)}))
        .filter(note=>note.length>=.015625)
    }))});
    score.playlist.push({id:id(),pattern_id,bar,repeat:1,transpose:0,velocity:1});
  }
  for(const track of score.tracks)track.notes=[];
  return {label:score.name,score:core().validate(score),recordings:[]};
}

export function musicCover(production,title){
  const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[char]));
  const [bright,dark,warm]=palette[production.art];
  const titleText=escape(title.slice(0,38));
  const artist=escape((production.artist?.name??'Lightek Studio').slice(0,42));
  const waves=Array.from({length:27},(_,i)=>'<path d="M -24 '+(342+i*8)+' Q 275 '+(174+i*13)+' 720 '+(326+i*8)+
    '" stroke="'+(i%4===0?warm:bright)+'" stroke-opacity="'+(.19+i*.022).toFixed(2)+'"/>').join('');
  return '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="720" viewBox="0 0 720 720" role="img" aria-label="Album cover">'+
    '<defs><linearGradient id="night" x2="1" y2="1"><stop stop-color="#090f23"/><stop offset="1" stop-color="'+dark+
    '"/></linearGradient><radialGradient id="lantern"><stop stop-color="'+warm+'"/><stop offset=".74" stop-color="'+bright+
    '"/><stop offset="1" stop-color="'+bright+'" stop-opacity=".04"/></radialGradient></defs>'+
    '<rect width="720" height="720" fill="url(#night)"/><circle cx="468" cy="274" r="149" fill="url(#lantern)"/>'+
    '<path d="M0 395 96 318 183 351 242 298 326 345 418 356 513 330 622 287 720 331V482H0Z" fill="#111c36"/>'+
    '<g fill="none" stroke-width="1.5">'+waves+'</g><path d="M0 523 196 484 271 535 540 494 720 525V720H0Z" fill="#0c152c"/>'+
    '<rect x="48" y="49" width="37" height="3" fill="'+bright+'"/><text x="48" y="97" fill="'+bright+
    '" font-family="sans-serif" font-size="24" letter-spacing="7">'+artist+'</text><text x="48" y="625" fill="#f6f7fa" font-family="serif" font-size="'+
    (title.length>24?38:58)+'" font-weight="bold">'+titleText+'</text></svg>';
}
