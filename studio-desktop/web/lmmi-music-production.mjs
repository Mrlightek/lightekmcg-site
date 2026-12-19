import {arrangeTemplate,musicTemplates} from './lmmi-music-templates.mjs';

const text=(value,max=100)=>typeof value==='string'&&value.trim().length>0&&value.length<=max;
const key=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(value);
const finite=(value,min,max)=>Number.isFinite(value)&&value>=min&&value<=max;
const copy=value=>JSON.parse(JSON.stringify(value));
const asset=value=>typeof value==='string'&&/^data:audio\/(?:wav|wave|mpeg|mp4|aac|ogg|webm|x-wav|aiff);base64,[A-Za-z0-9+/=]+$/.test(value);
const palette={coral:['#ff874e','#283b73','#f6c888'],lagoon:['#65d9f3','#16355f','#80dbc0'],orchid:['#e093eb','#392b70','#ffa3b0']};
export const productionPalette=Object.keys(palette);
const core=()=>globalThis.LightekMusicCore;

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
      const isDrum=core().drums.includes(command.track);
      const at=lane.notes.findIndex(note=>Math.floor(note.beat*4)===command.beat*4&&(isDrum||note.pitch===command.pitch));
      if(at>=0)lane.notes.splice(at,1);
      else lane.notes.push({beat:command.beat,pitch:command.pitch,length:.24,velocity:.72});
      label=at<0?'Add note':'Remove note';break;
    }
    case 'music-mix': {
      const track=score.tracks.find(item=>item.id===command.id);
      if(!track||!finite(command.gain,0,1.5)||!finite(command.cutoff,100,18000)||
        !finite(command.delay,0,.6)||typeof command.muted!=='boolean')throw new Error('Enter valid track mixer settings.');
      Object.assign(track,{gain:command.gain,cutoff:command.cutoff,delay:command.delay,muted:command.muted});
      label='Apply track mix';break;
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
  if(['music-order','music-connect','music-block','music-note','music-mix','music-tempo','music-recording','music-recording-mix'].includes(command.kind))
    current.revision++;
  return {production:validateMusicProduction(next),label};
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
