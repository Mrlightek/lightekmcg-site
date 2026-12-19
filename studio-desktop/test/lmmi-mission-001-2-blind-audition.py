"""Synthetic mock renderer tests only; no human speech or acceptance evidence."""
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
import numpy as np

path=Path(__file__).resolve().parent/"lmmi-blind-audition.py"
if not path.exists():path=Path(__file__).resolve().parents[1]/"scripts/lmmi-blind-audition.py"
spec=importlib.util.spec_from_file_location("blind",path)
b=importlib.util.module_from_spec(spec);spec.loader.exec_module(b)

PLAN={"variety":"ht-native","prompts":[{"id":f"p{i}","text":f"Novel phrase {i}","variants":[]} for i in range(3)]}

class FakeCorpus:
    evidence="reviewed_speech"  # mock metadata only, NEVER used with real CLI
    def __init__(self,root):
        self.root=root;self.state_path=root/"registry.json";self.state_path.write_text("{}")
        model=root/"ht-native-model.json"
        model.write_text(json.dumps({"evidence":"reviewed_speech","acceptance":"research_only","corpus_sha256":"fake"}))
        self.state={"training":{"ht-native":{"status":"research_model","model_sha256":b.digest(model)}},"clips":{}}
        self.count=0
    def audition(self,lang,text):
        self.count+=1;folder=self.root/"auditions"/str(self.count);folder.mkdir()
        for voice in b.FAMILIES:
            req={"speech":{"text":text},"voiceDesign":{"family":voice},"requireLearnedTransitions":True,
                 "requireLearnedConversation":True,"requireLearnedImmersion":True}
            path=folder/(voice+".json");path.write_text(json.dumps(req));self.render(path,folder/(voice+".wav"))
        return {"folder":folder.name}
    def render(self,request,out):
        req=json.loads(request.read_text());condition=req.get("useImmersion",True)
        family=req["voiceDesign"]["family"]
        x=np.arange(4800)/24000
        b.write_pcm(out,(.2 if condition else .1)*np.sin(2*np.pi*(120 if family=="male" else 210)*x))
        r={"plan":{"text":req["speech"]["text"],"acousticGenerator":{"evidence":"reviewed_speech","acceptance":"research_only",
            "seed":58169,"immersionCoverage":[{"matchedTiming":int(condition),"learnedBoundaries":0,
            "evidence":"reviewed_speech" if condition else "no_immersion_model"}]}},
            "voiceIdentity":{"family":family},"corpus_sha256":"fake","founder_acceptance":False}
        Path(str(out)+".receipt.json").write_text(json.dumps(r))

class TestBlind(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name);self.c=FakeCorpus(self.root)
    def test_packet(self):
        folder=b.build(self.c,PLAN,render=self.c.render)
        public=folder/"listener";private=folder/"private"
        manifest=json.loads((private/"manifest.json").read_text());r=json.loads((private/"receipt.json").read_text())
        self.assertEqual(len(manifest),12);self.assertEqual(len(list(public.glob("*.wav"))),12)
        self.assertEqual(len(set(t["trial_id"] for t in manifest)),12)
        html=(public/"index.html").read_text()
        self.assertNotIn("Novel phrase",html);self.assertNotIn("immersion",html);self.assertNotIn("female",html)
        self.assertEqual(set(p.name for p in public.iterdir()),{"index.html",*(t["trial_id"]+".wav" for t in manifest)})
        for t in r["trials"]:
            path=public/(t["trial_id"]+".wav");self.assertEqual(b.digest(path),t["listener_sha256"])
            x=b.read_pcm(path);self.assertAlmostEqual(float(np.sqrt(np.mean(x*x))),r["rms_target"],places=4)
        self.assertFalse(r["release_authorized"])
        self.assertEqual(list((self.root/"auditions").iterdir()),[folder])
    def test_score_packet(self):
        folder=b.build(self.c,PLAN,render=self.c.render)
        m=json.loads((folder/"private/manifest.json").read_text())
        response=self.root/"responses.json"
        response.write_text(json.dumps([{"trial_id":t["trial_id"],"listener_id":"one","transcript":t["references"][0],
            "intelligibility":4,"naturalness":4,"regional_credibility":4,"continuity":4} for t in m]))
        r=b.score_packet(folder,[response],self.root)
        self.assertEqual(len(r["groups"]),4)
        self.assertTrue(all(g["pilot_status"]=="insufficient_evidence" for g in r["groups"]))
        wav=next((folder/"listener").glob("*.wav"));wav.write_bytes(b"tampered")
        with self.assertRaises(ValueError):b.score_packet(folder,[response],self.root)
    def test_candidate_packet(self):
        candidate=self.root/"candidate.json"
        candidate.write_text(json.dumps({"evidence":"reviewed_speech","acceptance":"research_only","corpus_sha256":"fake","correction":"mock"}))
        original=b.digest(self.root/"ht-native-model.json")
        folder=b.build(self.c,PLAN,render=self.c.render,alternative_model=candidate)
        private=folder/"private"
        m=json.loads((private/"manifest.json").read_text())
        self.assertEqual({t["condition"] for t in m},{"immersion","candidate"})
        self.assertEqual(b.digest(private/"candidate-model.json"),b.digest(candidate))
        self.assertEqual(b.digest(self.root/"ht-native-model.json"),original)
        response=self.root/"responses.json"
        response.write_text(json.dumps([{"trial_id":t["trial_id"],"listener_id":"one","transcript":t["references"][0],
            "intelligibility":4,"naturalness":4,"regional_credibility":4,"continuity":4} for t in m]))
        b.checked_packet(folder,[response],self.root)
        (private/"candidate-model.json").write_text("{}")
        with self.assertRaises(ValueError):b.checked_packet(folder,[response],self.root)
    def test_missing_and_fixture(self):
        self.c.evidence="synthetic_fixture"
        with self.assertRaises(ValueError):b.build(self.c,PLAN)
        self.c.evidence="reviewed_speech";self.c.state["training"]={}
        with self.assertRaises(ValueError):b.build(self.c,PLAN)
        self.assertFalse((self.root/"auditions").exists())
    def test_duplicate_prompt_and_novelty(self):
        with self.assertRaises(ValueError):b.validate_plan({"variety":"ht-native","prompts":[PLAN["prompts"][0]]*3})
        self.c.state["clips"]={"a":{"language":"ht-native","text":"NOVEL phrase 0!"}}
        with self.assertRaises(ValueError):b.build(self.c,PLAN)
    def test_failure_atomic(self):
        def fail(req,out):raise RuntimeError("unsupported coverage")
        with self.assertRaises(RuntimeError):b.build(self.c,PLAN,render=fail)
        self.assertEqual(list((self.root/"auditions").iterdir()),[])
    def test_model_changed_and_mismatched(self):
        def tamper(req,out):
            self.c.render(req,out);(self.root/"ht-native-model.json").write_text("changed")
        with self.assertRaises(ValueError):b.build(self.c,PLAN,render=tamper)
        self.assertEqual(list((self.root/"auditions").iterdir()),[])
    def test_gain_and_clipping(self):
        target, x=b.match_gain([np.array([.01,-.01]),np.array([.5,-.5])])
        self.assertAlmostEqual(target,.08)
        self.assertTrue(all(np.max(abs(y))<=.95 for y in x))
        p=self.root/"clipped.wav";b.write_pcm(p,np.ones(10))
        with self.assertRaises(ValueError):b.read_pcm(p)

if __name__=="__main__":unittest.main()
