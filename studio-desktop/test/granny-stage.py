import lom,json
from pathlib import Path
import sys,tempfile,sqlite3
tmp=tempfile.TemporaryDirectory()
db=Path(tmp.name)/"check.sqlite"
def act(action,**kw):return lom.act(dict(action=action,**kw),db)
d=json.loads(Path(sys.argv[1]).read_text())
uid=act('import',document=d)['project']['id']
q=act('open',project=uid)['document']
assert q==d
for t in ['Rig.Mesh3D','Rig.Joint3D','Rig.Morph3D','Motion.Channel3D']:
 print(t,len(act('query',project=uid,type=t)['objects']))
with sqlite3.connect(db) as con:
    counts=dict(con.execute('select relation,count(*) from edges group by relation'))
    assert counts['usesSkin']==54 and counts['bindsJoint']==40
    assert counts['usesMaterial']==55 and counts['parentJoint']==39
print('Project roundtrip and rig edges passed')
actor=q['stage3d']['objects'][0]
actor['morphWeights']={'Jaw open':.45}
actor['jointYaws']={'5':7}
version=act('commit',project=uid,revision=1,document=q)['project']
assert act('open',project=uid)['document']==q
prior=act('undo',project=uid,revision=version['revision'])
assert prior['document']==d
assert act('redo',project=uid,revision=prior['project']['revision'])['document']==q
print('Expression and joint edit persisted, undone and restored')
