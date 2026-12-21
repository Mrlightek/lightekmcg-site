import {strict as assert} from 'node:assert'
import {readFileSync} from 'node:fs'
import {readProject} from '../web/project.mjs'
import {poseRig,validateRig} from '../web/stage3d-assets.mjs'
const document=JSON.parse(readFileSync(process.argv[2]))
const {rig}=readProject(document).stage3d.objects[0]
assert.equal(validateRig(rig),59716)
assert.equal(rig.skins[0].joints.length,40)
assert.equal(rig.parts.length,54)
const controls=new Set(rig.parts.flatMap(p=>(p.morphs??[]).map(m=>m.name)))
assert.equal(controls.size,14)
assert.ok(rig.materials.every(m=>m.baseMap))
for(const part of rig.parts){
  assert.ok(part.weights.every(row=>Math.abs(row.reduce((a,b)=>a+b,0)-1)<1e-5))
  assert.ok(part.indices.every(i=>i>=0&&i<part.points.length))
}
const base=poseRig(rig,-1,0)
const nod=poseRig(rig,0,2.4)
const smile=poseRig(rig,-1,0,undefined,undefined,{'Smile lift':1})
assert.ok(base[0].positions.some((v,i)=>Math.abs(v-nod[0].positions[i])>.001))
assert.ok(base[0].positions.some((v,i)=>Math.abs(v-smile[0].positions[i])>.001))
assert.deepEqual(base[1].positions,smile[1].positions)
console.log('Skin, topology, motion, isolated smile and materials passed')
// A neutral clip must reproduce every bind vertex, including late-added fingers.
rig.parts.forEach((part,k)=>{
  const {size,center}=rig.fit
  part.indices.forEach((idx,j)=>part.points[idx].forEach((v,a)=>{
    assert.ok(Math.abs(base[k].positions[3*j+a]*size+center[a]-v)<1e-5)
  }))
})
console.log('All neutral vertices match their authored positions')
const moved=(name,field)=>{
  const k=rig.materials.findIndex(m=>m.name===name)
  assert.ok(k>=0)
  const p=poseRig(rig,-1,0,undefined,undefined,{[field]:1})[k]
  return p.positions.some((v,i)=>Math.abs(v-base[k].positions[i])>.0005)
}
assert.ok(moved('Iris R','Look out R'))
assert.ok(!moved('Iris L','Look out R'))
assert.ok(moved('Lash L','Lid L'))
assert.ok(moved('Lip lower','Jaw open'))
assert.ok(!moved('Gold beadwork','Jaw open'))
console.log('Independent eye, lash and mouth edits verified')
const {filmExpressions:f}=document.stage3d.objects[0]
assert.equal(document.duration,3)
assert.deepEqual(f['Lid L'],f['Lid R'])
const peak=f['Lid L'].findIndex(k=>k.value===1)
assert.ok(peak>0)
assert.ok(Math.abs(f['Lid L'][peak].time-f['Lid L'][peak-1].time-.12)<1e-6)
assert.equal(f['Lid L'][peak+1].time-f['Lid L'][peak].time,.25)
assert.equal(f['Soften smile'][0].value,1)
assert.ok(f['Cheek lift'].some(k=>k.value>.9))
for(const mesh of rig.parts){
  assert.ok(mesh.uv.flat().every(n=>Number.isFinite(n)))
}
assert.equal(rig.materials.filter(m=>m.surfaceType==='silver').length,6)
assert.ok(rig.materials.filter(m=>m.surfaceType==='linen').every(m=>m.normalMap))
console.log('Paired blink, cheek motion, UVs and material roles passed')
assert.ok(smile[0].normals?.every(Number.isFinite))
assert.equal(smile[0].normals.length,base[0].normals.length)
console.log('Smooth normals preserved on active expressions')
// Compare the center of both bore rings to the first hoop section.
// Opposite points avoid weighting the duplicate UV seam twice.
for(const side of ['R','L']){
  const points=name=>rig.parts.find(p=>rig.materials[p.material].name===name+' '+side).points
  const ear=points('Ear'),wire=points('Hoop')
  const mean=ps=>[0,1,2].map(i=>ps.reduce((s,p)=>s+p[i]/ps.length,0))
  const bore=mean([ear[0],ear[14],ear[29],ear[43]])
  const center=mean([wire[0],wire[4]])
  const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]))
  assert.ok(distance(bore,center)<1e-6)
  assert.ok(Math.abs(distance(wire[0],wire[4])-.0025)<.000025)
  assert.ok(distance(ear[0],ear[14])>distance(wire[0],wire[4]))
}
console.log('Both ear piercings and hoop wire dimensions passed')
