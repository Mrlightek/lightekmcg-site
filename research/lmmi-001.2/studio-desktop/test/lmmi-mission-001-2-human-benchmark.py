"""Synthetic unit fixtures only, never evidence of human speech or listening quality."""
import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
import wave
import numpy as np
spec=importlib.util.spec_from_file_location('benchmark',Path(__file__).resolve().parents[1]/'scripts/lmmi-human-benchmark.py')
b=importlib.util.module_from_spec(spec);spec.loader.exec_module(b)

def write(path,value):
    path.write_text(json.dumps(value))
def tone(path,ms,freq=170):
    with wave.open(str(path),'wb') as w:
        w.setparams((1,2,24000,0,'NONE','not compressed'))
        t=np.arange(ms*24)/24000
        w.writeframes((np.sin(2*np.pi*freq*t)*6000).astype('<i2').tobytes())
def phones(ms):
    return [{'phone':'AOPEN','stress':1,'start_ms':0,'end_ms':ms},
            {'phone':'AOPEN','stress':0,'start_ms':ms+80,'end_ms':2*ms+80}]
class BenchmarkTest(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory(); self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name); self.lang='en-TT'
        self.manifest=self.root/'en-TT-manifest.json';self.model=self.root/'en-TT-model.json';self.registry=self.root/'registry.json'
        notice=self.root/'notice.txt';notice.write_text('Test fixture only, not human speech.')
        self.state={'version':1,'evidence':'reviewed_speech','speakers':{},'clips':{},'training':{}}
        self.m={'version':1,'evidence':'reviewed_speech','sources':[{'id':'fixture','license':'fixture','url':'local:fixture','reviewer':'fixture','commercial_training_reviewed':True,'identity_policy':'pooled_no_imitation','notice_path':notice.name,'notice_sha256':b.sha(notice)}],'clips':[]}
        for i in range(6):
            speaker='fixture-speaker-'+str(min(i,4));split='train' if i<3 else 'test'
            self.state['speakers'][speaker]={'split':split,'language':self.lang,'reviewer':'fixture','consent_reference':'fixture'}
            path=self.root/f'{i}.wav';tone(path,400,140+i*13)
            line='Test fixture '+str(i); h=b.text_sha(line)
            item={'source':'fixture','language':self.lang,'split':split,'speaker_group':speaker,'sha256':b.sha(path),'path':path.name,'alignment':'reviewed','phones':phones(160),'review_receipt':{'reviewer':'fixture','speaker_metadata_reference':'fixture','transcript_sha256':h}}
            self.m['clips'].append(item)
            self.state['clips'][str(i)]={'language':self.lang,'speaker':speaker,'status':'reviewed','path':path.name,'sha256':item['sha256'],'text':line,'transcript_review':{'text_sha256':h},'admitted':item}
        self.save()
    def save(self):
        write(self.manifest,self.m)
        write(self.model,{'evidence':self.m['evidence'],'kind':'lmmi-pooled-acoustic','acceptance':'research_only','corpus_sha256':b.sha(self.manifest)})
        self.state['training'][self.lang]={'status':'research_model','model_sha256':b.sha(self.model),'corpus_sha256':b.sha(self.manifest)}
        write(self.registry,self.state)
    def renderer(self,req,path):
        active=req['useImmersion'];ms=160 if active else 100
        tone(path,2*ms+80)
        seg=[{'phone':'AOPEN','stress':1,'startMs':0,'ms':ms},{'phone':'REST','stress':0,'startMs':ms,'ms':80},{'phone':'AOPEN','stress':0,'startMs':ms+80,'ms':ms}]
        f=req['voiceDesign']['family'];seed=req['voiceDesign']['seed']
        return {'voiceIdentity':{'identity':{'id':f'original-{f}-{seed}'},'profile':{'foundation':'lower' if f=='male' else 'higher'}},'corpus_sha256':b.sha(self.manifest),'founder_acceptance':False,
                'plan':{'text':req['speech']['text'],'segments':seg,'acousticGenerator':{'language':self.lang,'evidence':'reviewed_speech','acceptance':'research_only','seed':58169,'immersionCoverage':[{'matchedTiming':2 if active else 0,'learnedBoundaries':0,'evidence':'reviewed_speech' if active else 'no_immersion_model'}]}}}
    def test_pairing_and_private_report(self):
        r=b.run(self.root,self.lang,2,renderer=self.renderer)
        self.assertEqual(r['paired_cases'],4);self.assertFalse(r['independent_test'])
        for family in b.FAMILIES:
            m=r['comparisons'][family]['duration_mae_ms']
            self.assertEqual((m['baseline'],m['immersion']),(60,0))
        self.assertNotIn('fixture-speaker',json.dumps(r)); self.assertNotIn('Test fixture',json.dumps(r))
        self.assertEqual(list((self.root/'auditions').iterdir()),[])
    def test_fixture_rejected(self):
        self.state['evidence']=self.m['evidence']='synthetic_fixture';self.save()
        with self.assertRaisesRegex(ValueError,'requires reviewed speech'):b.run(self.root,self.lang,2,renderer=self.renderer)
    def test_revoked_or_changed_clip_rejected(self):
        del self.state['clips']['5'];write(self.registry,self.state)
        with self.assertRaisesRegex(ValueError,'differ'):b.load_inputs(self.root,self.lang)
    def test_hash_rejected(self):
        tone(self.root/'4.wav',400,300)
        with self.assertRaisesRegex(ValueError,'hash mismatch'):b.load_inputs(self.root,self.lang)
    def test_transcript_rejected(self):
        self.state['clips']['4']['text']='Changed';write(self.registry,self.state)
        with self.assertRaisesRegex(ValueError,'alignment'):b.load_inputs(self.root,self.lang)
    def test_balanced_selection(self):
        groups,_=b.load_inputs(self.root,self.lang)
        picks=b.balanced(groups,2)
        self.assertEqual(len({x[1]['speaker_group'] for x in picks}),2)
    def test_renderer_failure(self):
        def fail(req,path):raise subprocess.CalledProcessError(1,'fixture')
        r=b.run(self.root,self.lang,2,renderer=fail);self.assertEqual(r['paired_cases'],0)
        self.assertEqual(r['comparisons']['male']['duration_mae_ms']['status'],'insufficient_paired_speakers')
    def test_phone_mismatch(self):
        ref=b.measure(self.m['clips'][0],self.root/'0.wav')
        changed={**ref,'labels':['OTHER','AOPEN']}
        r=b.compare(ref,changed);self.assertEqual(r['planned_phone_error_rate'],.5);self.assertIsNone(r['spectrum_mae_db'])
    def test_common_pitch(self):
        ref=b.measure(self.m['clips'][0],self.root/'0.wav')
        x={**ref,'prosody':[[0,None,0,0],[0,None,None,0]]}
        y={**ref,'prosody':[[0,0,None,0],[0,None,None,0]]}
        metrics=b.compare_pair(ref,x,y)
        self.assertTrue(all(m['relative_pitch_mae_st'] is None for m in metrics.values()))
    def test_speaker_weight(self):
        rows=[]
        for speaker,values in [('a',[0,0,0]),('b',[10])]:
            for value in values:
                rows.append({'speaker':speaker,'voice':'male','metrics':{c:{m:value for m in b.METRICS} for c in b.CONDITIONS}})
        self.assertEqual(b.aggregate(rows)['male']['duration_mae_ms']['baseline'],5)
    def test_wrong_identity_rejected(self):
        def bad(req,path):
            r=self.renderer(req,path);r['voiceIdentity']['identity']['id']='other';return r
        with self.assertRaisesRegex(ValueError,'provenance'):b.run(self.root,self.lang,2,renderer=bad)
if __name__=='__main__':unittest.main()
