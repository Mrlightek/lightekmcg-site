import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
const root=process.cwd()+'/web/',dir=process.argv[2]+'/'
const {parseGLB,validateRig}=await import(root+'stage3d-assets.mjs')
const {blankProject,readProject}=await import(root+'project.mjs')
const {newObject3D,blankStage3D}=await import(root+'stage3d-project.mjs')
const rig=parseGLB(fs.readFileSync(dir+'Granny.glb').buffer)
const p=blankProject({title:'Granny • The Island That Dreamed',show:'The Island That Dreamed'})
const scene=blankStage3D(),model=newObject3D('character','granny','Granny')
const {size,center,bottom}=rig.fit
const D=724*200/18*16/9*.00115,Y=1.08
Object.assign(model,{characterType:'animated',x:center[0],y:Y+center[1]+bottom*size,z:center[2],width:size,height:size,depth:size,rig,assetFormat:'GLB',clip:0})
model.materialStyles=Object.fromEntries(rig.materials.flatMap((m,i)=>
  /^(Portrait|Ear |Neck|Forearm|Palm|Leg )/.test(m.name)?[[i,'skin']]:[]))
const keys=(...pairs)=>pairs.map(([time,value])=>({time,value}))
const blink=keys([0,0],[1.38,0],[1.68,.13],[1.88,.09],[2,1],[2.25,0],[3,0])
const lift=keys([0,0],[.6,0],[.82,.22],[1.22,.19],[1.57,.04],[2.15,0],[3,0])
const look=keys([0,.25],[.23,.25],[.31,0],[.55,0],[.60,.8],[.79,.8],[1.25,.42],[2.4,.42],[3,.31])
const scan=keys([0,0],[.23,0],[.31,.53],[.55,.53],[.6,0],[3,0])
model.filmExpressions={'Lid R':blink,'Lid L':blink,'Brow R':lift,'Brow L':lift,
  'Look out L':look,'Look in R':look,'Look out R':scan,'Look in L':scan,
  'Soften smile':keys([0,1],[2.2,1],[2.32,.88],[2.55,.34],[2.7,.15],[3,.23]),
  'Cheek lift':keys([0,0],[2.14,0],[2.32,.3],[2.6,.92],[3,.72])}
const height=1448*.00115*(D+.46)/D
const bg=newObject3D('character','cyclorama','Burgundy seamless')
const baseMap='data:image/jpeg;base64,'+fs.readFileSync(dir+'Granny.jpg').toString('base64')
Object.assign(bg,{x:0,y:Y-height/2,z:-.46,width:height*16/9,height,depth:1,
  rig:{nodes:[{name:'Sweep',parent:-1}],skins:[],clips:[],
    parts:[{node:0,points:[[-.5,-.5,0],[.5,-.5,0],[.5,.5,0],[-.5,.5,0]],indices:[0,1,2,0,2,3],
      normals:Array(4).fill([0,0,1]),uv:[[0,1],[1,1],[1,0],[0,0]],material:0}],
    materials:[{name:'Sweep',traceUnlit:true,base:[1,1,1,1],baseMap,roughness:1,metallic:0}],
    fit:{center:[0,0,0],size:1,bottom:-.5}}})
Object.assign(scene,{keyAzimuth:-45,rimGain:58,sky:'#732937',floor:'#743240',floorGrid:false,objects:[model,bg]})
Object.assign(p,{duration:3,stage3d:scene,use3D:true,deliveryFrame:'portrait'})
Object.assign(p.shots[0],{focal:200,camera3d:{precisionDepth:1,azimuth:0,elevation:0,distance:D,targetX:0,targetY:Y,targetZ:0}})
readProject(p)
console.log(validateRig(rig),p.shots[0])
fs.writeFileSync(dir+'Granny.ltkstudio',JSON.stringify(p))
// Leave the animation in the library and clear the active take for posing.
delete model.filmExpressions
model.clip=-1
readProject(p)
fs.writeFileSync(dir+'Granny-Neutral.ltkstudio',JSON.stringify(p))

// The files are portable copies. Keep the editable takes in this Studio workspace.
execFileSync(process.env.PYTHON || 'python3', ['production_shelf.py',
  dir+'Granny.ltkstudio',dir+'Granny-Neutral.ltkstudio'], {stdio:'inherit'})
