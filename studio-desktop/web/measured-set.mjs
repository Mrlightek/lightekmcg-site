const inch=.0254;
const decimal='(?:[0-9]+(?:\\.[0-9]*)?|\\.[0-9]+)';
const fractional=`(?:(?:[0-9]+\\s+)?[0-9]+/[0-9]+|${decimal})`;
const feetPattern=new RegExp(`^(${decimal})\\s*(?:feet|foot|ft\\.?|')(?:\\s*(${fractional})\\s*(?:inches|inch|in\\.?|")?)?$`);
const inchesPattern=new RegExp(`^(${fractional})\\s*(?:inches|inch|in\\.?|")$`);
const decimalPattern=new RegExp(`^[+-]?${decimal}$`);
const rounded=value=>Math.round(value*1e6)/1e6;
const range=(n,low,high)=>Number.isFinite(n)&&n>=low-1e-6&&n<=high+1e-6;
const color=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value);
const name=value=>typeof value==='string'&&value.trim().length>0&&value.length<=80;

function inchValue(value='0') {
  if(!value.includes('/'))return Number(value);
  const parts=value.split(/\s+/), [numerator,denominator]=parts.pop().split('/').map(Number);
  return Number(parts[0] ?? 0)+numerator/denominator;
}

export function parseLength(value,units) {
  let text=value.trim().toLowerCase().replace(/[’′]/g,"'").replace(/[”″]/g,'"');
  if(units==='metric'){
    if(!decimalPattern.test(text))throw new Error('Enter a decimal measurement in meters.');
    return rounded(Number(text));
  }
  const sign=text.startsWith('-')?-1:1;
  text=text.replace(/^[+-]/,'').trim();
  const feet=feetPattern.exec(text), inches=inchesPattern.exec(text);
  const total=feet?Number(feet[1])*12+inchValue(feet[2]):inches?inchValue(inches[1]):
    decimalPattern.test(text)?Number(text)*12:NaN;
  if(!Number.isFinite(total))throw new Error('Enter 12′ 6″, 36 in, or decimal feet.');
  return rounded(sign*total*inch);
}

export function displayLength(meters,units) {
  if(units==='metric')return String(rounded(meters));
  const total=rounded(Math.abs(meters)/inch);
  const feet=Math.floor(total/12), inches=rounded(total-feet*12);
  return (meters<0?'-':'')+(feet?feet+"' ":'')+inches+'"';
}

export const propPresets={
  chair:{name:'Chair',width:.54,depth:.55,height:.87,seat:.46,color:'#976545'},
  desk:{name:'Desk',width:1.4,depth:.68,height:.75,color:'#89664b'},
  bench:{name:'Bench',width:1.6,depth:.48,height:.46,color:'#7c5463'},
  counter:{name:'Counter',width:1.65,depth:.68,height:1.05,color:'#775745'},
  shelf:{name:'Shelving',width:1,depth:.36,height:1.8,color:'#716358'},
  plinth:{name:'Plinth',width:.75,depth:.65,height:.82,color:'#66677a'},
  sign:{name:'Sign',width:1.05,depth:.33,height:1.5,color:'#50485c',lettering:'LIGHTEK',ink:'#f7ead6',recipe:'wayfinding'}
};

export function blankSet() {
  return {name:'New set',units:'metric',grid:.1,width:5,depth:4,height:2.75,
    wallColor:'#8f7865',floorColor:'#51453e',
    doorway:{enabled:true,x:1.45,width:.9,height:2.05},
    props:[]};
}

export function footprint(prop){
  const radians=(prop.yaw??0)*Math.PI/180;
  const x=Math.abs(Math.cos(radians)),z=Math.abs(Math.sin(radians));
  return [(prop.width*x+prop.depth*z)/2,(prop.width*z+prop.depth*x)/2];
}

export function propBounds(set,prop){
  const [width,depth]=footprint(prop);
  return {left:-set.width/2+width,right:set.width/2-width,near:.65+depth,far:set.depth-depth};
}

export function snapPropWall(set,prop,wall){
  const yaw=wall==='left'?90:wall==='right'?-90:wall==='back'?0:
    Math.atan2(wall.z2-wall.z1,wall.x2-wall.x1)*180/Math.PI*-1;
  const {left,right,near,far}=propBounds(set,{...prop,yaw});
  if(left>right||near>far)throw new Error('This prop does not fit along the selected wall.');
  const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
  let x=prop.x,z=prop.z;
  if(wall==='left')x=left;
  else if(wall==='right')x=right;
  else if(wall==='back')z=far;
  else{
    const dx=wall.x2-wall.x1,dz=wall.z2-wall.z1,length=Math.hypot(dx,dz);
    const inset=prop.width/(2*length);
    if(inset>.5)throw new Error('This prop is wider than the selected wall.');
    const position=clamp(((x-wall.x1)*dx+(z-wall.z1)*dz)/(length*length),inset,1-inset);
    const px=wall.x1+position*dx,pz=wall.z1+position*dz, offset=prop.depth/2+(wall.thickness??.08)/2;
    const nx=dz/length,nz=-dx/length;
    const side=(x-px)*nx+(z-pz)*nz>=0?1:-1;
    x=px+side*nx*offset;z=pz+side*nz*offset;
  }
  return {...prop,yaw:rounded(yaw),x:rounded(clamp(x,left,right)),z:rounded(clamp(z,near,far))};
}

export function snapProp(set,prop) {
  const {left,right,near,far}=propBounds(set,prop);
  const snapWithin=(value,min,max)=>{
    const first=Math.ceil((min-1e-8)/set.grid), last=Math.floor((max+1e-8)/set.grid);
    if(first>last)throw new Error('There is no grid mark inside the room for this footprint. Use a finer grid.');
    return rounded(Math.min(last,Math.max(first,Math.round(value/set.grid)))*set.grid);
  };
  return {...prop,x:snapWithin(prop.x,left,right),z:snapWithin(prop.z,near,far)};
}

export function placeProp(set,prop) {
  const xMarks=[0], zMarks=[set.depth*.72], gap=set.grid+.08;
  for(const other of set.props){
    const dx=(other.width+prop.width)/2+gap;
    const dz=(other.depth+prop.depth)/2+gap;
    xMarks.push(other.x-dx,other.x+dx);
    zMarks.push(other.z-dz,other.z+dz);
  }
  for(const z of zMarks){
    for(const x of xMarks){
      const candidate=snapProp(set,{...prop,x,z});
      const [hx,hz]=footprint(candidate);
      const overlaps=set.props.some(other=>{
        const [ox,oz]=footprint(other);
        return Math.abs(other.x-candidate.x)<ox+hx-1e-6&&Math.abs(other.z-candidate.z)<oz+hz-1e-6;
      });
      if(!overlaps)return candidate;
    }
  }
  throw new Error('There is no clear space for this prop. Move an existing prop or enlarge the room.');
}

export function validateSet(set) {
  if(!set||!name(set.name)||!['metric','imperial'].includes(set.units)||!range(set.grid,.01,1)
    ||!range(set.width,2,20)||!range(set.depth,2,20)||!range(set.height,2,8)
    ||!color(set.wallColor)||!color(set.floorColor))throw new Error('Check the room dimensions, colors, and snapping grid.');
  if(set.walls!==undefined&&(!set.walls||['left','right','back'].some(side=>typeof set.walls[side]!=='boolean'))){
    throw new Error('The set has invalid wall visibility.');
  }
  if(set.dividers!==undefined&&(!Array.isArray(set.dividers)||set.dividers.length>32||
    new Set(set.dividers.map(item=>item?.id)).size!==set.dividers.length||set.dividers.some(wall=>!wall||!name(wall.id)||
      !name(wall.name)||!color(wall.color)||![wall.x1,wall.x2].every(x=>range(x,-set.width/2,set.width/2))||
      ![wall.z1,wall.z2].every(z=>range(z,.65,set.depth))||Math.hypot(wall.x2-wall.x1,wall.z2-wall.z1)<.15||
      !range(wall.height,.2,set.height)||!range(wall.thickness,.03,.5))))throw new Error('Place each partition inside the floor with a length of at least 15 cm.');
  const door=set.doorway;
  if(!door||typeof door.enabled!=='boolean'||!range(door.width,.5,3)||!range(door.height,1.5,4)
    ||!range(door.x,-10,10)||(door.enabled&&set.walls?.back!==false&&(door.height>set.height-.05+1e-6||
      Math.abs(door.x)+door.width/2>set.width/2-.05+1e-6))) {
    throw new Error('The doorway must fit inside the back wall. Adjust its width, height, or position.');
  }
  if(!Array.isArray(set.props)||set.props.length>48)throw new Error('A measured set supports up to 48 props.');
  const ids=new Set();
  for(const prop of set.props) {
    if(!prop||!name(prop.id)||ids.has(prop.id)||!name(prop.name)
      ||!Object.prototype.hasOwnProperty.call(propPresets,prop.kind)||!color(prop.color)
      ||!range(prop.width,.2,4)||!range(prop.depth,.2,2)||!range(prop.height,.2,Math.min(2,set.height))
      ||(prop.yaw!==undefined&&!range(prop.yaw,-180,180))||
      (prop.kind==='sign'&&(!name(prop.lettering)||!color(prop.ink)||!['wayfinding','plaque','theater','neon'].includes(prop.recipe)))||
      (prop.kind==='chair'&&!range(prop.seat,.15,prop.height-.08))) {
      throw new Error('Check the prop dimensions and seat height.');
    }
    const {left,right,near,far}=propBounds(set,prop);
    if(!range(prop.x,left,right)||!range(prop.z,near,far)){
      throw new Error(`${prop.name} would extend outside the floor. Adjust the position, footprint, or room size.`);
    }
    ids.add(prop.id);
  }
  return set;
}

export function readSetFile(file) {
  if(file?.format!=='lightek.set'||file.version!==1)throw new Error('Choose a version 1 .ltkset file.');
  return validateSet(file.set);
}

export function importDimensionPreset(file,current,id) {
  if(file?.format!=='lightek.set-prop-preset/1'||!name(file.name)||!file.dimensions){
    throw new Error('Choose a dimension preset exported from the Blender Set & Prop Builder.');
  }
  const d=file.dimensions;
  const size={width:d.width,depth:d.depth,height:d.height};
  if(file.kind==='ROOM'){
    if(!['NONE','BACK'].includes(d.door_wall)){
      throw new Error('This version supports dimension presets with a back wall doorway or no doorway.');
    }
    const set={...blankSet(),...size,name:file.name,
      walls:{left:d.wall_left,right:d.wall_right,back:d.wall_back},
      doorway:{enabled:d.door_wall==='BACK',x:d.door_offset,width:d.door_width,height:d.door_height}
    };
    return validateSet(set);
  }
  if(!['DESK','CHAIR'].includes(file.kind)){
    throw new Error('Studio can import dimension presets for rooms, desks, and chairs.');
  }
  const kind=file.kind.toLowerCase();
  const set=current ?? blankSet();
  const draft={...propPresets[kind],...size,kind,id,name:file.name};
  if(kind==='chair')draft.seat=d.seat;
  if(![draft.width,draft.depth,draft.height].every(Number.isFinite)){
    throw new Error('The preset has an invalid width, depth, or height.');
  }
  return validateSet({...set,props:[...set.props,placeProp(set,draft)]});
}
