import {newHumanGraph,validateHumanGraph} from './human-character-graph.mjs';
import {validateChibiRig} from './chibi-rig.mjs';
import {catalog} from './lmmi-engine.mjs';

export function identity(view,role){
  if(role==='Microphone')return 'StudioMic';
  if(role==='Conductor')return 'Conductor';
  return ['Crown','Crown','Soloist','Guardian','Soloist','Rooftop','Guardian','Guardian','Guardian',null,'Guardian',null,'Soloist'][view];
}

export function foundation(name){
  const female=['Crown','Soloist'].includes(name);
  const graph=newHumanGraph(female?'adult':'man');
  graph.appearance='cinematic';
  const set=(key,values)=>Object.assign(graph.nodes.find(n=>n.type===key).params,values);
  const face=graph.nodes.find(n=>n.type==='face').params;
  const crown=name==='Crown',solo=name==='Soloist',roof=name==='Rooftop',maestro=name==='Conductor';
  set('body',{frame:female?'lean':'athletic',build:maestro?1.1:solo?.93:1,height:female?1.72:1.84});
  set('face',{age:maestro?48:roof?35:solo?28:32,eyes:.98,lips:1.08,nose:1.03,cheeks:.94,
    jaw:female?.92:1.03,beard:female?'none':maestro?'goatee':'short',
    parts:{...face.parts,jaw:female?'tapered':'angular',nose:'broad',mouth:'full'}});
  set('skin',{tone:solo?'#834730':crown?'#633522':maestro?'#4c2a20':'#583125',warmth:.64});
  set('hair',{style:crown?'curls':solo?'bun':roof?'locs':'crop',hair:'#191317'});
  set('wardrobe',{outfit:solo?'dress':crown?'tunic':'trousers',dress:solo?'#301d25':'#181a26',
    accent:crown||name==='Guardian'?'#d59c45':'#a87447',pattern:solo?'concert':crown||name==='Guardian'?'regalia':'tailored',jewellery:female?'gold':'none'});
  set('light',{key:'#ffdaac',fill:'#473958',strength:.82,rim:.66});
  return validateHumanGraph(graph,true);
}

// Decode the same independent LOM artwork for WebKit and the headless renderer.
export async function stageAssets(film,decode){
  const direction=catalog(film.production).VisualIntelligence?.[0];
  if(!direction)throw Error('Missing LMMI visual direction');
  const stages=[];
  for(const scene of film.sets){
    const plate={x:0,y:0,w:640,h:360,data:await decode(scene.background,640,360)};
    const cast=[];
    for(const actor of scene.actors){
      const rig=validateChibiRig(actor.chibiRig),parts=[];
      for(const p of rig.parts){
        const data=await decode(p.art,p.w,p.h);
        if(data.length!==4*p.w*p.h)throw Error('Unexpected layer dimensions');
        for(let k=0;k<data.length;k+=4)for(let c=0;c<3;c++)data[k+c]*=data[k+3]/255;
        parts.push({...p,data});
      }
      cast.push({...rig,parts:parts.sort((a,b)=>a.z-b.z)});
    }
    stages.push({cast,plate,production:film.production});
  }
  return stages;
}
