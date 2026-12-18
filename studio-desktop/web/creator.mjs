import {activeTake,readProject} from './project.mjs';
import {blankStage3D,defaultCamera3D,newObject3D,objectLimit3D} from './stage3d-project.mjs';

const script=['Write the scene','Plan','script'];
const cast=['Create and dress the cast','Rig','cast'];
const scene=['Build the environment','Set','environment'];
const camera=['Compose and light shots','Camera','camera'];
const dialogue=['Record and align dialogue','Voice','sound'];
const score=['Compose the score','Music','score'];
const edit=['Assemble the edit','Sequence','edit'];
const titles=['Add titles','Finish','titles'];
const model=['Model the subject','3D','model'];
const review=['Review frames and export','Queue','review'];

export const creatorObjectives={
  animation:{label:'Animated movie or series',prompt:'Build a story around a cast.',steps:[script,cast,scene,camera,dialogue,edit,review]},
  character:{label:'Original character',prompt:'Design a character you can reuse.',steps:[cast,['Model character geometry','3D','model'],['Edit layers and wardrobe','Artwork','wardrobe'],camera]},
  environment:{label:'Scene or environment',prompt:'Build a place for a story or performance.',steps:[scene,model,camera,review]},
  musicVideo:{label:'Music video',prompt:'Plan pictures around a performance or track.',steps:[score,cast,scene,camera,edit,review]},
  commercial:{label:'Commercial',prompt:'Show a product through a series of shots.',steps:[['Create a product','3D','product'],camera,titles,score,edit,review]},
  documentary:{label:'Documentary',prompt:'Turn an observation or evidence into a story.',steps:[['Develop the outline and sources','Plan','documentary'],scene,camera,dialogue,titles,edit,review]},
  effects:{label:'Visual effects',prompt:'Stage and time a visual effect.',steps:[model,['Place lights, motion and effects','3D','effects'],camera,review]},
  audio:{label:'Audio and music',prompt:'Work on the recording, composition or mix.',steps:[score,dialogue,['Shape the sound','Voice FX','mix'],edit,review]}
};

export function validateCreator(brief){
  if(brief===undefined)return;
  if(!brief||typeof brief!=='object'||Array.isArray(brief)||!Object.prototype.hasOwnProperty.call(creatorObjectives,brief.objective)||
     typeof brief.intent!=='string'||brief.intent.length>600)throw new Error('The production brief is invalid.');
}

export function creatorEvidence(project,sequence){
  const cast=project.actors.filter(actor=>!actor.voiceOnly);
  return {
    script:project.planning?.script?.trim()?'Screenplay saved in project':'Add your screenplay',
    cast:cast.length?cast.length+' cast members':'Add original character artwork',
    wardrobe:'Review costume and accessories in the artwork layers',
    environment:project.measuredSet||(!project.emptyStage&&project.ground)?'Set in scene':'Build or open an editable set',
    model:(project.stage3d?.objects.length??0)+' editable stage objects',
    product:'Build a configurable table lamp or model your own product',
    camera:project.shots.length+' camera '+(project.shots.length===1?'shot':'shots'),
    sound:project.lines.filter(line=>activeTake(line)).length+' recorded lines',
    score:project.music?'Score is enabled':'Write a score or import audio',
    edit:sequence.clips.length+' scenes in the current cut',
    titles:(project.titles?.length??0)+' titles in this scene',
    documentary:project.productionPack?.documentary?'Documentary plan saved':'Add a topic and original material',
    effects:'Add stage effects and time them on the scene',
    mix:'Edit individual takes and listen to the mix',
    review:'Inspect playback, framing and audio before delivery'
  };
}

// A bounded, inspectable command surface. Studio decides which local operation
// can honor the request. Unsupported requests never mutate the project.
export function interpretCreator(input){
  const value=input.trim().toLowerCase().replace(/[.!?]+$/,'').replace(/\s+/g,' ');
  if(/^(?:please )?(?:build|create|make|generate)(?: me)? (?:a |an )?(?:furnished )?(?:interior|room|indoor set)$/.test(value))
    return {operation:'set',choice:'interior',label:'Build an editable furnished interior'};
  if(/^(?:please )?(?:build|create|make|generate)(?: me)? (?:a |an )?(?:open )?park$/.test(value))
    return {operation:'set',choice:'park',label:'Build an editable park surface'};
  if(/^(?:please )?(?:build|create|make|generate)(?: me)? (?:a |an )?(?:open )?(?:road|street)$/.test(value))
    return {operation:'set',choice:'street',label:'Build an editable road surface'};
  if(/^(?:please )?(?:draft|build|plan|stage) (?:the |my )?(?:screenplay|script)(?: scene)?$/.test(value))
    return {operation:'screenplay',label:'Draft camera coverage and timing from the screenplay'};
  if(/^(?:please )?(?:generate|record|align) (?:the |my )?dialogue$/.test(value))
    return {operation:'dialogue',label:'Generate scratch voices and align them to mouth cues'};
  if(/^(?:please )?(?:build|create|make)(?: me)? (?:a |an )?(?:table |desk )?lamp$/.test(value))
    return {operation:'product',label:'Configure a table lamp and its camera coverage'};
  throw new Error('This request has no mapped local action. Choose a suggested action or open the relevant editor.');
}

export function productDraft(project,{name,height,color,seconds,id}){
  if(typeof name!=='string'||!name.trim()||name.trim().length>55||!Number.isFinite(height)||height<.75||height>3||
    !/^#[\da-f]{6}$/i.test(color)||!Number.isInteger(seconds)||seconds<15||seconds>30)
    throw new Error('Enter a product name, height from 0.75 to 3 m and length from 15 to 30 seconds.');
  if(project.actors.length||project.lines.length||project.storyboard?.blocks.length||
    project.measuredSet||project.ground||!project.emptyStage||
    project.stage3d?.objects.length||project.shots.length!==1||project.timelineEdited||
    project.titles?.length||project.captions?.length||project.scoreClips?.length)
    throw new Error('Start with an empty scene to create the product and its camera coverage.');
  const title=name.trim();
  const part=(label,bottom,width,extent,finish,metallic=0,roughness=.32)=>
    ({...newObject3D('cylinder',id(),label),x:0,y:bottom*height,z:0,width:Math.max(.05,width*height),
      depth:Math.max(.05,width*height),height:Math.max(.05,extent*height),color:finish,metallic,roughness});
  const pieces=[
    part('Weighted base',0,.49,.09,'#2d3537',.35),
    part('Base trim',.09,.46,.055,'#c19868',.72),
    part('Stem',.144,.06,.57,'#ba986e',.68),
    part('Shade collar',.66,.17,.105,'#363d43',.38),
    part('Shade lower rim',.73,.62,.06,'#d2b68c',.58),
    part('Enamel shade',.77,.60,.19,color,.38,.27),
    part('Shade cap',.93,.53,.07,color,.38,.31)
  ];
  if(pieces.length>objectLimit3D)throw new Error('The product exceeds the stage object limit.');
  const cut=(label,start,azimuth,elevation,distance,targetY,focal,move='locked')=>
    ({id:id(),name:label,start,focal,target:'both',move,moveAmount:14,camera3d:{
      ...defaultCamera3D,azimuth,elevation,distance:Math.max(1,distance*height),
      targetY:targetY*height
    }});
  const second=Math.round(seconds*.36),third=Math.round(seconds*.66);
  return readProject({...project,title,scene:'Product study',duration:seconds,stage3d:{
    ...blankStage3D(),objects:pieces,floor:'#242a32',sky:'#161c29',light:95,shadows:true,floorGrid:false},
    use3D:true,shots:[
      cut('Product reveal',0,32,16,3.9,.53,63,'push'),
      cut('Material detail',second,-32,26,2.8,.78,81,'push'),
      cut('Closing portrait',third,17,10,3.65,.53,62,'left')
    ],titles:[{id:id(),text:title,detail:'',start:third+1,duration:Math.min(4,seconds-third-1)}]});
}
