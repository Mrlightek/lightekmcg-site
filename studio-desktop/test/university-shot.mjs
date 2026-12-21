import assert from 'node:assert/strict';
import {test} from 'node:test';
import {operand,shotRegisters} from '../web/university-shot.mjs';

const clip={start:120,length:50,inFrame:8,sourceLength:70};
const snapshot={clip,frame:146,fps:24,height:1080,aspect:9/16,
  scene:{bpm:100,videoRender:{chunkSeconds:2},
    measuredSet:{doorway:{enabled:true,x:.6,width:1}}},
  prop:{x:.85,width:.7,depth:.4,yaw:90},
  preview:{getContext:()=>({getImageData:x=>({data:[x]})})}};
const opts={foreground:{x:212,y:4},background:{x:11,y:2},alpha:64,margin:50,transition:7,ready:1,handles:12};

test('maps captured Picture, Stage and Score values to the pinned register order',()=>{
  const draft={...opts,preset:'draft'};
  assert.deepEqual(shotRegisters('graphics',snapshot,draft),[212,11,64,304,540]);
  assert.deepEqual(shotRegisters('cad',snapshot,draft),[600,250,1000,400,50]);
  assert.deepEqual(shotRegisters('motion',snapshot,draft),[120,169,146,14,7]);
  assert.deepEqual(shotRegisters('pipeline',snapshot,draft),[120,50,48,642,1]);
  assert.deepEqual(shotRegisters('production',snapshot,draft),[8,58,12,70,24]);
  assert.deepEqual(shotRegisters('graphics',snapshot,{...opts,preset:'final'}),[212,11,64,608,1080]);
});

test('requires missing picture samples and CAD evidence before a shot is submitted',()=>{
  assert.throws(()=>shotRegisters('graphics',{...snapshot,preview:null},opts),/preview/);
  assert.throws(()=>shotRegisters('cad',{...snapshot,prop:null},opts),/measured doorway/);
  assert.deepEqual(operand(' r12 '),{ref:12});
  assert.equal(operand('-10'),-10);
  assert.throws(()=>operand(''),/whole number/);
  assert.throws(()=>operand('1.5'),/whole number/);
});
