"""Mock local receipt integrity only; no reviewed human evidence."""
import importlib.util, json, tempfile, unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location('core',Path(__file__).resolve().parents[1]/'scripts/lmmi-caribbean-corpus.py')
core=importlib.util.module_from_spec(spec);spec.loader.exec_module(core)

class DiagnosisReceipts(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.folder=Path(self.tmp.name);self.source=self.folder/'male.wav'
        self.source.write_bytes(b'mock source')
        self.candidate=self.folder/'male.wav.candidate.wav'
        self.receipt=self.folder/'male.wav.self-diagnosis.json'
        self.report={'evidence':'signal_measurement_only','rendererEvidence':'reviewed_speech',
                     'sourceSha256':core.sha(self.source.read_bytes()),'candidateSha256':None,
                     'releaseAuthorized':False,'founderAcceptance':False,'status':'no_supported_repair'}
    def save(self):self.receipt.write_text(json.dumps(self.report))
    def test_no_candidate(self):
        self.save();self.assertEqual(core.audition_diagnosis(self.folder,'male'),{'status':'no_supported_repair','candidate':False})
    def test_candidate_and_tampering(self):
        self.candidate.write_bytes(b'mock candidate')
        self.report.update(status='signal_repair_candidate',candidateSha256=core.sha(self.candidate.read_bytes()))
        self.save();self.assertTrue(core.audition_diagnosis(self.folder,'male')['candidate'])
        self.candidate.write_bytes(b'changed')
        with self.assertRaises(ValueError):core.audition_diagnosis(self.folder,'male')
    def test_wrong_source_and_status(self):
        self.save();self.source.write_bytes(b'changed')
        with self.assertRaises(ValueError):core.audition_diagnosis(self.folder,'male')
        self.report.update(sourceSha256=core.sha(self.source.read_bytes()),releaseAuthorized=True);self.save()
        with self.assertRaises(ValueError):core.audition_diagnosis(self.folder,'male')
    def test_missing_candidate_and_fixture(self):
        self.report.update(status='signal_repair_candidate',candidateSha256='bad');self.save()
        with self.assertRaises(ValueError):core.audition_diagnosis(self.folder,'male')
        self.report.update(status='no_supported_repair',candidateSha256=None,rendererEvidence='synthetic_fixture');self.save()
        with self.assertRaises(ValueError):core.audition_diagnosis(self.folder,'male')
if __name__=='__main__':unittest.main()
