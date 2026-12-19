"""Engineering fixtures only: no human speech or human naturalness evidence."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('independent',Path(__file__).resolve().parents[1]/'scripts/lmmi-independent-voice-validation.py')
z=importlib.util.module_from_spec(spec);spec.loader.exec_module(z)
spec=importlib.util.spec_from_file_location('bench_test',Path(__file__).with_name('lmmi-mission-001-2-human-benchmark.py'))
t=importlib.util.module_from_spec(spec);spec.loader.exec_module(t)

class IndependentTest(unittest.TestCase):
    save=t.BenchmarkTest.save
    def setUp(self):
        t.BenchmarkTest.setUp(self)
        self.vault_temp=tempfile.TemporaryDirectory();self.addCleanup(self.vault_temp.cleanup)
        self.vault=Path(self.vault_temp.name)
        self.folder=z.freeze(self.root,self.lang,True)
        self.manifest_data={'version':1,'evidence':'reviewed_speech','language':self.lang,
                            'freeze_sha256':z.digest(self.folder/'freeze.json'),'never_used_in_training_or_tuning':True,
                            'evaluator':'mock evaluator only','clips':[]}
        for i in range(3):
            path=self.vault/f'{i}.wav';t.tone(path,400,250+i*25)
            self.manifest_data['clips'].append({'id':'eval-'+str(i),'speaker_code':'eval-speaker-'+str(i),
                'consent_reference':'mock independent consent '+str(i),'conversation_id':'conv-'+str(i),
                'conversation_sha256':z.b.text_sha('mock conversation '+str(i)),
                'text':'Novel fixture sentence '+str(i),'path':path.name,'sha256':z.digest(path),
                'reviewer':'mock reviewer','adult_consent_for_private_listening':True,'transcript_reviewed':True,
                'source_kind':'natural_conversation'})
        self.save_vault()
    def save_vault(self):t.write(self.vault/'evaluation.json',self.manifest_data)
    def frozen(self):
        f=z.check_freeze(self.root,self.folder);f['freeze_sha256']=z.digest(self.folder/'freeze.json');return f
    def render(self,req,path):return t.BenchmarkTest.renderer(self,req,path)
    def run_prepare(self):return z.prepare(self.root,self.folder,self.vault,render=self.render)
    def test_packet_and_score(self):
        folder=self.run_prepare();entries=z.read(folder/'private/manifest.json')
        self.assertEqual(len(entries),9)
        self.assertEqual({(e['voice'],e['condition']) for e in entries},{('human','reference'),('male','generated'),('female','generated')})
        self.assertEqual(len(list((folder/'listener').glob('*.wav'))),9)
        self.assertNotIn('Novel fixture', (folder/'listener/index.html').read_text())
        self.assertNotIn('eval-speaker',json.dumps(entries))
        responses=[]
        for i in range(5):
            for e in entries:responses.append({'trial_id':e['trial_id'],'listener_id':'mock-listener-'+str(i),'transcript':e['references'][0],**{k:4 for k in z.scorer.RATINGS}})
        resp=self.vault/'mock-responses.json';t.write(resp,responses)
        report=z.score(self.root,self.folder,self.vault,[resp])
        self.assertEqual(report['complete_packet_listeners'],5)
        self.assertTrue(all(g['pilot_status']=='meets_proposed_scores' for g in report['groups']))
        self.assertFalse(report['release_authorized']);self.assertTrue(report['pilot_only'])
        # Removing a full-packet response excludes that listener from all groups.
        t.write(resp,responses[:-1]);report=z.score(self.root,self.folder,self.vault,[resp])
        self.assertEqual(report['complete_packet_listeners'],4)
        self.assertTrue(all(g['pilot_status']=='insufficient_evidence' for g in report['groups']))
        # Altering the generated listening audio invalidates scoring.
        (folder/'listener'/(entries[0]['trial_id']+'.wav')).write_bytes(b'changed')
        with self.assertRaisesRegex(ValueError,'PCM changed'):z.score(self.root,self.folder,self.vault,[resp])
    def test_freeze_is_one_time(self):
        self.run_prepare()
        with self.assertRaisesRegex(ValueError,'already prepared'):self.run_prepare()
        with self.assertRaises(FileExistsError):z.freeze(self.root,self.lang,True)
    def test_synthetic_vault_rejected(self):
        self.manifest_data['evidence']='synthetic_fixture';self.save_vault()
        with self.assertRaisesRegex(ValueError,'human-only'):self.run_prepare()
    def test_training_speaker_overlap(self):
        self.manifest_data['clips'][0]['speaker_code']='fixture-speaker-0';self.save_vault()
        with self.assertRaisesRegex(ValueError,'overlaps'):self.run_prepare()
    def test_consent_overlap(self):
        self.manifest_data['clips'][0]['consent_reference']='fixture';self.save_vault()
        with self.assertRaisesRegex(ValueError,'overlaps'):self.run_prepare()
    def test_audio_overlap(self):
        self.manifest_data['clips'][0]['conversation_sha256']=z.digest(self.root/'0.wav');self.save_vault()
        with self.assertRaisesRegex(ValueError,'overlaps'):self.run_prepare()
    def test_text_overlap_even_other_profile(self):
        self.manifest_data['clips'][0]['variants']=['Test fixture 0'];self.save_vault()
        with self.assertRaisesRegex(ValueError,'Repeated'):self.run_prepare()
    def test_distinct_conversations(self):
        self.manifest_data['clips'][1]['conversation_id']=self.manifest_data['clips'][0]['conversation_id'];self.save_vault()
        with self.assertRaisesRegex(ValueError,'distinct'):self.run_prepare()
    def test_permission_required(self):
        self.manifest_data['clips'][0]['adult_consent_for_private_listening']=False;self.save_vault()
        with self.assertRaisesRegex(ValueError,'permission'):self.run_prepare()
    def test_audio_integrity(self):
        t.tone(self.vault/'0.wav',400,300)
        with self.assertRaisesRegex(ValueError,'hash mismatch'):self.run_prepare()
    def test_model_change_rejected(self):
        data=z.read(self.model);data['unexpected']=True;t.write(self.model,data)
        with self.assertRaises(ValueError):self.run_prepare()
    def test_same_root_rejected(self):
        with self.assertRaisesRegex(ValueError,'separate'):z.inputs(self.root,self.root,self.frozen())
    def test_freeze_attestation(self):
        with self.assertRaisesRegex(ValueError,'Confirm'):z.freeze(self.root,self.lang,False)
    def test_runtime_change(self):
        with patch.object(z,'runtime_hash',return_value='changed'):
            with self.assertRaisesRegex(ValueError,'runtime changed'):self.run_prepare()
    def test_refuse_wrong_renderer(self):
        def wrong(req,path):
            r=self.render(req,path);r['plan']['acousticGenerator']['evidence']='synthetic_fixture';return r
        with self.assertRaisesRegex(ValueError,'provenance'):z.prepare(self.root,self.folder,self.vault,render=wrong)
        self.assertFalse((self.folder/'packet').exists())
    def test_revoked_reference_invalidates_score(self):
        self.run_prepare();self.manifest_data['clips'][0]['adult_consent_for_private_listening']=False;self.save_vault()
        with self.assertRaisesRegex(ValueError,'permission'):z.score(self.root,self.folder,self.vault,[])
if __name__=='__main__':unittest.main()
