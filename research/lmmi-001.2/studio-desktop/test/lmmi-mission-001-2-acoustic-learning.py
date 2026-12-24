"""Train and render an artificial fixture through the actual engine; no human quality claim."""
import importlib.util, hashlib, json, subprocess, tempfile, unittest, wave
from pathlib import Path
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('acoustic',ROOT/'scripts/lmmi-train-acoustic.py')
a=importlib.util.module_from_spec(spec);spec.loader.exec_module(a)
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
class Acoustic(unittest.TestCase):
    def test_pipeline(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); notice=root/'notice';notice.write_text('Artificial tones only')
            source={'id':'fixture','url':'local:fixture','license':'test generated','reviewer':'fixture','notice_path':'notice','notice_sha256':digest(notice),'commercial_training_reviewed':True,'identity_policy':'pooled_no_imitation'}
            clips=[]
            for i in range(4):
                t=np.arange(4800)/24000;f=125+i*11
                # Distinct artificial spectral shapes; fixture speaker groups are not humans.
                y=.2*np.sin(2*np.pi*f*t)+.1*np.sin(2*np.pi*4*f*t)+.04*np.sin(2*np.pi*12*f*t)
                p=root/f'{i}.wav'
                with wave.open(str(p),'wb') as w:
                    w.setparams((1,2,24000,0,'NONE','not compressed'));w.writeframes((y*32767).astype('<i2').tobytes())
                clips.append({'source':'fixture','language':'ht-native','split':'test' if i==3 else 'train','speaker_group':f'g{i}','path':p.name,'sha256':digest(p),'alignment':'reviewed','phones':[{'phone':'AOPEN','start_ms':0,'end_ms':200,'stress':1}]})
            m={'version':1,'evidence':'synthetic_fixture','sources':[source],'clips':clips}
            manifest=root/'manifest.json';manifest.write_text(json.dumps(m))
            model=a.fit(manifest); output=root/'model.json';output.write_text(json.dumps(model))
            self.assertEqual(len(model['languages']['ht-native']['AOPEN']),3)
            self.assertFalse('speaker_group' in output.read_text())
            self.assertTrue(all(x['train_speakers']==3 for x in model['languages']['ht-native']['AOPEN']))
            subprocess.run(['node',str(ROOT/'test/lmmi-mission-001-2-acoustic-learning.mjs'),str(output)],check=True)
            clips[0]['alignment']='unreviewed';manifest.write_text(json.dumps(m))
            with self.assertRaisesRegex(ValueError,'alignment'):a.fit(manifest)
if __name__=='__main__':unittest.main()
