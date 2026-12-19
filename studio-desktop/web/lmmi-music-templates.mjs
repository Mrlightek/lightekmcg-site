// Original arranging recipes. Step positions are sixteenths in a four-beat bar.
const minor=[[0,3,7,10],[8,12,15,19],[3,7,10,14],[10,14,17,20]];
const major=[[0,4,7,11],[7,11,14,17],[9,12,16,19],[5,9,12,16]];
const jazz=[[2,5,9,12],[7,11,14,17],[0,4,7,11],[9,12,16,19]];
const theatre=[[0,4,7,11],[5,9,12,16],[3,7,10,14],[7,11,14,17]];
const cinematic=[[0,3,7,14],[8,12,15,22],[3,7,10,17],[10,14,17,24]];

const forms={
  song:[['Arrival','intro',4],['First verse','verse',16],['Hook','hook',8],['Second verse','verse',16],
    ['Hook reprise','hook',8],['Bridge','bridge',8],['Final hook','final',12],['Exit','outro',4]],
  dance:[['Opening','intro',8],['First dance','verse',16],['Lift','hook',16],['Breakdown','bridge',8],
    ['Second dance','verse',16],['Final lift','final',16],['Exit','outro',8]],
  score:[['Establish','intro',8],['Theme','verse',16],['Tension','bridge',12],['Reveal','hook',16],
    ['Resolve','final',12],['End titles','outro',8]],
  jazz:[['Head in','intro',8],['Head','hook',12],['First solo','verse',16],['Second solo','bridge',16],
    ['Head out','final',12],['Tag','outro',4]],
  theatre:[['Overture','intro',8],['Opening scene','verse',12],['Company refrain','hook',8],['Interlude','bridge',8],
    ['Second scene','verse',12],['Reprise','final',12],['Curtain','outro',8]]
};

const definitions=[
  ['rap','Hip-hop & Rap',92,.18,minor,'song',[0,3,7,10,14],[4,12],[0,2,4,6,8,10,12,14,15],[0,6,9,14],'Rhodes-style keys','Sub bass','Lead motif'],
  ['rnb','R&B',80,.21,jazz,'song',[0,6,10,13],[4,12],[2,5,8,10,14],[0,3,8,11,15],'Soul keys','Round bass','Reply line'],
  ['soca','Soca',112,.03,major,'dance',[0,4,8,12],[3,7,11,15],[2,6,10,14],[0,3,6,9,12,14],'Island chords','Road bass','Carnival lead'],
  ['dancehall','Dancehall',99,.08,minor,'dance',[0,6,10],[3,8,12],[2,5,7,10,13,15],[0,6,8,13],'Offbeat keys','Riddim bass','Dub lead'],
  ['reggae','Reggae',80,.09,major,'song',[8],[8],[2,6,10,14],[0,5,8,14],'Skank keys','One-drop bass','Melodic reply'],
  ['kompa','Kompa',99,.07,jazz,'dance',[0,4,7,8,12],[4,12],[2,6,10,14],[0,3,7,10,14],'Comping keys','Compas bass','Lead phrases'],
  ['bouyon','Bouyon',145,.04,minor,'dance',[0,3,6,8,10,14],[4,7,12,15],[1,3,5,7,9,11,13,15],[0,2,6,8,10,14],'Stab keys','Jump-up bass','Call lead'],
  ['jazz','Jazz',110,.28,jazz,'jazz',[0,8],[4,12],[0,3,4,7,8,11,12,15],[0,4,8,12],'Jazz voicings','Walking bass','Solo line'],
  ['gospel','Gospel',94,.17,theatre,'song',[0,8,11],[4,12],[0,3,4,7,8,11,12,15],[0,4,7,10,14],'Sanctuary keys','Walking bass','Response melody'],
  ['pop','Pop',108,.04,major,'song',[0,4,8,10,12],[4,12],[2,6,10,14],[0,4,8,12],'Bright keys','Pop bass','Hook melody'],
  ['electronic','Electronic',124,.025,minor,'dance',[0,4,8,12],[4,12],[2,6,10,14,15],[2,6,10,14],'Sequence keys','Side-step bass','Synth lead'],
  ['orchestral','Orchestral & Cinematic',88,0,cinematic,'score',[0,12],[12],[6,14],[0,8],'Harmonic bed','Low ostinato','Theme voice'],
  ['theatre','Musical Theatre & Hip-Hop Opera',96,.1,theatre,'theatre',[0,5,8,14],[4,12],[2,6,10,14],[0,4,8,11],'Pit keys','Narrative bass','Reprise melody'],
  ['instrumental','Instrumental',96,.16,jazz,'song',[0,3,8,10],[4,12],[2,4,6,10,12,14],[0,3,8,11,14],'Electric keys','Pocket bass','Instrumental hook'],
  ['album','Album / EP',95,.13,minor,'song',[0,5,8,11],[4,12],[2,6,9,10,14],[0,6,8,12],'Album keys','Album bass','Recurring motif'],
  ['soundtrack','Film & Television Soundtrack',86,0,cinematic,'score',[0,10],[8],[3,11,15],[0,7,12],'Underscore harmony','Pulse bass','Picture theme']
];

export const musicTemplates=definitions.map(([id,title,tempo,swing,chords,form,kick,snare,hat,bass,keysName,bassName,leadName])=>({
  id,title,tempo,swing,chords,sections:forms[form],kick,snare,hat,bass,keysName,bassName,leadName,
  quiet:form==='score',offbeat:['reggae','kompa','dancehall','soca','bouyon'].includes(id)
}));

export const musicPacks=musicTemplates.map(recipe=>({
  key:'music-'+recipe.id,objective:'audio',title:recipe.title,format:recipe.title,revision:1,
  duration:12,range:'Full-length production',summary:recipe.sections.map(([label])=>label).join(' · '),
  contents:recipe.keysName+' · '+recipe.bassName+' · '+recipe.leadName+' · percussion and ambient harmony'
}));

const note=(pitch,beat,length,velocity)=>({pitch,beat,length,velocity});

export function arrangeTemplate(recipe,name,take=0){
  const tracks=[
    ['kick','Kick',.55],['snare','Snare / rim',.31],['hat','Shaker / hat',.17],
    ['bass',recipe.bassName,.34],['keys',recipe.keysName,.28],['lead',recipe.leadName,.23],['pad','Atmosphere',.19]
  ].map(([id,name,gain])=>({id,name,instrument:id,gain,pan:0,muted:false,solo:false,cutoff:18000,delay:0,notes:[]}));
  const patterns=[],playlist=[];
  let bars=0;
  const tonic=48+(take?3*take:0);
  for(const [i,[label,role,length]] of recipe.sections.entries()){
    const id='section-'+i, lanes=new Map(tracks.map(t=>[t.id,[]]));
    const closing=role==='outro', open=role==='intro', breakaway=role==='bridge';
    const big=role==='hook'||role==='final';
    for(let bar=0;bar<4;bar++){
      const chord=recipe.chords[(bar+(breakaway?2:0)+(take?take:0))%4];
      const at=bar*4;
      const drum=(instrument,steps,velocity)=>lanes.get(instrument).push(...steps.map((step,n)=>
        note(48,at+step/4,.19,velocity*(n%2?.68:1))));
      if(!open&&!closing&&(role!=='bridge'||bar>1)){
        drum('kick',recipe.quiet?recipe.kick.slice(0,1):recipe.kick,recipe.quiet?.49:.87);
        drum('snare',recipe.snare,recipe.quiet?.25:.69);
        drum('hat',recipe.hat,recipe.quiet?.21:.49);
      }
      if(!open&&!closing)recipe.bass.forEach((step,n)=>lanes.get('bass').push(note(
        tonic-12+chord[n%4===2?2:0]-(chord[0]>6?12:0),at+step/4,.21+(n%3===0?.12:0),.75)));
      const harmony=root=>chord.map((interval,n)=>note(tonic+interval,at+root+n*.017,
        recipe.offbeat?.29:root>0?1.1:2.8,n===0?.60:.44));
      for(const beat of recipe.offbeat?[.5,1.5,2.5,3.5]:[0])lanes.get('keys').push(...harmony(beat));
      if(big||open||closing||recipe.quiet)lanes.get('pad').push(...chord.slice(0,3).map(interval=>
        note(tonic+interval-12,at,3.85,.47)));
      if(!open||bar===3){
        const starts=closing?[0,2]:big?[0,.75,1.5,2.5,3.25]:recipe.quiet?[.25,2]:[.5,1.25,2.75];
        starts.forEach((beat,n)=>lanes.get('lead').push(note(tonic+12+chord[(n+(bar%2?2:1)+(role==='final'?1:0))%4],
          at+beat,closing?.57:recipe.quiet?.67:n%2?.25:.43,big?.76:.52)));
      }
    }
    patterns.push({id,name:label,bars:4,tracks:tracks.map(t=>({track_id:t.id,notes:lanes.get(t.id)}))});
    playlist.push({id:'placement-'+i,pattern_id:id,bar:bars,repeat:length/4,transpose:0,velocity:closing?.7:1});
    bars+=length;
  }
  return {version:2,name,tempo:recipe.tempo,bars,swing:recipe.swing,tracks,patterns,playlist};
}
