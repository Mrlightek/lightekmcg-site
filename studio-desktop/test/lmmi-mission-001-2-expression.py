"""Synthetic paired performance studies: integration checks, never voice-quality evidence."""
import hashlib,importlib.util,json,subprocess,tempfile,unittest,wave
from pathlib import Path
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('expression',ROOT/'scripts/lmmi-train-expression.py')
ex=importlib.util.module_from_spec(spec);spec.loader.exec_module(ex)
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
class Expression(unittest.TestCase):
    def test_paired_fit(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);notice=root/'notice';notice.write_text('Fixture tones only')
            sources=[{'id':'fixture','url':'local:fixture','license':'test generated','reviewer':'fixture','notice_path':notice.name,
                'notice_sha256':digest(notice),'commercial_training_reviewed':True,'identity_policy':'pooled_no_imitation'}]
            clips=[]
            for i in range(4):
                for delivery in ('neutral','joyful'):
                    joyful=delivery=='joyful';rate=24000;duration=600 if joyful else 800
                    time=np.arange(rate*duration//1000)/rate
                    f0=(125+i*9)*2**((3*joyful+(2+joyful)*(1-2*time/(duration/1000)))/12)
                    phase=2*np.pi*np.cumsum(f0)/rate
                    y=(.16 if joyful else .1)*(np.sin(phase)+.15*np.sin(3*phase))
                    path=root/f'{i}-{delivery}.wav'
                    with wave.open(str(path),'wb') as out:
                        out.setparams((1,2,rate,0,'NONE','not compressed'));out.writeframes((y*32767).astype('<i2').tobytes())
                    clips.append({'source':'fixture','language':'ht-native','split':'test' if i==3 else 'train','speaker_group':f'g{i}',
                        'path':path.name,'sha256':digest(path),'alignment':'reviewed','phones':[
                        {'phone':'AOPEN','start_ms':0,'end_ms':duration//2,'stress':1},
                        {'phone':'IBASE','start_ms':duration//2,'end_ms':duration,'stress':0}],
                        'performance':{'prompt_id':'same','delivery':delivery,'reviewer':'fixture','matched_recording_gain':True}})
            manifest=root/'manifest.json';m={'version':1,'evidence':'synthetic_fixture','sources':sources,'clips':clips}
            manifest.write_text(json.dumps(m));model=ex.fit(manifest)
            t=model['expression']['languages']['ht-native']['joyful']
            self.assertEqual(t['train_speakers'],3);self.assertEqual(t['heldout_speakers'],1)
            self.assertAlmostEqual(t['duration_scale'],.75);self.assertGreater(t['pitch_offset_st'],2)
            self.assertGreater(t['energy_offset_db'],3)
            self.assertLess(t['heldout']['pitch_offset_st']['mae'],t['heldout']['pitch_offset_st']['neutral_baseline_mae'])
            self.assertEqual(model['corpus_sha256'],digest(manifest))
            p=root/'model.json';p.write_text(json.dumps(model))
            self.assertNotIn('speaker_group',p.read_text())
            subprocess.run(['node',str(ROOT/'test/lmmi-mission-001-2-expression.mjs'),str(p)],check=True)
            clips[1]['performance']['matched_recording_gain']=False;manifest.write_text(json.dumps(m))
            with self.assertRaisesRegex(ValueError,'recording gain'):ex.fit(manifest)
if __name__=='__main__':unittest.main()
