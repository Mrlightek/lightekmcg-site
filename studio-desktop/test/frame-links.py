"""Exercise the bundled Granny project with an isolated LOM store."""
import json,tempfile,subprocess
from production_shelf import VERANDA
from pathlib import Path
from copy import deepcopy
import numpy as np
from lom import Engine
from film.frame_links import sample,compile_links
from film.rig_runtime import skin
from lom_procedure import Parser

def check(engine):
    key=next(k for k,v in VERANDA.items() if v=='motion_links')
    saved=engine.action(dict(action='openOriginal',id=key))['project']
    assert engine.action(dict(action='openOriginal',id=key))['project']==saved
    pin=dict(project=saved['id'],revision=saved['revision'])
    graph=engine.action(dict(action='readGraph',project=key))
    assert Parser(graph['program']).parse()==graph['graph']
    help=engine.action(dict(action='kaisoHelp',**pin))
    name=next(k for k,v in help['objects'].items() if v.get('kind')=='stage')
    stage=engine.action(dict(action='open',project=saved['id']))['document']['stage3d']
    obj=stage['objects'][0];before=deepcopy(obj)
    assert len(stage['frameLinks'])==3
    times=[0,.75,4.5,2.5,3,1.5]+[i/24 for i in range(144)]+[0]
    frames=[sample(stage,t)[obj['id']] for t in times]
    assert obj==before and frames[0]==frames[-1]
    slot=str(stage['frameLinks'][0]['target']['slot'])
    assert name=='Granny' and len(obj['rig']['parts'])==54
    assert 0.5<frames[2]['filmExpressions']['Smile lift'][0]['value']<1
    assert frames[2]['jointRolls'][slot]==-.5*frames[2]['jointYaws'][slot]
    assert frames[0]['jointRolls'][slot]==0
    a,b=skin(obj,4.5),skin(frames[2],4.5)
    assert any(not np.allclose(u-u.mean(0),v-v.mean(0)) for u,v in zip(a,b))
    for issue in ('cycle','duplicate','stale','range'):
        bad=dict(stage,frameLinks=deepcopy(stage['frameLinks']))
        links=bad['frameLinks']
        if issue=='cycle':links[0]['source']=links[0]['target']
        if issue=='range':links[0]['scale']=999
        if issue=='duplicate':links.append(links[0])
        if issue=='stale':links[0]['target']['key']='Gone'
        try:compile_links(bad)
        except ValueError:pass
        else:raise AssertionError(issue)
    subprocess.run(['node','--input-type=module','-e',"""
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {frameStage} from './web/frame-links.mjs';
import {suggestions} from './web/kaiso-help.mjs';
const {stage,times,x,help,name}=JSON.parse(fs.readFileSync(0));
const names=s=>suggestions(s,s.length,help.methods,help.objects).items.map(i=>i.label);
assert(names(name+'.frames.link(ya').includes('yawHead'));
assert(names(name+'.frames.unlink(property: .ro').includes('rollHead'));
for(const [i,t] of times.entries()){
 const o=frameStage(stage,t).objects[0];
 assert.deepEqual([o.jointYaws,o.jointRolls,o.filmExpressions['Smile lift']],x[i]);
}
"""],input=json.dumps(dict(stage=stage,times=times,x=[[f['jointYaws'],f['jointRolls'],f['filmExpressions']['Smile lift']] for f in frames],help=help,name=name)).encode(),check=True)
    print(saved['id'],name,'144 frames and reverse seeks passed.')

def channels_test():
    from lom_members import index
    track=dict(node=0,path='translation',mode='LINEAR',times=[0,1],values=[[0,0,0],[1,0,0]])
    obj=dict(kind='character',id='rig',x=0,y=0,z=0,rotation=0,
             rig=dict(nodes=[dict(name='Head')],clips=[dict(channels=[track])]),
             clip=0,clipRate=2,clipStart=.25,ik=[dict(root=0,tip=0,influence=0)],
             blocking=[dict(time=1,location=[1,0,0],rotation=40)])
    stage=dict(objects=[obj])
    ports=index(dict(stage3d=stage))['Rig']['members']['frames']['members']
    def link(src,dst,scale):
        return dict(source=ports[src]['frame'],target=ports[dst]['frame'],scale=scale)
    stage['frameLinks']=[link('ikItem0To0','yawHead',30),link('clipTranslationXHead','ikItem0To0',1),link('x','z',2)]
    compile_links(stage)
    times=[0,.25,.5,.75,.875,.5]
    frames=[sample(stage,t)['rig'] for t in times]
    assert [f['jointYaws']['0'] for f in frames]==[0,0,15,30,7.5,15]
    assert frames[2]['z']==1 and frames[2]['rotation']==20 and obj['ik'][0]['influence']==0
    subprocess.run(['node','--input-type=module','-e',"""
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {frameStage} from './web/frame-links.mjs';
const {stage,times,frames}=JSON.parse(fs.readFileSync(0));
assert.deepEqual(times.map(t=>frameStage(stage,t).objects[0]),frames);
"""],input=json.dumps(dict(times=times,frames=frames,stage=stage)).encode(),check=True)
    print('Clip clock, loop, IK, joint angle, blocking and backward seek passed.')

channels_test()
with tempfile.TemporaryDirectory() as tmp:
    check(Engine(Path(tmp)/'test.sqlite'))
