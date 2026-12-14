import assert from 'node:assert/strict';
import {automationDefaults} from '../web/mesh-trace-automation.mjs';
import {buildHead,newHead,updateHeadRelationship,withHeadDetail} from '../web/mesh-head.mjs';
import {emptyMesh,meshEdit} from '../web/mesh-topology.mjs';
import {newWorkplane} from '../web/mesh-workplanes.mjs';
import {newTracingSheet} from '../web/mesh-tracing.mjs';
import {activateModelConfiguration,modelParameters,presetModelParameters,resolveModelConfiguration,
  storeModelConfiguration,trackModelConfiguration,validateModelConfigurations} from '../web/mesh-configurations.mjs';

const sheet=newTracingSheet();
const manual={p:[0,0,0],radius:.01,ink:180};
sheet.layers.find(layer=>layer.kind==='stipple').dots.push(manual);
const plane={...newWorkplane(1),sheets:{0:sheet}};
const build=spec=>({...buildHead(spec),workplanes:{units:'m',nextId:2,planes:[plane]}});
const source=build(updateHeadRelationship(newHead(),2,{neighbor:1,anchor:'center'}));
const medium=storeModelConfiguration(source,'Medium',null);
const child=storeModelConfiguration(medium,'Detail region','Medium',{
  ...modelParameters(medium),'sheet.1.0.focusSize':28,'head.ring.0.rx':.12
});
assert.deepEqual(child.configurations.entries[1].values,{'sheet.1.0.focusSize':28,'head.ring.0.rx':.12});
const rebuildSheet=async(sheet,values)=>({...sheet,tracingSettings:values});
const focused=await activateModelConfiguration(child,'Detail region',rebuildSheet);
assert.equal(focused.workplanes.planes[0].sheets[0].tracingSettings.focusSize,28);
assert.equal(focused.head.rings[0].rx,.12);
assert.equal(focused.head.rings[2].relationship.neighbor,1);
assert.equal(focused.workplanes.planes[0].sheets[0].layers[2].dots[0],manual);
const parent=await activateModelConfiguration(focused,'Medium',rebuildSheet);
assert.equal(parent.workplanes.planes[0].sheets[0].tracingSettings.focusSize,automationDefaults.focusSize);
const wider=trackModelConfiguration(parent,{...parent,head:{...parent.head,width:1.01}});
assert.equal(resolveModelConfiguration(wider.configurations,'Detail region')['head.width'],1.01);
const high=storeModelConfiguration(wider,'High',null,presetModelParameters(wider,'High'));
const rebuilt=await activateModelConfiguration(high,'High',rebuildSheet);
assert.ok(rebuilt.points.length>source.points.length);
const sculpted=withHeadDetail(parent,meshEdit(parent,'move',[25],[0,.001,0]));
const originalShape={...parent,...sculpted,configurations:high.configurations};
const raised=await activateModelConfiguration(originalShape,'High',rebuildSheet);
const restored=await activateModelConfiguration(raised,'Medium',rebuildSheet);
assert.deepEqual(restored.head.detail,sculpted.head.detail);

const manualMesh={...emptyMesh(),points:[[0,0,0]],configurationTools:{primitive:'cube',size:2,segments:24}};
const low=storeModelConfiguration(manualMesh,'Low',null,presetModelParameters(manualMesh,'Low'));
const simple=await activateModelConfiguration(low,'Low',rebuildSheet);
assert.equal(simple.configurationTools.segments,12);
assert.equal(simple.points,manualMesh.points);
validateModelConfigurations(JSON.parse(JSON.stringify(wider.configurations)));
assert.throws(()=>storeModelConfiguration(child,'Medium','Detail region'),/cycle/);
assert.throws(()=>validateModelConfigurations({active:'lost',entries:[]}),/missing/);
console.log('Named native configurations, inherited component overrides, stored sculpt edits, and manual mesh tools passed.');
