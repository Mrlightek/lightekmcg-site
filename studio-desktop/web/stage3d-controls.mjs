import {blockingCheck,gripDefaults,gripNames,lensKits} from './stage3d-cinema.mjs';
import {motionNames,powerNames,worldNames} from './stage3d-motion.mjs';
import {defaultCamera3D} from './stage3d-project.mjs';

export const typeDefaults={ink:'#faf3d8',font:'sans-serif',align:'center',size:106,weight:700,leading:1.05,tracking:0,italic:false};
export const atmosphereDefaults={density:0,color:'#aebbd0'};
export const precipitationDefaults={kind:'none',amount:50,wind:0};
export const stormDefaults={strength:0,start:0,interval:7};

export function extendedStageControls(ui,stage,shot) {
  const {field,select,button,heading,picker,check,escapeHTML}=ui;
  const a={...atmosphereDefaults,...stage.atmosphere},s={...stormDefaults,...stage.storm};
  const p={...precipitationDefaults,...stage.precipitation};
  const target=[['','Choose performer'],...stage.objects.map(o=>[o.id,o.name])];
  const selected=key=>stage.objects.find(o=>o.id===stage[key]);
  return heading('Lighting and atmosphere',
    field('Key azimuth (°)','3d-stage-keyAzimuth',stage.keyAzimuth??-50,-180,180,1)+
    field('Skin rim (%)','3d-stage-rimGain',stage.rimGain??0,0,100,1)+
    select('Backdrop','3d-stage-backdrop',[['plain','Solid sky'],['coast','Coastal veranda']],stage.backdrop??'plain')+
    check('Floor guides','3d-stage-floorGrid',stage.floorGrid!==false)+
    check('Cast shadows','3d-stage-shadows',stage.shadows)+
    select('Gobo','3d-stage-gobo',[['none','Open beam'],['window','Window grid'],['blinds','Blinds'],['foliage','Foliage'],...(stage.goboImage?[['image','Custom image']]:[])],stage.gobo??'none')+
    button('Load gobo image','data-action="3d-gobo-file"')+
    (stage.gobo==='image'?field('Gobo projection width (m)','3d-stage-goboScale',stage.goboScale??4,.2,12,.1)+
      field('Gobo rotation (°)','3d-stage-goboRotation',stage.goboRotation??0,-180,180,1):'')+
    '<div class="group">'+field('Bloom (%)','3d-stage-bloom',stage.bloom??0,0,100,1)+
    field('Lens streak (%)','3d-stage-streak',stage.streak??0,0,100,1)+
    field('Volume density (%)','3d-atmosphere-density',a.density,0,100,1)+picker('Volume tint','3d-atmosphere-color',a.color)+
    field('Storm intensity (%)','3d-storm-strength',s.strength,0,100,1)+
    field('First lightning (s)','3d-storm-start',s.start,0,ui.duration-1/24,1/24)+
    field('Lightning interval (s)','3d-storm-interval',s.interval,2,30,.25)+'</div>'+
    select('Volume precipitation','3d-precip-kind',[['none','None'],['rain','Rain'],['snow','Snow']],p.kind)+
    (p.kind!=='none'?'<div class="group">'+field('Precipitation amount (%)','3d-precip-amount',p.amount,0,100,1)+
      field('Precipitation wind (%)','3d-precip-wind',p.wind,-100,100,1)+
      field('Surface accumulation (%)','3d-precip-accumulation',p.accumulation??0,0,100,1)+'</div>':''))+

    heading('Creator Workshop','<div class="actions">'+Object.entries(worldNames).map(([key,label])=>
      button('Build '+label,'data-action="3d-world-'+key+'"')).join('')+'</div>')+
    heading('Group blocking and continuity',
      select('First performer','3d-stage-axisFirst',target,stage.axisFirst??'')+
      select('Second performer','3d-stage-axisSecond',target,stage.axisSecond??'')+
      select('Reference side','3d-stage-axisSide',[[1,'A'],[-1,'B']],stage.axisSide??1)+
      field('Performer spacing (m)','3d-stage-spacing',stage.spacing??1.25,.3,5,.05)+
      '<p>'+escapeHTML(blockingCheck(stage,selected('axisFirst'),selected('axisSecond'),shot.camera3d??defaultCamera3D,shot))+'</p>'+
      '<div class="actions">'+[['line','Line'],['arc','Arc'],['stagger','Stagger']].map(([form,label])=>
        button(label+' formation','data-action="3d-group-'+form+'"')).join('')+
      button('Face performers toward each other','data-action="3d-eyelines"')+
      button('Export six-angle dailies','data-action="3d-dailies"')+'</div>');
}

export function extendedObjectControls(ui,object,stage) {
  const {field,select,button,heading,picker,check}=ui;
  const motion=object.motion, power=object.power;
  return heading('Stage role',check('Performer','3d-object-performer',object.performer??!!object.rig)+
    check('Collision solid','3d-object-collider',object.collider)+
    (object.kind==='mesh'&&object.collider?select('Collision shape','3d-object-colliderShape',
      [['bounds','Box bounds'],['mesh','Static triangle mesh']],object.colliderShape??'bounds'):'') )+
    heading('Surface and maps',
      select('Shading model','3d-object-shading',[['standard','PBR'],['skin','Skin'],['hair','Hair']],object.shading??'standard')+
      '<div class="actions">'+[['baseMap','Base color'],['surfaceMap','Roughness and metalness'],['normalMap','Normal']].map(([key,label])=>
        button(label+' map','data-action="3d-map-'+key+'"')+
        (object[key]?button('Clear '+label+' map','data-action="3d-unmap-'+key+'"'):'')).join('')+'</div>')+
    (object.kind==='sign'?typeControls(ui,object):'')+(object.rig?rigControls(ui,object):'')+
    heading('Blocking keys','<p>'+String(object.blocking?.length??0)+' transform keys</p><div class="actions">'+
      button('Key placement at playhead','data-action="3d-block-key"')+
      (object.blocking?.length?button('Clear placement keys','data-action="3d-block-clear"'):'')+'</div>')+
    heading('Stage motion',
      '<div class="actions">'+Object.entries(motionNames).map(([key,label])=>button(label+' with collisions','data-action="3d-motion-'+key+'"')).join('')+
      (motion?button('Clear stage motion','data-action="3d-motion-clear"'):'')+'</div>'+
      (motion?'<div class="group">'+field('Motion start (s)','3d-motion-start',motion.start,0,ui.duration-1/24,1/24)+
        field('Velocity X (m/s)','3d-motion-vx',motion.vx,-10,10,.1)+field('Velocity Z (m/s)','3d-motion-vz',motion.vz,-10,10,.1)+
        field('Jump speed (m/s)','3d-motion-launch',motion.launch,0,12,.1)+field('Bounce','3d-motion-bounce',motion.bounce,0,.9,.05)+
        field('Floor friction','3d-motion-friction',motion.friction,0,1,.05)+
        field('Motion mass','3d-motion-mass',motion.mass??Math.max(.1,Math.min(500,object.width*object.height*object.depth)),.1,500,.1)+'</div>'+
        check('Glowing trail','3d-motion-trail',motion.trail)+
        select('Motion anchor','3d-constraint-anchor',[['','Free motion'],...stage.objects.filter(o=>o!==object).map(o=>[o.id,o.name])],motion.constraint?.anchor??'')+
        (motion.constraint?select('Constraint','3d-constraint-kind',[['tether','Tether'],['rod','Fixed-length link']],motion.constraint.kind)+
          field('Constraint length (m)','3d-constraint-length',motion.constraint.length,.05,30,.05):''):''))+
    heading('Power effect',select('Power','3d-power-kind',Object.entries(powerNames),power?.kind??'none')+
      (power?.kind&&power.kind!=='none'?picker('Power color','3d-power-color',power.color)+
        '<div class="group">'+field('Power start (s)','3d-power-start',power.start,0,ui.duration-1/24,1/24)+
        field('Power length (s)','3d-power-duration',power.duration,.1,15,.1)+
        field('Power radius or lift (m)','3d-power-radius',power.radius??1.5,.1,8,.1)+
        field('Power speed (m/s)','3d-power-speed',power.speed??3,.1,12,.1)+'</div>'+
        button('Cue power at playhead','data-action="3d-power-cue"'):''));
}

function typeControls({field,select,heading,picker,check},object) {
  const t={...typeDefaults,...object.typography};
  return heading('Typography',
    select('Typeface','3d-type-font',[['sans-serif','Sans serif'],['serif','Serif'],['monospace','Monospace']],t.font)+
    select('Alignment','3d-type-align',[['left','Left'],['center','Center'],['right','Right']],t.align)+
    check('Italic','3d-type-italic',t.italic)+picker('Letter color','3d-type-ink',t.ink)+
    '<div class="group">'+field('Type size','3d-type-size',t.size,16,170,1)+field('Weight','3d-type-weight',t.weight,100,900,100)+
    field('Tracking','3d-type-tracking',t.tracking,-5,28,1)+field('Line spacing','3d-type-leading',t.leading,.65,2,.05)+'</div>'+
    '<p>Use a vertical bar in the lettering to start a new line.</p>');
}

function rigControls({field,select,heading,duration,button},object) {
  const {rig}=object;
  const joints=[...new Set(rig.skins.flatMap(skin=>skin.joints))];
  const joint=object.pose?.joint??joints[0];
  const live=rig.hairDynamics,lock=live?.locks.find(l=>l.mid===joint||l.tip===joint)??live?.locks[0];
  return heading('Character performance',
    select('Animation clip','3d-object-clip',[[-1,'Bind pose'],...rig.clips.map((clip,i)=>[i,clip.name])],object.clip??-1)+
    '<div class="group">'+field('Clip start (s)','3d-object-clipStart',object.clipStart??0,0,duration-1/24,1/24)+
    field('Clip playback rate','3d-object-clipRate',object.clipRate??1,.1,3,.05)+'</div>'+
    (joints.length?select('Pose joint','3d-pose-joint',joints.map(i=>[i,rig.nodes[i].name]),joint)+
      field('Joint yaw (°)','3d-pose-yaw',object.jointYaws?.[joint]??0,-180,180,1)+
      field('Joint roll (°)','3d-pose-turn',object.jointRolls?.[joint]??object.pose?.turn??0,-180,180,1)+
      button('Reset joint offsets','data-action="3d-joints-clear"'):'')+
    rig.materials.map((m,i)=>select(m.name??'Material '+(i+1),'3d-shading-'+i,
      [['default',m.traceUnlit?'Baked color':'Use object shader'],['standard','PBR'],['skin','Skin'],['hair','Hair']],object.materialStyles?.[i]??'default')).join(''))+
    (live?heading('Hair render detail',
      select('Viewport groom','3d-object-hairPreview',[['guide','Editable guides'],['detail','Dense preview'],['cinematic','Cinematic strands']],object.hairPreview??'guide')+
      select('Native render groom','3d-object-hairFinal',[['guide','Editable guides'],['detail','Dense preview'],['cinematic','Cinematic strands']],object.hairFinal??'cinematic')):'')+
    (lock?heading('Live hair dynamics',
      select('Groom lock','3d-hair-select',live.locks.map(l=>[l.mid,rig.nodes[l.mid].name]),lock.mid)+
      field('Bend stiffness','3d-hair-stiffness-'+lock.mid,lock.stiffness,10,100,1)+
      field('Damping','3d-hair-damping-'+lock.mid,lock.damping,2,24,.5)+
      field('Inertial response','3d-hair-inertia-'+lock.mid,lock.inertia,0,20,.25)): '');
}

export function gripControls({field,select},camera,objects=[]) {
  const c={...gripDefaults,...camera};
  return select('Optical lens kit','3d-camera-lensKit',[['','Custom'],...Object.entries(lensKits).map(([key,kit])=>[key,kit[0]])],camera.lensKit??'')+
    select('Focus tracking target','3d-camera-focusObject',[['','Manual rack'],...objects.map(object=>[object.id,object.name])],camera.focusObject??'')+
    select('Aperture blades','3d-camera-blades',[[0,'Round'],...Array.from({length:14},(_,i)=>[i+3,String(i+3)])],camera.blades??0)+
    select('Depth range','3d-camera-precisionDepth',[[0,'Full scene'],[1,'Long lens detail']],camera.precisionDepth??0)+
    select('Camera rig','3d-camera-grip',Object.entries(gripNames),c.grip)+
    '<div class="group">'+(c.grip!=='orbit'?field('Rig travel X (m)','3d-camera-travelX',c.travelX,-12,12,.1)+
      (c.grip!=='rail'?field('Rig travel Y (m)','3d-camera-travelY',c.travelY,-12,12,.1):'')+
      field('Rig travel Z (m)','3d-camera-travelZ',c.travelZ,-12,12,.1)+
      field('Rig inertia','3d-camera-inertia',c.inertia,.3,3,.1):'')+
    (c.grip==='crane'?field('Boom pitch (°)','3d-camera-boom',c.boom,-40,60,1)+field('Turret swing (°)','3d-camera-swing',c.swing,-100,100,1):'')+
    (c.grip==='steadicam'?field('Weight shift (m)','3d-camera-sway',c.sway,0,.5,.005):'')+
    field('Camera roll (°)','3d-camera-roll',c.roll,-45,45,1)+
    field('Aperture (f-stop)','3d-camera-aperture',camera.aperture??32,.7,32,.1)+
    field('Focus at cut in (m)','3d-camera-focusNear',c.focusNear,.2,55,.1)+
    field('Focus at cut out (m)','3d-camera-focusFar',c.focusFar,.2,55,.1)+'</div>';
}
