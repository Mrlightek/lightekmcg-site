// Authored instrumental themes and harmony for the W8 review sessions.
// Each melody item contains a beat, MIDI pitch and note length.
const originals=[
  {
    title:'Porch Light Cipher',genre:'Hip-hop & Rap',style:'rap',tempo:90,artist:'Malik Ember',
    labels:['Streetlights','First cipher','Porch hook','Second cipher','Hook response','Half-lit bridge','Last cipher','Cut to black'],
    chords:[[50,53,57,60],[46,50,53,57],[41,48,52,57],[45,52,55,61]],
    melody:[
      [[.5,69,.42],[1.5,72,.18],[1.75,69,.21],[3,65,.51]],
      [[.25,65,.29],[1,62,.44],[2.5,65,.45],[3.25,69,.57]],
      [[.5,67,.31],[1.5,69,.38],[2.75,72,.91]],
      [[0,73,.33],[1.75,69,.32],[3,67,.21],[3.5,64,.24]]
    ],
    keys:[0,2.5], bass:[0,.75,2.25,3.5], drums:'snare',
    pan:{keys:-.38,lead:.18,pad:.35,hat:.22}, cutoff:2100, profile:'Spare, swung drums and a dusty descending keys motif.'
  },
  {
    title:'Last Band on the Road',genre:'Soca',style:'soca',tempo:118,artist:'Zaria Saint-Clair',
    labels:['Flag up','Road march','Raise the banner','Drum circle','Band return','Last lap','Walk home'],
    chords:[[52,55,59,62],[48,52,55,59],[43,50,55,59],[50,54,57,62]],
    melody:[
      [[0,71,.39],[.75,74,.42],[1.5,76,.24],[2.5,79,.44],[3.5,76,.26]],
      [[.25,76,.42],[1,74,.31],[1.75,71,.22],[2.5,72,.62]],
      [[0,74,.49],[1,79,.47],[1.75,81,.39],[2.5,79,.25],[3,74,.45]],
      [[.5,73,.26],[1.25,74,.23],[2,78,.27],[2.75,81,.48],[3.5,78,.25]]
    ],
    keys:[.5,1.5,2.5,3.5], bass:[0,.75,1.5,2.25,3.5], drums:'snare',
    pan:{keys:-.36,lead:.28,pad:-.24,hat:.48}, cutoff:4100, profile:'A bright Trinidad road-march hook over offbeat keys and an answered rim pattern.'
  },
  {
    title:'Blue Hour Room Four',genre:'R&B',style:'rnb',tempo:78,artist:'Imani Vale',
    labels:['Hallway','First reply','Blue hour','Second reply','Window chorus','After-hours bridge','Long goodbye','Room tone'],
    chords:[[49,52,56,59,63],[45,49,52,56,59],[47,51,54,57,61],[44,48,54,57,61]],
    melody:[
      [[.25,68,.93],[1.75,71,.39],[2.5,73,1.18]],
      [[0,72,.64],[1,68,.62],[2.75,64,.73]],
      [[.75,66,.56],[1.75,69,.42],[2.5,71,1.24]],
      [[0,69,.67],[1.25,66,.67],[2.5,63,1.08]]
    ],
    keys:[0,2.25], bass:[0,1.5,2.75], drums:'hat',
    pan:{keys:-.33,lead:-.12,pad:.48,hat:.28}, cutoff:1650, profile:'A slow Rhodes-style instrumental with ninth chords, a spacious answer melody and restrained drums.'
  }
];

function arrangeOriginal(score,song){
  score.tempo=song.tempo;
  for(const track of score.tracks){
    track.pan=song.pan[track.id]??0;
    if(track.id==='keys')track.cutoff=song.cutoff;
    if(track.id==='pad')track.gain=.13;
    if(track.id==='lead')track.gain=song.style==='soca'?.31:.25;
  }
  const add=(lane,pitch,beat,length,velocity)=>lane.notes.push({pitch,beat,length,velocity});
  score.patterns.forEach((pattern,index)=>{
    pattern.name=song.labels[index];
    const first=index===0, last=index===score.patterns.length-1, bridge=index===score.patterns.length-3;
    const refrain=index===2||index===4||index===score.patterns.length-2;
    const lanes=Object.fromEntries(pattern.tracks.map(track=>[track.track_id,track]));
    for(const id of ['keys','lead','bass','pad'])lanes[id].notes=[];
    for(let bar=0;bar<4;bar++){
      const start=bar*4;
      const step=(bar+(bridge?2:0))%4;
      const chord=song.chords[step];
      const root=chord[0]-12;
      for(const attack of song.keys)chord.forEach((pitch,voice)=>{
        const offset=attack+voice*.012;
        add(lanes.keys,pitch+(song.style==='soca'&&voice>0?12:0),start+offset,
          Math.min(4-offset-.015,song.style==='soca'?.29:1.5),voice===0?.66:.49);
      });
      if(refrain||first||last||bridge)for(const pitch of chord.slice(1,4))
        add(lanes.pad,pitch+(song.style==='rap'?12:0),start,3.8,last?.29:.48);
      if((!first&&!last)||(bar===3&&!last))song.bass.forEach((beat,n)=>{
        const pitch=n===0?root:n===song.bass.length-1&&bar===3?song.chords[0][0]-13:
          root+(n%3===2?7:0);
        add(lanes.bass,pitch,start+beat,Math.min(3.98-beat,song.style==='rnb'?.68:.34),n===0?.83:.65);
      });
      const motif=song.melody[step];
      if(!first||bar>=2){
        const phrase=(last||bridge)?motif.filter((_,i)=>i%2===0):motif;
        phrase.forEach(([beat,pitch,length],n)=>add(lanes.lead,
          last&&bar===3&&n===phrase.length-1?song.chords[0][0]+12:pitch+(refrain&&bar===2&&n===0?12:0),
          start+beat,length,refrain?.72:bridge?.44:.58));
      }
      if(song.style==='soca'&&refrain&&bar===3)add(lanes.snare,48,start+3.5,.14,.5);
    }
  });
  return score;
}
module.exports={originals,arrangeOriginal};
