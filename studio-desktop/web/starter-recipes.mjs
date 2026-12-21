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
  {key:'kite-for-morning',revision:1,objective:'animation',format:'Vertical animated short',title:'A Kite for Morning',
   duration:24,range:'24 s · 9:16 Reel',summary:'Before the town wakes, Abeni sends a kite up from the windward shore.',
   contents:'Original portrait, moving coast and kite, editable dialogue, captions and score',
   world:'coast',seed:47,where:'Windward shore · first light',color:'#ffc18b',bpm:82,deliveryFrame:'portrait',
   credits:'A Lightek Studio original',performed:true,
   cast:[['abeni','Abeni','abeni',.49]],
   scenes:[
     ['Before the wind',[
       ['Abeni waits',0,49,'abeni','push','Abeni watches the sea while the breeze gathers.',
        'Abeni: My mother used to say the wind knows the way home.',{cast:['abeni'],frameY:-17,moveAmount:8,delivery:'quiet'}],
       ['A stripe of red',6,34,'both','tilt','The kite climbs out of the reeds and into the light.',
        '',{cast:[],frameY:-8,moveAmount:9}]
     ]],
     ['Letting go',[
       ['The string goes slack',12,56,'abeni','pull','Abeni eases her shoulders and raises her eyes.',
        'Abeni: All right, Mama. I am listening.',{cast:['abeni'],frameY:-18,moveAmount:8,delivery:'resolved'}]
     ]]
   ],notes:[52,55,59,64,48,55,60,67,50,57,62,69,47,54,59,66]},
  {key:'last-lantern',revision:1,episodic:true,objective:'animation',format:'Episodic series',title:'The Last Lantern',
   duration:34,range:'34 s pilot scene',summary:'At the edge of a storm, two ferry workers make sure the person coming home can find the pier.',
   contents:'Original cast, night quay, editable dialogue, camera moves and score',
   world:'quay',seed:119,where:'Port Mercy ferry quay',color:'#db9565',bpm:67,
   credits:'Written, staged and scored in Lightek Studio',performed:true,openingDetail:'Port Mercy · Before dawn',
   cast:[['mira','Mira','mira',.35],['jonah','Jonah','jonah',.65]],
   scenes:[
     ['Signal across the bay',[
       ['Port Mercy after the storm',0,29,'both','left','Rain crosses the pier. One lamp is still burning.','Port Mercy · 4:17 AM',
        {cast:[],moveAmount:15,frameY:-3}],
       ['Mira counts the crossings',5,52,'mira','push','Mira watches the water between the boats.',
        'Mira: The last ferry was due an hour ago.',{cast:['mira'],moveAmount:10,frameY:-8,delivery:'concerned'}],
       ['Jonah hears a motor',11,62,'jonah','hold','Jonah looks down the dock, then shakes his head.',
        'Jonah: Leave the light. She is still out there.',{cast:['jonah'],frameY:-7,delivery:'quiet'}]
     ]],
     ['Someone is coming home',[
       ['Mira makes the call',17,65,'mira','push','A distant engine breaks through the rain.',
        'Mira: Then we will be here when she comes.',{cast:['mira'],moveAmount:8,frameY:-9,delivery:'resolved'}],
       ['The light stays on',23,34,'both','pull','They stay by the lamp and listen.',
        '',{cast:['mira','jonah'],moveAmount:11,frameY:-6,lantern:'mira'}]
     ]]
   ],notes:[50,57,60,64,55,62,65,67,48,55,60,64,53,60,65,69],
   alternate:{
     'Mira counts the crossings':['Mira checks the tide','Mira: The rope is gone. The current took it.'],
     'Jonah hears a motor':['Jonah spots the spare line','Jonah: We can tie up on the other side.'],
     'Mira makes the call':['Mira leads the crossing','Mira: Bring the lantern. I will take the rope.']
   }},
  {key:'cobalt-throne',revision:1,objective:'effects',format:'Studio ident',title:'Cobalt Throne',duration:8,
   range:'Orb-to-character reveal',summary:'The approved Lightek opening, with editable orb, chamber, pressure waves, lightning and title.',
   contents:'Original Gatekeeper scene · effect timing · source artwork · approved audio cue',source:'approved-guardian',finish:'strike'},
  {key:'pressure-wave-reveal',revision:1,objective:'effects',format:'Character reveal',title:'Pressure Wave Reveal',duration:8,
   range:'Pulse material variation',summary:'Use the same morph and staged reveal with expanding pressure waves and a new title.',
   contents:'Editable chamber · character · morph · pulse finish · replaceable audio',source:'approved-guardian',finish:'pulse'},
  {key:'cinematic-dread',revision:1,objective:'audio',format:'Acoustic soundtrack session',title:'Cinematic Dread',duration:16,
   range:'16 s editable cue',summary:'A restrained, low-register tension cue using recorded strings, brass and orchestral percussion.',
   contents:'Bowed bass · tuba · orchestral drums · instrument library · mixer',bpm:60,
   notes:[41,41,40,40,38,38,37,37,41,41,40,40,36,36,37,36],
   pattern:{steps:{kick:[0,10],snare:[8],hat:[],clap:[]},bass:[{step:0,pitch:29},{step:6,pitch:29},{step:10,pitch:28}],
     skipBars:[],levels:{kick:.85,snare:.32,hat:.15,clap:.2,bass:.82,keys:.75},
     instruments:{kick:'bass-drum',snare:'snare',hat:'triangle',clap:'claves',bass:'contrabass',keys:'tuba'}}},
  {key:'night-frequency',revision:1,objective:'audio',format:'Soundtrack session',title:'Night Frequency',duration:16,
   range:'16 s editable cue',summary:'A slow synth pulse with a soft drum pattern for a night exterior.',
   contents:'Keys · bass · drum pattern · mixer',bpm:75,notes:[48,55,60,55,46,53,58,53,43,50,55,50,46,53,58,62]},
  {key:'lantern-workshop',revision:1,objective:'environment',format:'Interior set',title:'Lantern Workshop',duration:12,
   range:'12 s camera walkthrough',summary:'A furnished workshop with a warm key light, editable furniture and two camera angles.',
   contents:'Measured interior · furniture · lighting · camera',world:'interior',seed:94,color:'#ffd3a5'}
);
