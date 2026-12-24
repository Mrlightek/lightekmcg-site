// Authored starter material for the local production engine. Portraits are
// existing Studio artwork. Stories, coverage, timing and scores are original.
export const starterRecipes=[
  {key:'harbour-light',revision:1,episodic:true,objective:'animation',format:'Episodic series',title:'Harbour Light',duration:30,range:'30–60 s episode draft',
   summary:'Two neighbours have one night to decide who will keep the harbour beacon running.',
   world:'interior',seed:21,where:'Harbour office',color:'#ffd0a0',bpm:80,
   credits:'An original Lightek Studio starter',
   cast:[['mara','Mara','nia',.38],['ellis','Ellis','carter',.61]],
   scenes:[
     ['The handover',[
       ['The office at closing',0,35,'both','hold','The harbour office is about to close.','The harbour beacon went dark at 6:14.'],
       ['Mara stays',7,53,'mara','push','Mara sets the old schedule aside.','Mara: I can take the first watch.']
     ]],
     ['The decision',[
       ['Ellis listens',15,58,'ellis','hold','Ellis looks up from the radio.','Ellis: Then I’ll take the second.'],
       ['A shared watch',20,35,'both','pull','They agree to stay until dawn.','The beacon would be lit by hand.']
     ]]
   ],notes:[57,64,67,64,55,62,65,62,53,60,64,60,55,62,67,71]},
  {key:'last-mile',revision:1,objective:'animation',format:'Feature film',title:'The Last Mile',duration:38,range:'38–60 s opening act draft',
   summary:'A road closure divides two travellers before they agree on a way home.',
   world:'street',seed:111,where:'The old road',color:'#c0dbff',bpm:62,
   credits:'An original Lightek Studio starter',
   cast:[['imani','Imani','nia',.35],['andre','Andre','carter',.63]],
   scenes:[
     ['Set-up',[
       ['The road disappears',0,35,'both','left','The main road is closed.','The bridge was gone by morning.'],
       ['A different route',9,43,'imani','hold','Imani remembers the footpath.','There was still a path over the ridge.']
     ]],
     ['Inciting choice',[
       ['Andre decides',18,65,'andre','push','Andre gives up waiting for the bus.','Andre: How long if we walk?'],
       ['Toward the ridge',27,36,'both','pull','They agree to take the path.','The last mile starts here.']
     ]]
   ],notes:[45,52,57,59,48,55,60,62,43,50,55,57,45,52,57,64]},
  {key:'look-up',revision:1,objective:'animation',format:'Animated short',title:'Look Up',duration:20,range:'20–30 s short',
   summary:'A solitary lunch break turns into a moment of wonder.',
   world:'park',seed:14,where:'The hill at noon',color:'#ffdfb9',bpm:98,
   credits:'An original Lightek Studio starter',
   cast:[['noor','Noor','nia',.48]],
   scenes:[
     ['One quiet moment',[
       ['A place to pause',0,35,'both','hold','Noor takes her usual lunch break.','Every day, the same hill.'],
       ['Something overhead',6,57,'noor','push','A shadow passes. Noor looks up.','This time, she looked up.'],
       ['The sky opens',11,36,'both','pull','The sound and view open up.','She stayed until the light changed.']
     ]]
   ],notes:[60,67,72,76,62,69,74,77,64,71,76,79,65,72,77,84]}
];

starterRecipes.push(
  {key:'night-frequency',revision:1,objective:'audio',format:'Soundtrack session',title:'Night Frequency',duration:16,
   range:'16 s editable cue',summary:'A slow synth pulse with a soft drum pattern for a night exterior.',
   contents:'Keys · bass · drum pattern · mixer',bpm:75,notes:[48,55,60,55,46,53,58,53,43,50,55,50,46,53,58,62]},
  {key:'lantern-workshop',revision:1,objective:'environment',format:'Interior set',title:'Lantern Workshop',duration:12,
   range:'12 s camera walkthrough',summary:'A furnished workshop with a warm key light, editable furniture and two camera angles.',
   contents:'Measured interior · furniture · lighting · camera',world:'interior',seed:94,color:'#ffd3a5'}
);
