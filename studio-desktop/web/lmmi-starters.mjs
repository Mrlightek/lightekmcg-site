import {readProject,blankProject,defaultRig} from './project.mjs';
import {emptyPattern} from './score.mjs';
import {timelineFps as fps} from './timeline-edit.mjs';
import {generateSet} from './procedural-set.mjs';
import {neutralLight,standardPractical} from './cinematography.mjs';
import {titleSequence} from './creative-sequences.mjs';
import {starterRecipes} from './starter-recipes.mjs';

export function productionStarters(objective){
  return starterRecipes.filter(recipe=>recipe.objective===objective);
}

export function starterOutputTitle(project){
  const starter=project.productionStarter;
  const episode=starterRecipes.find(recipe=>recipe.key===starter?.key)?.episodic?starter.episode:null;
  return episode?project.title+' · Episode '+episode:project.title;
}

export function composeStarter({pack,episode=1,title,source},id){
  const recipe=starterRecipes.find(item=>item.key===pack);
  if(!recipe)throw new Error('Choose an available production pack.');
  const series=recipe.episodic===true;
  const projectName=title??recipe.title;
  if(typeof projectName!=='string'||!projectName.trim()||projectName.length>100||
     !Number.isInteger(episode)||episode<1||episode>999||(!series&&episode!==1))
    throw new Error('Enter a project name and a valid episode number.');
  if(recipe.source==='approved-guardian')return composeGuardianStarter(recipe,projectName.trim(),source,id);
  if(recipe.objective!=='animation')return composeFocusedStarter(recipe,projectName.trim(),id);
  const sequenceRole=(role,name,duration)=>titleSequence({role,name,detail:role==='opening'&&series?'Episode '+episode:
    role==='closing'?recipe.credits:'',seconds:duration},id);
  const opening=recipe.openingDetail?titleSequence({role:'opening',name:projectName.trim().slice(0,64),
    detail:'Episode '+episode+' · '+recipe.openingDetail,seconds:3},id):sequenceRole('opening',projectName.trim().slice(0,64),3);
  const closing=sequenceRole('closing','End',3);
  const hasSeriesRecap=series&&episode>1;
  const secondEpisode=hasSeriesRecap?(recipe.alternate??{
    ['The office at closing']:['An unexpected return','Mara: The log from last night is gone.'],
    ['Mara stays']:['Mara searches the office','Mara: If somebody took it, they knew where to look.'],
    ['Ellis listens']:['Ellis checks the radio','Ellis: Give me the time it stopped sending.'],
    ['A shared watch']:['Back on watch','At midnight, the beacon went dark again.']
  }):{};
  const world=generateSet(recipe.world,recipe.seed);
  if(world.measuredSet)world.measuredSet.name=recipe.where;
  const poseshift=recipe.key==='look-up'?.035:.018;
  const actors=recipe.cast.map(([actor,name,art,x],index)=>{
    const base={id:actor,name,art:'assets/'+art+'.webp',x,depth:1.08,rig:defaultRig(),
      mouth:art==='nia'?[.52,.33]:[.51,.29],
      poses:[{time:3,x,depth:1.08,headAngle:-2+index*4},
        {time:recipe.duration-4,x:x+poseshift*(index?-1:1),depth:1.05,headAngle:index?-3:3}]};
    if(!recipe.performed)return base;
    const sign=index?-1:1;
    const marks=art==='abeni'?[[.435,.384],[.562,.381],[.5,.378],[.5,.399]]:
      [[.435,.369],[.565,.367],[.5,.367],[.5,.373]];
    return {...base,art:'assets/production/'+art+'.svg',voice:index?'deep':'warm',
      depth:.98,lipMarks:marks,mouth:[.5,art==='abeni'?.386:.37],mouthWidth:.13,
      poses:(art==='abeni'?[[3,0,1.05,3],[5,.004,1.04,1],[8,.01,1.03,-3],[15,.012,1.02,-2],
        [17,.02,.99,-7],[20,.026,1.01,-4]]:[[3,0,1.04,-2],[8,.012,1.01,2],[12,.015,1.0,-4],[16,.009,1.02,3],
        [20,.018,.98,-2],[24,.025,.98,4],[29,.028,1.02,0]]).map(([time,shift,depth,angle])=>
        ({time,x:x+shift*sign,depth,headAngle:angle*sign}))};
  });
  const scenes=[],shots=[],titles=[],lines=[],sections=[];
  const addGroup=(name,role)=>{
    const group={id:id(),name};
    scenes.push(group);
    sections.push({scene:group.id,role});
    return group.id;
  };
  function addShot(scene,name,start,end,focal,target,move,beat,place='shared',direction={}){
    const length=Math.round((end-start)*fps);
    shots.push({id:id(),name,start,focal,target,...(place==='shared'?{frameY:direction.frameY??(target==='both'?-3:-8)}:{}),...(move!=='hold'?{move,moveAmount:direction.moveAmount??9}:{}),
      edit:{length,inFrame:0,sourceLength:length},
      canvasLinks:{scene,place,beat,...(place==='empty'?{cast:[]}:{cast:direction.cast,lantern:direction.lantern})},
      ...(place==='empty'?{}:{lighting:{cast:Object.fromEntries(actors.map(actor=>
        [actor.id,{...neutralLight,key:recipe.performed?39:26,fill:recipe.performed?13:18,side:actor.x<.5?'right':'left',color:recipe.color}])),
        practical:{...standardPractical,intensity:23,color:recipe.color}}})});
    return shots[shots.length-1].id;
  }
  const portrait=recipe.deliveryFrame==='portrait';
  const bookend=(group,role,start,end)=>addShot(addGroup(group,role),role==='opening'?'Opening title':'Closing credits',
    start,end,35,'both',portrait?'left':'hold',group,portrait?'shared':'empty',{cast:[],frameY:-10,moveAmount:6});
  const portraitStyle={font:'serif',align:'center',ink:'#fff1d1',background:'#12323e',
    accent:'#f4b67f',size:33,detailSize:13,weight:700,tracking:1,leading:11,x:50,y:35,opacity:78,italic:false};
  const openingShot=bookend('Opening','opening',0,3);
  titles.push(...opening.titles.map(item=>({...item,canvasShot:openingShot,...(portrait?{
    detail:'WINDWARD SHORE',style:portraitStyle}:{})})));
  const beats=recipe.scenes.flatMap(([,entries])=>entries);
  let index=0;
  for(const [name,entries] of recipe.scenes){
    const scene=addGroup(name,'story');
    for(const [shot,at,focal,target,move,beat,card,direction] of entries){
      const end=beats[index+1]?.[1]??(recipe.duration-6);
      const [shotName,copy]=secondEpisode[shot]??[shot,card];
      const shotId=addShot(scene,shotName,at+3,end+3,focal,target,move,secondEpisode[shot]?copy:beat,'shared',direction);
      const text=copy.includes(': ')?copy.split(': ')[1]:copy;
      const detail=copy.includes(': ')?copy.split(': ')[0]:'';
      if(recipe.performed&&detail){
        const speaker=actors.find(actor=>actor.name===detail);
        lines.push({id:id(),actor:speaker.id,text,start:at+3.5,canvasShot:shotId,plannedDuration:end-at-.75,
          takes:[],active:null,delivery:direction?.delivery});
      }else if(text)titles.push({id:id(),text,detail,canvasShot:shotId,duration:Math.min(4,end-at-.75),start:at+3.5});
      index++;
    }
  }
  const closingShot=bookend('Closing','closing',recipe.duration-3,recipe.duration);
  titles.push(...closing.titles.map(item=>({...item,start:recipe.duration-3,canvasShot:closingShot,...(portrait?{
    text:'LIGHTEK STUDIO',detail:'A KITE FOR MORNING',style:{...portraitStyle,size:24,y:77}}:{})})));
  return readProject({...blankProject({title:projectName.trim(),show:series?projectName.trim():'Lightek Studio'}),
    creator:{objective:recipe.objective,intent:recipe.summary},scene:recipe.where,duration:recipe.duration,
    emptyStage:false,showChair:false,...world,procedural:{recipe:recipe.world,seed:recipe.seed},actors,shots,titles,lines,
    ...(portrait?{deliveryFrame:recipe.deliveryFrame,captionStyle:{position:78,size:5,highlight:'none'}}:{}),
    music:true,bpm:recipe.bpm,scoreNotes:recipe.notes.slice(),musicGain:recipe.performed?.29:.38,
    creativeCanvas:{version:1,scenes},timelineEdited:true,
    productionStarter:{key:recipe.key,revision:recipe.revision,episode,plannedSeconds:recipe.duration,sections,
      recap:hasSeriesRecap?'awaiting-reviewed-source':'not-required',
      reusableSequences:[opening.sequenceRole,closing.sequenceRole],
      provenance:portrait?['Original Abeni vector portrait','Original windward shore, screenplay and local score']:
        recipe.performed?['Original Mira and Jonah vector illustrations','Original procedural quay, screenplay and local score']:
        ['Lightek Studio bundled portraits (Nia and Carter)','Original starter story, title cards and local score']}});
}

function composeGuardianStarter(recipe,title,source,id){
  if(!source)throw Error('The bundled opening is unavailable. Rebuild Studio from source.');
  const doc=readProject(JSON.parse(JSON.stringify(source)));
  if(doc.sequenceRole?.role!=='opening'||doc.motionGraphics?.cards.length!==1||doc.motionGraphics.cards[0].kind!=='guardian')
    throw Error('The opening template source is invalid.');
  const card={...doc.motionGraphics.cards[0],finish:recipe.finish};
  if(recipe.finish!=='strike')delete card.sound;
  const sceneId=id();
  return readProject({...doc,title,scene:recipe.title,creator:{objective:'effects',intent:recipe.summary},
    sequenceRole:{role:'opening',revision:id(),sourceRevision:doc.sequenceRole.sourceRevision??doc.sequenceRole.revision},
    creativeCanvas:{version:1,scenes:[{id:sceneId,name:recipe.title}]},
    shots:doc.shots.map(shot=>({...shot,canvasLinks:{...shot.canvasLinks,scene:sceneId}})),
    motionGraphics:{...doc.motionGraphics,cards:[card]},
    productionStarter:{key:recipe.key,revision:recipe.revision,episode:1,plannedSeconds:doc.duration,
      sections:[{scene:sceneId,role:'opening'}],recap:'not-required',reusableSequences:[],
      provenance:['Approved Cobalt Throne source project','Native editable guardian compositor']}}); 
}

function composeFocusedStarter(recipe,title,id){
  const audio=recipe.objective==='audio';
  const sceneId=id();
  const world=audio?{}:generateSet(recipe.world,recipe.seed);
  if(world.measuredSet)world.measuredSet.name=recipe.title;
  const pattern=emptyPattern();
  pattern.steps.kick=[0,10];pattern.steps.hat=[3,7,11,15];
  pattern.bass=[{step:0,pitch:36},{step:7,pitch:43},{step:12,pitch:34}];
  function shot(name,start,length,focal,move){
    return {id:id(),name,start,focal,target:'both',
      edit:{length:length*fps,inFrame:0,sourceLength:length*fps},
      canvasLinks:{scene:sceneId},...(audio?{}:{move,moveAmount:8,lighting:{
        cast:{},practical:{...standardPractical,intensity:30,color:recipe.color}}})};
  }
  return readProject({...blankProject({title}),scene:recipe.title,duration:recipe.duration,...world,
    emptyStage:audio,creator:{objective:recipe.objective,intent:recipe.summary},timelineEdited:true,
    creativeCanvas:{version:1,scenes:[{id:sceneId,name:recipe.title}]},
    shots:audio?[shot('Score session',0,16,35)]:[
      shot('Workshop entrance',0,7,28,'push'),shot('Workbench detail',7,5,47,'left')],
    ...(audio?{music:true,bpm:recipe.bpm,scoreNotes:recipe.notes.slice(),musicGain:recipe.pattern? .65:.42,scorePattern:recipe.pattern?JSON.parse(JSON.stringify(recipe.pattern)):pattern,
      titles:titleSequence({role:'opening',name:title.slice(0,64),detail:'Live score session',seconds:16},id).titles}:
      {procedural:{recipe:recipe.world,seed:recipe.seed}}),
    productionStarter:{key:recipe.key,revision:recipe.revision,episode:1,plannedSeconds:recipe.duration,
      recap:'not-required',sections:[{scene:sceneId,role:audio?'score':'location'}],reusableSequences:[],
      provenance:[audio?(recipe.pattern?'Original Studio score using CC0 Versilian Studios instrument recordings':'Original Studio score and editable synthesis pattern'):'Original Studio measured set recipe and coverage']}});
}

export function reusableStarterSequence(project,role,id){
  const starter=project.productionStarter;
  const reference=starter?.reusableSequences.find(item=>item.role===role);
  const section=starter?.sections.find(item=>item.role===role);
  if(!reference||!section)throw new Error('Choose this production’s opening or closing sequence.');
  const shots=project.shots.filter(shot=>shot.canvasLinks?.scene===section.scene);
  if(shots.length!==1||shots[0].canvasLinks.place!=='empty')
    throw new Error('This sequence now uses additional picture or cast. Save it through the sequence editor.');
  const [shot]=shots;
  const titles=(project.titles??[]).filter(item=>item.canvasShot===shot.id);
  if(!titles.length)throw new Error('This sequence has no linked titles.');
  const duration=shot.edit.length/fps;
  const scene=titleSequence({role,name:(starterOutputTitle(project)+' '+role).slice(0,64),detail:'',seconds:duration},id);
  // The reusable document keeps the exact title edit. The parent production
  // owns its continuous music mix; the standalone title has no baked audio.
  return readProject({...scene,sequenceRole:{role,revision:id(),sourceRevision:reference.revision},
    shots:[{...scene.shots[0],name:shot.name,focal:shot.focal}],
    titles:titles.map(({canvasShot,...title})=>({...title,id:id(),start:title.start-shot.start}))});
}
