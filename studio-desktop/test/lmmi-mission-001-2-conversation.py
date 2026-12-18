"""Artificial pitched phrases for code verification, not listening evidence."""
import hashlib, importlib.util, json, subprocess, tempfile, unittest, wave
from pathlib import Path
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('conversation',ROOT/'scripts/lmmi-train-conversation.py')
cv=importlib.util.module_from_spec(spec);spec.loader.exec_module(cv)
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
class Conversation(unittest.TestCase):
    def test_fit_and_render(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);notice=root/'notice';notice.write_text('Artificial tones only')
            sources=[{'id':'fixture','url':'local:fixture','license':'test generated','reviewer':'fixture','notice_path':notice.name,
                'notice_sha256':digest(notice),'commercial_training_reviewed':True,'identity_policy':'pooled_no_imitation'}]
            clips=[]
            for i in range(4):
                rate=24000;gap=330+i*10;duration=800
                time=np.arange(rate*duration//1000)/rate
                pitch=(130+i*7)*2**((3-6*time/.8)/12)
                phase=2*np.pi*np.cumsum(pitch)/rate
                y=(.12+.06*np.sin(np.pi*time/.8))*(np.sin(phase)+.2*np.sin(phase*3))
                samples=np.r_[y,np.zeros(rate*gap//1000),y]
                path=root/f'{i}.wav'
                with wave.open(str(path),'wb') as out:
                    out.setparams((1,2,rate,0,'NONE','not compressed'));out.writeframes((samples*32767).astype('<i2').tobytes())
                phones=[]
                for start in (0,duration+gap):
                    for ph,a,b in [('AOPEN',0,400),('IBASE',400,800)]:
                        phones.append({'phone':ph,'start_ms':start+a,'end_ms':start+b,'stress':int(ph=='AOPEN')})
                    if start==0:phones.append({'phone':'REST','start_ms':duration,'end_ms':duration+gap,'stress':0})
                clips.append({'source':'fixture','language':'ht-native','split':'test' if i==3 else 'train','speaker_group':f'g{i}',
                    'path':path.name,'sha256':digest(path),'alignment':'reviewed','phones':phones})
            m={'version':1,'evidence':'synthetic_fixture','sources':sources,'clips':clips}
            manifest=root/'manifest.json';manifest.write_text(json.dumps(m))
            model=cv.fit(manifest);target=model['conversation']['languages']['ht-native']
            self.assertEqual(target['train_speakers'],3);self.assertEqual(target['heldout_speakers'],1)
            self.assertEqual(target['pause']['ms'],340)
            self.assertGreater(target['pitch_st'][0],target['pitch_st'][-1])
            self.assertLess(target['heldout']['pitch_mae_st'],target['heldout']['flat_pitch_mae_st'])
            model_path=root/'model.json';model_path.write_text(json.dumps(model))
            self.assertNotIn('speaker_group',model_path.read_text())
            subprocess.run(['node',str(ROOT/'test/lmmi-mission-001-2-conversation.mjs'),str(model_path)],check=True)
            clips[0]['alignment']='candidate_unreviewed';manifest.write_text(json.dumps(m))
            with self.assertRaisesRegex(ValueError,'alignment'):cv.fit(manifest)
if __name__=='__main__':unittest.main()
