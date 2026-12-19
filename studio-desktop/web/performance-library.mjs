// One shared motion vocabulary on the native articulated rig contract.
// Translations are authored in reference human canvas pixels, retargeted by
// canvas height when a portable motion is installed.
const key=(duration,loop,tracks)=>({duration,loop,tracks});
const R=(...v)=>({rotate:v}),T=(...v)=>({translate:v}),S=(...v)=>({scale:v}),F=(...v)=>({shape:v});
const hold=(duration,amount=1)=>[[0,0],[duration*.2,amount],[duration*.78,amount],[duration,0]];
const face=(duration,brow,eye,shape,tilt=0)=>key(duration,false,{
 brow_l:{translate:hold(duration,brow).map(([t,v])=>[t,0,v])},
 brow_r:{translate:hold(duration,brow).map(([t,v])=>[t,0,v])},
 eye_l:S(...hold(duration).map(([t,v])=>[t,1,1+(eye-1)*v])),
 eye_r:S(...hold(duration).map(([t,v])=>[t,1,1+(eye-1)*v])),
 mouth:F([0,0],[duration*.13,shape],[duration*.86,shape],[duration,0]),
 head:{rotate:hold(duration,tilt),morph:hold(duration,shape===1?.8:shape===2?-.65:shape===3?-.18:0)}
});
export const facialMotions={
 smile:face(2.4,-2,.84,1,-1.7),
 worry:face(2.5,-4,.87,2,2),
 surprise:face(1.7,-9,1.45,3,-3.5),
 anger:key(2.5,false,{...face(2.5,3,.72,2,2).tracks,brow_l:{rotate:hold(2.5,-13),translate:[[0,0,0],[.5,0,4],[2,0,4],[2.5,0,0]]},brow_r:{rotate:hold(2.5,13),translate:[[0,0,0],[.5,0,4],[2,0,4],[2.5,0,0]]}}),
 laugh:key(2.4,false,{...face(2.4,-3,.56,1,-4).tracks,mouth:F([0,0],[.23,1],[.42,3],[.65,1],[.83,3],[1.1,1],[1.35,3],[1.62,1],[2.1,1],[2.4,0]),body:T([0,0,0],[.4,0,-3],[.65,0,0],[.9,0,-4],[1.2,0,0],[1.5,0,-3],[2.4,0,0])}),
 thinking:key(3,false,{...face(3,-1,.83,0,5).tracks,brow_l:{rotate:hold(3,-9),translate:[[0,0,0],[.6,0,-8],[2.2,0,-8],[3,0,0]]}}),
 wink:key(.8,false,{eye_l:S([0,1,1],[.22,1,.04],[.45,1,.04],[.8,1,1]),brow_l:T([0,0,0],[.3,0,-3],[.8,0,0]),mouth:F([0,0],[.2,1],[.65,1],[.8,0])})
};
export const bodyMotions={
 wave:key(2.8,false,{arm_l:R([0,0],[.55,-64],[2.1,-64],[2.8,0]),forearm_l:R([0,0],[.55,-74],[2.1,-74],[2.8,0]),hand_l:R([0,0],[.6,-12],[.9,18],[1.2,-12],[1.5,18],[1.8,-12],[2.1,0],[2.8,0]),head:R([0,0],[.6,-2],[2.1,-2],[2.8,0])}),
 run:key(.8,true,{body:T([0,0,0],[.2,0,-21],[.4,0,0],[.6,0,-21],[.8,0,0]),head:R([0,-4],[.4,-6],[.8,-4]),thigh_l:R([0,-36],[.4,35],[.8,-36]),thigh_r:R([0,35],[.4,-36],[.8,35]),shin_l:R([0,18],[.2,-42],[.4,-10],[.8,18]),shin_r:R([0,-10],[.4,18],[.6,-42],[.8,-10]),arm_l:R([0,30],[.4,-35],[.8,30]),arm_r:R([0,-35],[.4,30],[.8,-35]),forearm_l:R([0,-47],[.8,-47]),forearm_r:R([0,47],[.8,47])}),
 dance:key(1.6,true,{body:{translate:[[0,-10,0],[.4,0,-13],[.8,10,0],[1.2,0,-13],[1.6,-10,0]],rotate:[[0,-2],[.8,2],[1.6,-2]]},head:R([0,2],[.8,-2],[1.6,2]),arm_l:R([0,-32],[.8,-48],[1.6,-32]),arm_r:R([0,48],[.8,32],[1.6,48]),forearm_l:R([0,-29],[.4,-44],[.8,-29],[1.2,-44],[1.6,-29]),forearm_r:R([0,44],[.4,29],[.8,44],[1.2,29],[1.6,44]),thigh_l:R([0,-10],[.8,12],[1.6,-10]),thigh_r:R([0,12],[.8,-10],[1.6,12]),shin_l:R([0,0],[.4,-15],[.8,0],[1.6,0]),shin_r:R([0,0],[.8,0],[1.2,-15],[1.6,0]),skirt:R([0,-2],[.8,2],[1.6,-2])}),
 reach:key(2.2,false,{arm_l:R([0,0],[.65,-70],[1.6,-70],[2.2,0]),forearm_l:R([0,0],[.65,-22],[1.6,-22],[2.2,0]),head:R([0,0],[.65,-3],[1.6,-3],[2.2,0])}),
 shrug:key(1.7,false,{arm_l:R([0,0],[.5,-25],[1.2,-25],[1.7,0]),arm_r:R([0,0],[.5,25],[1.2,25],[1.7,0]),forearm_l:R([0,0],[.5,-54],[1.2,-54],[1.7,0]),forearm_r:R([0,0],[.5,54],[1.2,54],[1.7,0]),head:T([0,0,0],[.5,0,4],[1.2,0,4],[1.7,0,0])}),
 guard:key(2,true,{arm_l:R([0,-21],[1,-24],[2,-21]),arm_r:R([0,21],[1,24],[2,21]),forearm_l:R([0,-91],[1,-89],[2,-91]),forearm_r:R([0,91],[1,89],[2,91]),body:T([0,0,0],[1,0,4],[2,0,0]),head:R([0,-2],[1,2],[2,-2])}),
 strike:key(1.15,false,{arm_l:R([0,-24],[.3,-45],[.52,-92],[.67,-92],[1.15,-24]),forearm_l:R([0,-70],[.3,-78],[.52,-3],[.67,-3],[1.15,-70]),body:R([0,0],[.3,4],[.52,-5],[1.15,0]),head:R([0,0],[.52,3],[1.15,0])}),
 bow:key(2.4,false,{body:R([0,0],[.8,10],[1.5,10],[2.4,0]),head:R([0,0],[.8,8],[1.5,8],[2.4,0]),arm_l:R([0,0],[.8,8],[1.5,8],[2.4,0])})
};
// Small eye movements precede head movement; asymmetrical brow and lid
// timings avoid every feeling being a symmetrical mask.
const glance=(duration,direction,tilt)=>key(duration,false,{
 eye_l:{gaze:[[0,0],[duration*.13,direction],[duration*.78,direction],[duration,0]]},
 eye_r:{gaze:[[0,0],[duration*.13,direction],[duration*.78,direction],[duration,0]]},
 head:R([0,0],[duration*.23,tilt],[duration*.7,tilt],[duration,0])
});
export const subtleFaceMotions={
 glance_left:glance(2.2,1,-3),glance_right:glance(2.2,2,3),look_down:glance(2.6,3,4),
 tenderness:key(3.5,false,{...face(3.5,-1.8,.86,1,-2).tracks,eye_l:{gaze:[[0,0],[.5,3],[2.8,3],[3.5,0]],scale:[[0,1,1],[.6,1,.82],[2.7,1,.88],[3.5,1,1]]},eye_r:{gaze:[[0,0],[.5,3],[2.8,3],[3.5,0]],scale:[[0,1,1],[.6,1,.84],[2.7,1,.91],[3.5,1,1]]}}),
 unease:key(4,false,{head:{rotate:[[0,0],[.9,1.8],[2.6,-.9],[4,0]],morph:[[0,0],[.7,-.9],[3.4,-.85],[4,0]]},brow_l:{rotate:[[0,0],[.6,7],[2.8,5],[4,0]],translate:[[0,0,0],[.7,0,-5],[3.2,0,-4],[4,0,0]]},brow_r:{translate:[[0,0,0],[1,0,-2],[2.6,0,-3],[4,0,0]]},eye_l:{gaze:[[0,0],[.45,3],[1.5,3],[1.8,1],[3.2,0]],scale:[[0,1,1],[.9,1,.94],[3.3,1,.86],[4,1,1]]},eye_r:{gaze:[[0,0],[.45,3],[1.5,3],[1.8,1],[3.2,0]],scale:[[0,1,1],[.9,1,.94],[3.3,1,.89],[4,1,1]]},mouth:F([0,0],[.9,6],[2.8,6],[4,0])})
};
export const humanMotionLibrary={...bodyMotions,...facialMotions,...subtleFaceMotions};
export const motionLabels={idle:'Breathing',blink:'Blink',nod:'Nod',listen:'Listen',gesture:'Talk with hands',concern:'Concerned posture',walk:'Walk cycle',wave:'Wave',run:'Run cycle',dance:'Rhythmic two-step',reach:'Reach',shrug:'Shrug',guard:'Guard stance',strike:'Arm strike',bow:'Bow',smile:'Smile',worry:'Worried expression',surprise:'Surprise',anger:'Anger',laugh:'Laugh',thinking:'Thinking',wink:'Wink',glance_left:'Glance left',glance_right:'Glance right',look_down:'Look down',tenderness:'Tender smile',unease:'Quiet unease'};
export const mouthShapes=['neutral','smile','frown','open','rounded','teeth','pressed'];
