"""Revision-safe LOM members, scoped calls, graph replay and local completion."""
import json
import subprocess
import tempfile
from pathlib import Path
from copy import deepcopy

import lom
from lom_procedure import Parser

granny=dict(name='Granny',id='granny',kind='character',rotation=0,height=1.6,width=1.4,
            rig=dict(nodes=[dict(name='Head')],materials=[
                dict(name='Portrait',roughness=.7,baseMap='data:image/png;base64,private_texture_sentinel_71'),
                dict(name='Temple R',surfaceType='silver',roughness=.6)]))
other=dict(deepcopy(granny),id='auntie')
doc=dict(format='lightek.studio',version=1,title='Study',duration=3,actors=[],lines=[],
         shots=[dict(id='master',target='both',focal=50)],stage3d=dict(objects=[granny,other]))

def reject(fn):
    try:fn()
    except ValueError:return
    raise AssertionError('Expected rejection')

with tempfile.TemporaryDirectory() as folder:
    engine=lom.Engine(Path(folder)/'objects.sqlite')
    src=engine.action(dict(action='import',document=doc))['project']
    pin=dict(project=src['id'],revision=src['revision'])
    help=engine.action(dict(action='kaisoHelp',**pin))
    assert 'private_texture_sentinel_71' not in json.dumps(help)
    assert help['objects']['Granny2']['id']=='auntie'
    reject(lambda:engine.action(dict(action='kaisoHelp',project=src['id'],revision=99)))
    code='''func Study(){
        let original = LOM.project(project: "%s", commit: "%s")
        let old = Granny.rig.materials.Portrait.roughness
        let placed = Granny.set(rotation: 10, width: Granny.height)
        let silver = Granny.hairMaterial(roughness: 0.38)
        let face = Granny.rig.materials.Portrait.set(roughness: Granny2.rig.materials.TempleR.roughness)
        let other = Granny2.rig.materials.Portrait.set(roughness: old)
        let film = other.output(title: Granny.name)
        return film
    }'''%(src['id'],src['head'])
    request=dict(mode='new',program=code,**pin)
    preview=engine.action(dict(action='previewProgram',**request))
    assert Parser(preview['program']).parse()==preview['graph']
    if 'perform' in help['objects']['Granny']['methods']:
        performance=code.replace('Granny.set(rotation: 10, width: Granny.height)','Granny.perform(expressions: {"Blink":[{"time":0,"value":0}]})')
        take=engine.action(dict(request,action='previewProgram',program=performance))
        assert take['document']['stage3d']['objects'][0]['filmExpressions']['Blink'][0]['value']==0
    saved=engine.action(dict(action='applyProgram',receipt=preview['receipt'],**request))
    result=engine.action(dict(action='open',project=saved['project']['id']))['document']
    a,b=result['stage3d']['objects']
    assert (a['rotation'],a['width'])==(10,1.6)
    assert [m['roughness'] for m in a['rig']['materials']]==[.6,.38]
    assert b==other and result['title']=='Granny'
    assert engine.action(dict(action='open',project=src['id']))['document']==doc
    for original,bad in [('Granny.height','Granny.noSuchMember'),('rotation: 10','rotation: 200'),
                         ('Granny.name','Granny.rig.materials.Portrait.baseMap'),('Granny.set','Granny.noop')]:
        reject(lambda:engine.action(dict(request,action='previewProgram',program=code.replace(original,bad))))
    def live(body):
        program='''func Live(){
            let original = LOM.project(project: "%s", commit: "%s")
            let first = Granny.link(width: Granny2.width, scale: 0.5, offset: 0.1)
            let second = Granny2.link(width: Granny.height)
            let paint = Granny.rig.materials.Portrait.link(roughness: Granny2.rig.materials.TempleR.roughness)
            let last = %s
            let film = last.output(title: "Linked")
            return film
        }'''%(src['id'],src['head'],body)
        return dict(mode='new',program=program,**pin)
    for expr in ('Granny.link(height: Granny.width)','Granny.link(width: Granny.height)',
                 'Granny.set(width: 2)','Granny.link(rotation: Granny.name)'):
        reject(lambda:engine.action(dict(live(expr),action='previewProgram')))
    free=engine.action(dict(live('Granny.unlink(property: .width)'),action='previewProgram'))
    assert len(free['document']['propertyLinks'])==2
    assert free['document']['stage3d']['objects'][0]['width']==.9
    req=live('Granny.set(height: 2)')
    plan=engine.action(dict(req,action='previewProgram'))
    assert Parser(plan['program']).parse()==plan['graph']
    saved=engine.action(dict(req,action='applyProgram',receipt=plan['receipt']))['project']
    pid=saved['id']
    current=lambda:engine.action(dict(action='open',project=pid))['document']
    draft=current()
    a,b=draft['stage3d']['objects']
    assert (a['width'],b['width'])==(1.1,2)
    a.update(name='Nana',height=3)
    b['rig']['materials'][1]['roughness']=.25
    draft['stage3d']['objects'].reverse()
    def commit(d):
        return engine.action(dict(action='commit',project=pid,revision=saved['revision'],document=d))['project']
    for change in ('slot','missing','range'):
        bad=deepcopy(draft)
        objs=bad['stage3d']['objects']
        if change=='slot':objs[0]['rig']['materials'].reverse()
        if change=='missing':objs.pop()
        if change=='range':bad['propertyLinks'][0]['scale']=10
        reject(lambda:commit(bad))
    assert current()['stage3d']['objects'][0]['width']==1.1
    new=commit(deepcopy(draft))
    b,a=current()['stage3d']['objects']
    assert (a['width'],b['width'],a['rig']['materials'][0]['roughness'])==(1.6,3,.25)
    undo=engine.action(dict(action='undo',project=pid,revision=new['revision']))
    assert undo['document']['stage3d']['objects'][0]['width']==1.1
    redo=engine.action(dict(action='redo',project=pid,revision=undo['project']['revision']))
    assert redo['document']['stage3d']['objects'][1]==a
    graph=deepcopy(plan["graph"])
    graph["nodes"][1]["params"]["scale"]=.75
    changed=engine.action(dict(action='previewGraph',project=pid,revision=redo['project']['revision'],graph=graph))
    assert changed['document']['stage3d']['objects'][1]['width']==2.35
    subprocess.run(['node','--input-type=module','-e',"""
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {resolvePropertyLinks} from './web/project.mjs';
const [draft,expected]=JSON.parse(fs.readFileSync(0));
resolvePropertyLinks(draft);
assert.deepEqual(draft,expected);
draft.propertyLinks.push({target:draft.propertyLinks[1].source,source:draft.propertyLinks[0].target});
assert.throws(()=>resolvePropertyLinks(draft),/Cyclic/);
"""],input=json.dumps([draft,current()]).encode(),check=True)
    subprocess.run(['node','--input-type=module','-e',"""
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {suggestions} from './web/kaiso-help.mjs';
const {objects,methods}=JSON.parse(fs.readFileSync(0));
const names=s=>suggestions(s,s.length,methods,objects).items.map(x=>x.label);
for(const key of ['rig','rotation','height','style','set','hairMaterial'])assert(names('Granny.').includes(key));
assert(names('Granny.').includes('link'));
assert(!names('Granny.link(width: Granny2.').includes('name'));
assert.deepEqual(names('Granny.rig.materials.Portrait.unlink(property: .'),['roughness']);
assert.deepEqual(names('Granny.link(w'),['width']);
assert.deepEqual(names('Granny.link(width: Granny2.width, '),['scale','offset']);
assert.deepEqual(names('Granny.unlink(property: .wi'),['width']);
assert(!names('Granny.').includes('cameraStyle'));
assert.deepEqual(names('Granny.rig.nodes.'),['Head']);
assert(names('Granny.rig.materials.Portrait.').includes('roughness'));
assert.deepEqual(names('Granny.rig.materials.Portrait.set('),['roughness']);
assert.deepEqual(names('Granny.set(ro'),['rotation']);
assert.deepEqual(names('Granny.style(characterType: .an'),['animated']);
"""],input=json.dumps(help).encode(),check=True)
print('Scoped members, material edits, duplicate names, hints, preview, commit and reopen passed.')
