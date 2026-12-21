// Story revisions hold narrative facts and shot references. The live edit owns
// the picture and audio, so rearranging a narrative lane cannot retime footage.
export const storyLanes={chronological:'Chronological',narrative:'Narrative',production:'Production',release:'Release'};
const lanes=Object.keys(storyLanes);
const text=(value,max)=>typeof value==='string'&&value.trim().length>0&&value.length<=max;
const unique=items=>new Set(items).size===items.length;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const own=(object,key)=>Object.prototype.hasOwnProperty.call(object,key);
const emptyLanes=()=>Object.fromEntries(lanes.map(key=>[key,[]]));
const emptyStory=()=>({events:[],order:emptyLanes()});

function validateStory(story){
  const {events,order}=story??{};
  if(!Array.isArray(events)||events.length>64||!order||
    !events.every(event=>event&&text(event.id,100)&&text(event.name,100)&&
      (event.shot===undefined||text(event.shot,100))&&Array.isArray(event.requires)&&
      event.requires.every(id=>text(id,100))&&unique(event.requires))||
    !unique(events.map(event=>event.id)))throw new Error('This continuity has invalid story events.');
  const ids=new Set(events.map(event=>event.id));
  for(const lane of lanes){
    const sequence=order[lane];
    if(!Array.isArray(sequence)||sequence.length!==ids.size||!unique(sequence)||!sequence.every(id=>ids.has(id)))
      throw new Error('Every timeline must order each story event once.');
  }
  const chronology=new Map(order.chronological.map((id,index)=>[id,index]));
  for(const event of events){
    if(event.requires.some(id=>!ids.has(id)||chronology.get(id)>=chronology.get(event.id)))
      throw new Error('Place each cause before its consequence in Chronological order.');
  }
}

export function validateStoryDNA(project){
  const dna=project.storyDNA;
  if(dna===undefined)return;
  if(!dna||dna.version!==1||!text(dna.universe,100)||!Array.isArray(dna.branches)||!Array.isArray(dna.revisions)||
    !dna.branches.length||dna.branches.length>16||!dna.revisions.length||dna.revisions.length>128||
    !dna.branches.every(branch=>branch&&text(branch.id,100)&&text(branch.name,100))||
    !unique(dna.branches.map(branch=>branch.id)))throw new Error('This project has invalid continuity history.');
  const revisions=new Map();
  for(const revision of dna.revisions){
    if(!revision||!text(revision.id,100)||revisions.has(revision.id)||
      !Array.isArray(revision.parents)||revision.parents.length>2||!unique(revision.parents)||
      !revision.parents.every(id=>revisions.has(id)))throw new Error('A story revision refers to missing ancestry.');
    validateStory(revision.story);
    revisions.set(revision.id,revision);
  }
  if(dna.branches[0].id!=='canon'||!dna.branches.some(branch=>branch.id===dna.active)||
    dna.branches.some(branch=>!revisions.has(branch.head)||(branch.base!==undefined&&!revisions.has(branch.base))))
    throw new Error('The selected continuity or baseline is missing.');
}

export const branchStory=(dna,branch=dna.active)=>dna.revisions.find(revision=>
  revision.id===dna.branches.find(item=>item.id===branch)?.head)?.story;

function append(dna,branch,story,parents,id,base=branch.base){
  if(dna.revisions.length>=128)throw new Error('This project has reached its story history limit.');
  const revision={id:id(),parents:[...new Set(parents)],story};
  return {...dna,revisions:[...dna.revisions,revision],
    branches:dna.branches.map(item=>item===branch?{...item,head:revision.id,base}:item)};
}

function version(dna,id){
  const revision=dna.revisions.find(item=>item.id===id);
  if(!revision)throw new Error('Choose an existing story revision.');
  return revision;
}

export function compareStories(before,after){
  const ids=new Set([...before.events,...after.events].map(event=>event.id));
  return {events:[...ids].flatMap(id=>{
    const left=before.events.find(event=>event.id===id);
    const right=after.events.find(event=>event.id===id);
    return same(left,right)?[]:[{id,before:left,after:right}];
  }),timelines:lanes.filter(lane=>!same(before.order[lane],after.order[lane]))};
}

// Three-way comparison keeps each change or reports the exact conflicting
// event or timeline. A risky ordering change never gets resolved silently.
function combine(base,target,source){
  const merged=new Map(target.events.map(event=>[event.id,event]));
  const diff=compareStories(base,source);
  for(const {id,before,after} of diff.events){
    const current=merged.get(id);
    if(!same(current,before)&&!same(current,after))
      throw new Error('Resolve competing edits to “'+(current?.name??after?.name??before.name)+'” before combining.');
    if(after)merged.set(id,after);else merged.delete(id);
  }
  const order=Object.fromEntries(lanes.map(lane=>{
    const before=base.order[lane],current=target.order[lane],incoming=source.order[lane];
    const shared=id=>merged.has(id)&&before.includes(id)&&current.includes(id)&&incoming.includes(id);
    const commonBefore=before.filter(shared),commonTarget=current.filter(shared),commonSource=incoming.filter(shared);
    const changedTarget=!same(commonBefore,commonTarget),changedSource=!same(commonBefore,commonSource);
    if(changedTarget&&changedSource&&!same(commonTarget,commonSource))
      throw new Error('Review competing orders in '+storyLanes[lane]+' before combining.');
    const primary=changedSource||same(before,current)?incoming:current;
    const secondary=primary===incoming?current:incoming;
    return [lane,[...new Set([...primary,...secondary])].filter(id=>merged.has(id))];
  }));
  const story={events:[...merged.values()],order};
  validateStory(story);
  return story;
}

export function changeStoryDNA(project,command,id){
  let dna=project.storyDNA, label;
  if(command.kind==='dna-start'){
    if(dna||!text(command.name,100))throw new Error('Give your new universe a name.');
    const head=id();
    dna={version:1,universe:command.name.trim(),active:'canon',branches:[{id:'canon',name:'Canon',head}],
      revisions:[{id:head,parents:[],story:emptyStory()}]};
    label='Create '+dna.universe;
  }else{
    if(!dna)throw new Error('Create a universe first.');
    const branch=dna.branches.find(item=>item.id===dna.active);
    const story=branchStory(dna);
    const revise=(next,parents=[branch.head])=>append(dna,branch,next,parents,id);
    if(command.kind==='dna-fork'){
      if(!text(command.name,100)||dna.branches.length>=16)throw new Error('Name the new continuity. A universe supports 16 continuities.');
      const source=command.revision?version(dna,command.revision):version(dna,branch.head);
      const next={id:id(),name:command.name.trim(),head:source.id,base:source.id};
      dna={...dna,active:next.id,branches:[...dna.branches,next]};
      label='Explore '+next.name;
    }else if(command.kind==='dna-switch'){
      if(!dna.branches.some(item=>item.id===command.branch))throw new Error('Choose an existing continuity.');
      dna={...dna,active:command.branch};label='Open continuity';
    }else if(command.kind==='dna-event'){
      const prior=story.events.find(event=>event.id===command.event);
      if(!text(command.name,100)||(command.event&&!prior)||
        (command.shot&&!project.shots.some(shot=>shot.id===command.shot)))
        throw new Error('Name an event and choose a shot from this project.');
      const event={id:prior?.id??id(),name:command.name.trim(),requires:[...new Set([...(command.cause?[command.cause]:[]),...(prior?.requires.slice(1)??[])])],
        ...(command.shot?{shot:command.shot}:{})};
      const order=prior?story.order:Object.fromEntries(lanes.map(lane=>[lane,[...story.order[lane],event.id]]));
      dna=revise({events:prior?story.events.map(item=>item===prior?event:item):[...story.events,event],order});
      label=prior?'Revise '+prior.name:'Add '+event.name;
    }else if(command.kind==='dna-connect'){
      const cause=story.events.find(item=>item.id===command.cause);
      const event=story.events.find(item=>item.id===command.event);
      if(!cause||!event||cause===event||event.requires.includes(cause.id))
        throw new Error('Choose two different, unconnected events in this continuity.');
      dna=revise({...story,events:story.events.map(item=>item===event?
        {...item,requires:[...item.requires,cause.id]}:item)});
      label='Connect '+cause.name+' to '+event.name;
    }else if(command.kind==='dna-move'){
      if(!own(storyLanes,command.lane)||![-1,1].includes(command.offset))throw new Error('Choose a timeline direction.');
      const order=story.order[command.lane].slice();
      const at=order.indexOf(command.event),next=at+command.offset;
      if(at===-1||next<0||next>=order.length)throw new Error('This event cannot move farther in that direction.');
      [order[at],order[next]]=[order[next],order[at]];
      dna=revise({...story,order:{...story.order,[command.lane]:order}});
      label='Reorder '+storyLanes[command.lane];
    }else if(command.kind==='dna-restore'){
      const restored=version(dna,command.revision);
      dna=revise(restored.story,[branch.head,restored.id]);label='Restore as a new revision';
    }else if(command.kind==='dna-rebase'){
      if(!branch.base||branch.id==='canon')throw new Error('Open an alternate continuity to update it from Canon.');
      const currentCanon=dna.branches[0];
      const base=version(dna,branch.base).story;
      const merged=combine(base,branchStory(dna,'canon'),story);
      dna=append(dna,branch,merged,[branch.head,currentCanon.head],id,currentCanon.head);
      label='Update '+branch.name+' from Canon';
    }else if(command.kind==='dna-bring'){
      const source=dna.branches.find(item=>item.id===command.source&&item!==branch);
      if(!source)throw new Error('Choose a different source continuity.');
      const event=branchStory(dna,source.id).events.find(item=>item.id===command.event);
      if(!event||event.requires.some(id=>!story.events.some(item=>item.id===id))||
        (event.shot&&!project.shots.some(shot=>shot.id===event.shot)))throw new Error('Bring in the required causes and shot first.');
      const existing=story.events.find(item=>item.id===event.id);
      if(existing&&!same(existing,event))throw new Error('Review the conflicting event separately before bringing it into this story.');
      if(existing)throw new Error('This event already belongs to this continuity.');
      const order=Object.fromEntries(lanes.map(lane=>[lane,[...story.order[lane],event.id]]));
      dna=revise({events:[...story.events,event],order},[branch.head,source.head]);label='Bring in '+event.name;
    }else throw new Error('Choose an available story operation.');
  }
  const scene={...project,storyDNA:dna};
  validateStoryDNA(scene);
  return {scene,label};
}
