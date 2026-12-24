"""End-to-end artificial transition fixture, never human speech quality evidence."""
import importlib.util, hashlib, json, subprocess, tempfile, unittest, wave
from pathlib import Path
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('transitions',ROOT/'scripts/lmmi-train-transitions.py')
t=importlib.util.module_from_spec(spec);spec.loader.exec_module(t)
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
class Transitions(unittest.TestCase):
    def test_fit_render(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);notice=root/'notice';notice.write_text('Artificial test tones only')
            sources=[{'id':'fixture','url':'local:fixture','license':'test generated','reviewer':'fixture','notice_path':notice.name,
              'notice_sha256':digest(notice),'commercial_training_reviewed':True,'identity_policy':'pooled_no_imitation'}]
            clips=[]
            for i in range(4):
                f=130+i*7;rate=24000
                time=np.arange(9600)/rate
                w=np.clip((time-.17)/.065,0,1)**1.7
                y=.18*np.sin(2*np.pi*f*time)+.10*((1-w)*np.sin(2*np.pi*4*f*time)+w*np.sin(2*np.pi*12*f*time))
                p=root/f'{i}.wav'
                with wave.open(str(p),'wb') as out:
                    out.setparams((1,2,rate,0,'NONE','not compressed'));out.writeframes((y*32767).astype('<i2').tobytes())
                clips.append({'source':'fixture','language':'ht-native','split':'test' if i==3 else 'train','speaker_group':f'g{i}',
                    'path':p.name,'sha256':digest(p),'alignment':'reviewed',
                    'phones':[{'phone':'AOPEN','start_ms':0,'end_ms':200,'stress':1},{'phone':'IBASE','start_ms':200,'end_ms':400,'stress':0}]})
            manifest=root/'manifest.json';m={'version':1,'evidence':'synthetic_fixture','sources':sources,'clips':clips}
            manifest.write_text(json.dumps(m))
            model=t.fit(manifest);p=root/'model.json';p.write_text(json.dumps(model))
            pair=model['transitions']['languages']['ht-native']['AOPEN>IBASE']
            self.assertEqual(len(pair['knots']),9)
            self.assertEqual(pair['train_speakers'],3);self.assertEqual(pair['heldout_speakers'],1)
            self.assertTrue(all(np.isfinite(x) for x in pair['heldout'].values()))
            self.assertNotIn('speaker_group',p.read_text())
            self.assertNotEqual(pair['knots'][0]['spectrum_db'],pair['knots'][-1]['spectrum_db'])
            subprocess.run(['node',str(ROOT/'test/lmmi-mission-001-2-transitions.mjs'),str(p)],check=True)
            # Gaps and explicit rests never become learned adjacency.
            altered={**clips[0],'phones':[clips[0]['phones'][0],{'phone':'REST','start_ms':200,'end_ms':220,'stress':0},{**clips[0]['phones'][1],'start_ms':220}]}
            self.assertEqual(list(t.boundary_records(altered,root/clips[0]['path'])),[])
            clips[0]['alignment']='candidate_unreviewed';manifest.write_text(json.dumps(m))
            with self.assertRaisesRegex(ValueError,'alignment'):t.fit(manifest)
if __name__=='__main__':unittest.main()
