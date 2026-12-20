"""Offline integration across Kaiso, native Studio readers, LOM and editorial cuts."""
from copy import deepcopy
import json
from pathlib import Path
import subprocess
import tempfile

import lom
import lom_styles as styles
from lom_procedure import Parser


def node(code, data=None):
    return subprocess.check_output(['node','--input-type=module','-e',code],
                                   input=json.dumps(data).encode() if data else None)

def reject(fn):
    try:fn()
    except ValueError:return
    raise AssertionError('invalid style accepted')

project=json.loads(node("""
import {blankProject} from './web/project.mjs';
import {blankStage3D,newObject3D} from './web/stage3d-project.mjs';
import {emptySession,newTrack} from './web/music-session.mjs';
import {webcrypto} from 'node:crypto';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
let p=blankProject(),s=blankStage3D(),m=emptySession();
s.objects=['lamp','boat'].map(id=>newObject3D('box',id,id));
m.tracks=['bass','lead'].map(id=>({...newTrack(id),id}));
p.shots.push({...p.shots[0],id:'close',start:6,focal:85});
console.log(JSON.stringify({...p,stage3d:s,use3D:true,musicSession:m}));
"""))
cutscene=deepcopy(project)
del cutscene['stage3d']
cutscene['use3D']=False
cutscene['showChair']=True
cut=dict(format='lightek.sequence',version=1,title='Two shots',
         clips=[dict(id=k,name=k,scene=deepcopy(cutscene),inFrame=0,outFrame=240) for k in ('a','b')])
checks=[]
with tempfile.TemporaryDirectory() as temp:
    def act(action,**kw):return lom.act(dict(action=action,**kw),Path(temp)/'test.sqlite')
    for d in (project,cut):
        source=act('import',document=d)['project']
        args=dict(project=source['id'],revision=source['revision'])
        for name in styles.LOOKS:
            plan=act('planProductionStyle',params=dict(style=name),**args)
            assert Parser(plan['program']).parse()==plan['graph']
            assert act('open',project=source['id'])['document']==d
            reject(lambda:act('applyGraph',**args,mode='new',graph=plan['graph'],receipt='wrong'))
            applied=act('applyGraph',**args,mode='new',graph=plan['graph'],receipt=plan['receipt'])
            dst=applied['project']['id']
            saved=act('open',project=dst)['document']
            assert saved==plan['document']
            checks.append(saved)
            if d is cut:
                a,b=[c['scene'] for c in saved['clips']]
                assert 'fadeIn' in a['shots'][0] and 'fadeOut' in b['shots'][-1]
                assert 'fadeOut' not in a['shots'][-1] and 'fadeIn' not in b['shots'][0]
                assert a['shots'][0]['lighting']['practical']['color']
                assert saved['clips'][0]['outFrame']==240
            else:
                assert all(e['changes'] for e in plan['trace'][1]['effects'])
                assert saved['musicSession']['tempo']==d['musicSession']['tempo']
                assert saved['shots'][1]['focal']==85
                assert saved["shots"][1]["camera3d"].get("aperture")==d["shots"][1].get("camera3d",{}).get("aperture")
                assert act('query',project=dst,type='Production.StyleLayer')['total']==5
                pin=next(x for x in act('productionStyles')['saved'] if x['project']==dst)
                params=act('readProductionStyle',**pin)['params']
                assert 'targets' not in params and params['style']==name
            change=dict(project=dst,revision=1,mode='update',graph=deepcopy(plan['graph']))
            change['graph']['nodes'][1]['params']['overrides']={'lighting':{'rimGain':44,'fill':36}}
            preview=act('previewGraph',**change)
            result=act('applyGraph',receipt=preview['receipt'],**change)
            assert result['project']['revision']==2
            assert act('undo',project=dst,revision=2)['document']==saved
            assert act('redo',project=dst,revision=3)['document']==result['document']
        if d is not project:continue
        pin=json.dumps(dict(project=source['id'],commit=source['head']))
        program='workflow Local { let src = [LOM project: '+pin+'''];
          let garden = [src environmentStyle: {"style":"garden"}];
          let boat = [garden propStyle: {"style":"lacquer","bind":"boat"}];
          let lit = [boat lightingStyle: {"style":"moonlight"}];
          let shot = [lit cameraStyle: {"style":"portrait","bind":"close","overrides":{"focal":90}}];
          let mix = [shot musicStyle: {"style":"dance","bind":"lead"}];
          let final = [mix output: {"title":"One variation"}]; return final; }'''
        trial=act('previewProgram',**args,mode='new',program=program)
        scene=trial['document']
        checks.append(scene)
        assert scene['stage3d']['objects'][0]==project['stage3d']['objects'][0]
        assert scene['stage3d']['objects'][1]['roughness']==.24
        assert scene['shots'][0]==project['shots'][0] and scene['shots'][1]['focal']==90
        assert scene['musicSession']['tracks'][0]==project['musicSession']['tracks'][0]
        assert scene['musicSession']['tracks'][1]['fx']['reverb']==.06
        assert 'mastering' not in scene['musicSession']
        for params in [dict(groups=[]),dict(style='bad'),dict(overrides={'props':{'roughness':2}}),
                       dict(targets={'props':'ghost'}),dict(groups=['lighting'],overrides={'music':{}}),
                       dict(overrides={'music':{'tempo':255}}),dict(overrides={'lighting':{'shadows':1}})]:
            reject(lambda:act('planProductionStyle',**args,params=params))
node("""
import fs from 'node:fs';import {readProject} from './web/project.mjs';import {readSequence} from './web/sequence.mjs';
import {applyMastering} from './web/music-mastering.mjs';
let tested=0;
for(const d of JSON.parse(fs.readFileSync(0))){
 (d.clips?readSequence:readProject)(d);
 const m=d.musicSession?.mastering;
 if(m?.enabled && m.limiter){
  const a=new Float32Array(480).fill(1.2);
  applyMastering({getChannelData:()=>a,numberOfChannels:1,length:a.length,sampleRate:48000},m);
  if(Math.abs(a[0]-10**(m.ceiling/20))>1e-5)throw Error('Unexpected limiter ceiling');
  tested++;
 }
}
if(tested<3)throw Error('Missing mastering coverage');
""",checks)
print('Passed all profiles, Kaiso selectors, Studio readers, scoped edits, saved recipe reuse, sequence boundaries, undo and redo.')
