"""Artificial tone data only. Tests learning-to-rendering, not speech naturalness."""
import hashlib, importlib.util, json, subprocess, tempfile, unittest, wave
from pathlib import Path
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('imm',ROOT/'scripts/lmmi-train-immersion.py')
imm=importlib.util.module_from_spec(spec);spec.loader.exec_module(imm)
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def audio(path,x):
    with wave.open(str(path),'wb') as w:
        w.setparams((1,2,24000,0,'NONE','not compressed'));w.writeframes(np.round(x*32767).astype('<i2').tobytes())
    return digest(path)
def tones(i,ms,phase=0):
    time=np.arange(round(ms*24))/24000
    f=(120+i*8)*2**((1-2*time/(ms/1000))/12)
    theta=2*np.pi*np.cumsum(f)/24000
    return .14*np.sin(theta+phase)+.07*np.sin(theta*4+phase)
class Immersion(unittest.TestCase):
    def test_calibration(self):
        groups={('train',str(i)):[.3,.4] for i in range(3)}
        groups.update({('test',str(i)):[.31,.36] for i in (3,4)})
        self.assertAlmostEqual(float(imm.calibrated(groups)[0]),.35)
        self.assertIsNone(imm.calibrated({k:v for k,v in groups.items() if k[1]!='4'}))
        groups['test','4']=[-.7];groups['test','3']=[-.7]
        self.assertIsNone(imm.calibrated(groups))
    def test_train_and_render(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);notice=root/'notice';notice.write_text('Artificial fixtures, never human speech')
            source={'id':'fixture','url':'local:fixture','license':'fixture','reviewer':'fixture','notice_path':'notice','notice_sha256':digest(notice),'commercial_training_reviewed':True,'identity_policy':'pooled_no_imitation'}
            reg={'speakers':{},'clips':{},'conversations':{}};clips=[]
            for i in range(5):
                s='s'+str(i);split='train' if i<3 else 'test';reg['speakers'][s]={'split':split}
                parentid='p'+str(i);parent=root/(parentid+'.wav')
                x=tones(i,400,.1);y=tones(i,400,.9)
                pause=80+i
                data=np.concatenate([x,np.zeros(pause*24),y])
                parenthash=audio(parent,data)
                row={'id':parentid,'path':parent.name,'sha256':parenthash,'participants':[s],'turns':[]}
                reg['conversations'][parentid]=row
                for j,(lang,a,offset) in enumerate([('ht-native',x,0),('kweyol-dm-native',y,400+pause)]):
                    id=f'{s}-{j}';path=root/(id+'.wav');h=audio(path,a)
                    phones=[{'phone':'AOPEN','start_ms':0,'end_ms':200,'stress':1},{'phone':'IBASE','start_ms':200,'end_ms':400,'stress':0}]
                    clip={'source':'fixture','language':lang,'split':split,'speaker_group':s,'path':path.name,'sha256':h,'alignment':'reviewed','phones':phones}
                    clips.append(clip)
                    reg['clips'][id]={'status':'reviewed','id':id,'speaker':s,'language':lang,'conversation_id':parentid,'sha256':h,'text':'ay','transcript_review':{'text_sha256':hashlib.sha256(b'ay').hexdigest()},'admitted':clip}
                    row['turns'].append({'clip_id':id,'speaker':s,'language':lang,'start_ms':offset,'end_ms':offset+400})
                    # Different, longer stand-alone samples give a real comparison baseline.
                    for k in range(2):
                        path=root/f'{id}-base{k}.wav';h=audio(path,tones(i,800,.35+j*2+k))
                        clips.append({**clip,'path':path.name,'sha256':h,'phones':[{'phone':'AOPEN','start_ms':0,'end_ms':400,'stress':1},{'phone':'IBASE','start_ms':400,'end_ms':800,'stress':0}]})
            manifest=root/'manifest.json';manifest.write_text(json.dumps({'version':1,'evidence':'synthetic_fixture','sources':[source],'clips':clips}))
            model=imm.conv.fit(manifest);p=imm.fit(model,root,reg);model['immersion']=p
            self.assertEqual(p['switch_pauses']['ht-native>kweyol-dm-native']['ms'],81)
            self.assertGreater(len(p['languages']['ht-native']['timing']),0,p)
            self.assertGreater(len(p['languages']['ht-native']['boundaries']),0,p)
            self.assertNotIn('speaker_group',json.dumps(p))
            path=root/'model.json';path.write_text(json.dumps(model))
            subprocess.run(['node',str(ROOT/'test/lmmi-mission-001-2-immersion.mjs'),str(path)],check=True)
            # Consent/phoneme review withdrawal or missing held-out attribution blocks calibrated switch.
            reg['clips']['s4-1']['status']='candidate'
            self.assertFalse(imm.fit(model,root,reg)['switch_pauses'])
            reg['clips']['s4-1']['status']='reviewed'
            parent.write_bytes(b'tampered')
            with self.assertRaises(ValueError):imm.fit(model,root,reg)
if __name__=='__main__':unittest.main()
