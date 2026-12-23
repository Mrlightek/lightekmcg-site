import {facialControls} from './ocular-rig.mjs';
export const rigEditorState=()=>({part:0,vertex:0,joint:1,slot:0,root:1,tip:1,morph:0,
  boneName:'New joint',bone:[0,.25,0],face:'0,1,2',clipName:'New motion',morphName:'Expression',mapping:''});

export function rigInspector(ui,object,state) {
  const {heading,field,button,select,textField}=ui;
  const rig=object.rig;
  if(!rig)return object.geometry?heading('Mesh and skeleton',button('Make mesh editable','data-action="rigedit-convert"')):'';
  const parts=rig.parts.map((p,i)=>[i,p.name??rig.materials[p.material]?.name??'Surface '+(i+1)]);
  const part=rig.parts[Math.min(state.part,rig.parts.length-1)],skin=rig.skins[part.skin];
  const point=Math.min(state.vertex,part.points.length-1);
  const options=(length,label)=>Array.from({length},(_,i)=>[i,label(i)]);
  const joints=skin?.joints.map(index=>[index,rig.nodes[index].name])??[];
  const activeJoint=joints.some(([index])=>index===state.joint)?state.joint:joints[0]?.[0];
  const chain=object.ik?.[0], morph=part.morphs?.[Math.min(state.morph,part.morphs.length-1)];
  const vector=(label,key,values,min,max)=>'<div class="group">'+['X','Y','Z'].map((axis,i)=>
    field(label+' '+axis,key+i,values[i],min,max,.01)).join('')+'</div>';
  const names=facialControls(rig);
  const gaze=['R','L'].filter(s=>['left','right','up','down'].every(d=>names.has('Gaze '+s+' '+d)));
  const gazeFields=gaze.map(s=>{
    const v=d=>object.morphWeights?.['Gaze '+s+' '+d]??0;
    return '<div class="group">'+field((s==='R'?'Right':'Left')+' eye horizontal','rigedit-gaze-'+s+'-x',v('right')-v('left'),-1,1,.05)+
      field((s==='R'?'Right':'Left')+' eye vertical','rigedit-gaze-'+s+'-y',v('up')-v('down'),-1,1,.05)+'</div>';
  }).join('');
  return (gaze.length?heading('Eye direction',gazeFields):'')+heading('Mesh and skeleton',
    select('Mesh surface','rigedit-part',parts,Math.min(state.part,rig.parts.length-1))+
    field('Vertex index','rigedit-vertex',point,0,part.points.length-1,1)+
    vector('Vertex','rigedit-point',part.points[point],-12,12)+
    (part.surfaceLinks?'<p>Joined surface · shared vertices, weights and morphs stay synchronized. Remesh as a group to change topology.</p>':textField('Triangle vertex indices','rigedit-face',state.face,40)+
    '<div class="actions">'+button('Add vertex','data-action="rigedit-vertex"')+
    button('Add triangle','data-action="rigedit-face"')+
    button('Remove last triangle','data-action="rigedit-unface"')+'</div>')+
    (skin?select('Bind joint','rigedit-joint',joints,activeJoint)+
      textField('New joint name','rigedit-boneName',state.boneName,100)+
      vector('Joint offset','rigedit-bone',state.bone,-12,12)+
      '<div class="actions">'+button('Add child joint','data-action="rigedit-bone"')+
      button('Auto weight surface','data-action="rigedit-weights"')+'</div>'+
      select('Weight slot','rigedit-slot',options(4,i=>'Influence '+(i+1)),state.slot)+
      select('Influence joint','rigedit-weightJoint',skin.joints.map((id,i)=>[i,rig.nodes[id].name]),part.joints[point][state.slot])+
      field('Influence weight','rigedit-weight',part.weights[point][state.slot],0,1,.025):''))+
    heading('Facial morphs',textField('New morph name','rigedit-morphName',state.morphName,100)+
      button('Add morph target','data-action="rigedit-morph"')+
      (morph?select('Morph target','rigedit-morph',part.morphs.map((target,i)=>[i,target.name]),state.morph)+
        vector('Morph vertex offset','rigedit-delta',morph.deltas[point],-2,2)+
        field('Morph strength','rigedit-morphWeight',object.morphWeights?.[morph.name]??0,0,1,.025):''))+
    (joints.length>1?heading('Inverse kinematics',
      select('IK root','rigedit-root',joints,chain?.root??state.root)+
      select('IK end joint','rigedit-tip',joints,chain?.tip??state.tip)+
      (chain?vector('IK target','rigedit-target',chain.target,-12,12)+
        field('IK influence','rigedit-influence',chain.influence,0,1,.025):'')+
      '<div class="actions">'+button('Add IK chain','data-action="rigedit-ik"')+
        (chain?button('Clear IK chain','data-action="rigedit-unik"'):'')+'</div>'):'')+
    heading('Motion library',textField('New motion name','rigedit-clipName',state.clipName,100)+
      '<div class="actions">'+button('Create motion clip','data-action="rigedit-clip"')+
      (skin&&object.clip>=0?button('Key joint roll at playhead','data-action="rigedit-key"'):'')+
      (rig.clips[object.clip]?.channels.length?button('Export selected motion','data-action="rigedit-export"'):'')+
      button('Import and retarget motion','data-action="rigedit-import"')+'</div>'+
      textField('Joint mapping JSON (null omits source joint)','rigedit-mapping',state.mapping,1200));
}
