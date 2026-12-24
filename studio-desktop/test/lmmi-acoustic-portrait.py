"""Train and render an artificial fixture through the actual engine; no human quality claim."""
import importlib.util, hashlib, json, subprocess, tempfile, unittest, wave, os, sys
from unittest.mock import patch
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
                clips.append({'source':'fixture','language':'en-TT','split':'test' if i==3 else 'train','speaker_group':f'g{i}','path':p.name,'sha256':digest(p),'alignment':'reviewed','phones':[{'phone':'AA','start_ms':0,'end_ms':200,'stress':1}]})
            m={'version':1,'evidence':'synthetic_fixture','sources':[source],'clips':clips}
            manifest=root/'manifest.json';manifest.write_text(json.dumps(m))
            model=a.fit(manifest); output=root/'model.json';output.write_text(json.dumps(model))
            self.assertEqual(len(model['languages']['en-TT']['AA']),3)
            self.assertFalse('speaker_group' in output.read_text())
            self.assertTrue(all(x['train_speakers']==3 for x in model['languages']['en-TT']['AA']))
            reply=root/'render.json'
            subprocess.run(['node',str(ROOT/'test/lmmi-acoustic-portrait.mjs'),str(output),str(reply)],check=True)
            import base64
            rendered=json.loads(reply.read_text())
            for kind in ('dry','mixed'):
                take=rendered[kind]
                pcm=base64.b64decode(take['pcm'],validate=True)
                path=root/(kind+'.wav')
                with wave.open(str(path),'wb') as w:
                    w.setparams((1,2,take['rate'],0,'NONE','not compressed'))
                    w.writeframes(pcm)
                with wave.open(str(path),'rb') as w:
                    self.assertEqual(w.getnframes(),take['phones'][-1][1])
                    self.assertEqual(w.getframerate(),24000)
                    readback=w.readframes(w.getnframes())
                    self.assertEqual(readback,pcm)
                values=np.frombuffer(readback,dtype='<i2')
                self.assertGreater(np.max(np.abs(values.astype(float))),100)
                print(f'SYNTHETIC_FIXTURE {kind} WAV: {len(values)} samples sha256:{digest(path)}')
            # Production CLI must not accept the fixture even if the caller adds an opt-in flag.
            bad=subprocess.run(['node',str(ROOT/'web/lmmi-portrait.mjs')],
                input=json.dumps(dict(cue=dict(text='ah',accent='trinidadEnglish',emotion='neutral',pace=160,f0Hz=154,breathinessNorm=.12),
                                      cadence={},unit=None,acousticModel=model,allowFixture=True)),
                text=True,capture_output=True)
            self.assertNotEqual(bad.returncode,0)
            self.assertIn('Reviewed pooled acoustic',bad.stderr)
            sys.path.insert(0,str(ROOT))
            from dialogue.lmmi_portrait import render
            cue=dict(text='ah',accent='trinidadEnglish',emotion='neutral',pace=160,f0Hz=154,
                     breathinessNorm=.12,spectralTiltDbOct=-12,vocalWeightNorm=.5,hnrDb=17,jitterPct=.3,shimmerDb=.2)
            with patch.dict(os.environ,{'LIGHTEK_LMMI_ACOUSTIC_MODEL':str(output)}):
                with self.assertRaisesRegex(ValueError,'unavailable or invalid'):
                    render(cue,{})
            with patch.dict(os.environ,{'LIGHTEK_LMMI_ACOUSTIC_MODEL':str(root/'missing.json')}):
                with self.assertRaisesRegex(ValueError,'unavailable or invalid'):
                    render(cue,{})
            with patch.dict(os.environ,{'LIGHTEK_LMMI_ACOUSTIC_MODEL':''}):
                legacy=render(cue,{})
                self.assertIn('LMMI vocal tract',legacy['dry']['provider'])
                self.assertEqual(len(base64.b64decode(legacy['dry']['pcm'])),legacy['dry']['phones'][-1][1]*2)
            clips[0]['alignment']='unreviewed';manifest.write_text(json.dumps(m))
            with self.assertRaisesRegex(ValueError,'alignment'):a.fit(manifest)
if __name__=='__main__':unittest.main()
