"""Engineering checks only; no native-language accuracy claim."""
import hashlib, importlib.util,json,tempfile,unittest,wave,subprocess
from pathlib import Path
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
def load(name,file):
    spec=importlib.util.spec_from_file_location(name,ROOT/'scripts'/file)
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module
a=load('align','lmmi-align-corpus.py');r=load('review','lmmi-review-alignment.py')
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
class Alignment(unittest.TestCase):
    def test_acoustic_boundary(self):
        # Known synthetic feature blocks: edge silence, vowel, unvoiced, silence.
        f=np.concatenate([np.tile([0,0,0,0,0],(12,1)),np.tile([1,1,.02,.3,0],(30,1)),
          np.tile([.8,.01,.94,0,0],(15,1)),np.tile([0,0,0,0,0],(10,1))])
        states=[{'phone':p,'stress':0,'word_index':None,'prior_ms':ms} for p,ms in [('REST',60),('AOPEN',140),('S',100),('REST',60)]]
        phones,score=a.align(states,f,len(f)*10)
        self.assertEqual([p['phone'] for p in phones],['REST','AOPEN','S','REST'])
        self.assertLessEqual(abs(phones[1]['start_ms']-120),20)
        self.assertLessEqual(abs(phones[2]['start_ms']-420),20)
        self.assertEqual(phones[-1]['end_ms'],670)
        self.assertEqual(a.align(states,f,670),(phones,score))
    def test_real_cli_fixture_and_review_gate(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);wav=root/'speech.wav';rate=16000
            t=np.arange(rate//2)/rate
            y=np.r_[np.zeros(1000),.2*np.sin(2*np.pi*160*t),np.zeros(1000)]
            with wave.open(str(wav),'wb') as w:
                w.setparams((1,2,rate,0,'NONE','not compressed'));w.writeframes((y*32767).astype('<i2').tobytes())
            c={'id':'sample','path':wav.name,'sha256':digest(wav),'text':'a','language':'ht-native'}
            inp=root/'input.json';inp.write_text(json.dumps({'version':1,'clips':[c,{**c,'id':'number','text':'15'}]}))
            output=root/'proposal.json';d=a.propose(inp);output.write_text(json.dumps(d))
            self.assertEqual(d['clips'][0]['alignment'],'candidate_unreviewed')
            self.assertFalse(d['training_admitted'])
            self.assertEqual(d['clips'][1]['status'],'blocked')
            p=d['clips'][0]
            self.assertEqual(p['status'],'candidate')
            self.assertEqual(p['phones'][-1]['end_ms'],round(len(y)/rate*1000,3))
            notice=root/'notice';notice.write_text('Synthetic fixture only')
            source={'id':'fixture','license':'test fixture','url':'local:fixture','reviewer':'fixture','notice_path':'notice','notice_sha256':digest(notice),'commercial_training_reviewed':True,'identity_policy':'pooled_no_imitation'}
            reviewed={'id':'sample','source':'fixture','decision':'approved','speaker_metadata_verified':False,'speaker_metadata_reference':'fixture','speaker_group':'g1','split':'train','reviewer':'fixture','audio_sha256':c['sha256'],'transcript_sha256':p['transcript_sha256'],'phones':[q for q in p['phones'] if q['phone']!='REST']}
            review=root/'review.json';receipt={'version':1,'proposal_sha256':digest(output),'evidence':'synthetic_fixture','sources':[source],'clips':[reviewed]}
            review.write_text(json.dumps(receipt))
            with self.assertRaisesRegex(ValueError,'speaker metadata'):r.reviewed_manifest(inp,output,review)
            reviewed['speaker_metadata_verified']=True
            reviewed['performance']={'prompt_id':'same','delivery':'neutral','reviewer':'fixture','matched_recording_gain':True}
            review.write_text(json.dumps(receipt))
            result=r.reviewed_manifest(inp,output,review)
            self.assertEqual(result['clips'][0]['alignment'],'reviewed')
            self.assertEqual(result['evidence'],'synthetic_fixture')
            self.assertEqual(result['clips'][0]['performance'],reviewed['performance'])
            self.assertEqual(result['clips'][0]['review_receipt']['proposal_sha256'],digest(output))
            candidate={**result['clips'][0],'alignment':'candidate_unreviewed'}
            with self.assertRaisesRegex(ValueError,'alignment'):list(a.corpus.observations(candidate,wav))
            reviewed['audio_sha256']='0'*64;review.write_text(json.dumps(receipt))
            with self.assertRaisesRegex(ValueError,'review required'):r.reviewed_manifest(inp,output,review)
if __name__=='__main__':unittest.main()
