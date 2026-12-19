"""Artificial receipts and ratings; no human speech or observed naturalness."""
import importlib.util
from pathlib import Path
import unittest
import copy

path=Path(__file__).resolve().parent/"lmmi-adaptive-vocal.py"
if not path.exists():path=Path(__file__).resolve().parents[1]/"scripts/lmmi-adaptive-vocal.py"
spec=importlib.util.spec_from_file_location("adaptive",path)
a=importlib.util.module_from_spec(spec);spec.loader.exec_module(a)

KEY="A>B"
MODEL={"evidence":"reviewed_speech","acceptance":"research_only","corpus_sha256":"fixture", "immersion":{"languages":{"ht-native":{"timing":{"#|A|1|B":{},"#|C|1|D":{},"#|E|1|F":{}},"boundaries":{KEY:{}}}}}}
def fixture(validate=False):
    m=[];rows=[];records=[]
    conditions=("immersion","candidate") if validate else ("baseline","immersion")
    for i in range(3):
        for voice in a.b.FAMILIES:
            for cond in conditions:
                tid=f"t{i}-{voice}-{cond}"
                # target A>B occurs in two failing lines; timing contexts differ
                segs=([{"phone":"C","stress":1},{"phone":"D","stress":0},{"phone":"A","stress":0},{"phone":"B","stress":0}] if i==0
                      else [{"phone":"E","stress":1},{"phone":"F","stress":0},{"phone":"A","stress":0},{"phone":"B","stress":0}] if i==1
                      else [{"phone":"C","stress":1},{"phone":"D","stress":0},{"phone":"E","stress":1},{"phone":"F","stress":0}])
                text=("fresh" if validate else "discovery")+f" words {i}"
                m.append(dict(trial_id=tid,variety="ht-native",voice=voice,condition=cond,prompt_id=f"p{i}",references=[text]))
                worse=i<2 and cond=="immersion"
                for j in range(5):
                    rows.append(dict(trial_id=tid,listener_id=("new" if validate else "old")+str(j),transcript="wrong" if worse else text,
                                     intelligibility=3 if worse else 4,naturalness=3 if worse else 4,regional_credibility=4,continuity=4))
                records.append(dict(trial_id=tid,raw_sha256=tid if i<2 else "same-control-"+voice,
                    renderer_receipt={"plan":{"segments":segs,"acousticGenerator":{"language":"ht-native","evidence":"reviewed_speech"}},"corpus_sha256":"fixture"}))
    return m,rows,{"trials":records}

class Adaptive(unittest.TestCase):
    def test_candidate_one_target_and_unchanged_base(self):
        m,rows,r=fixture();report,c=a.propose(m,rows,r,MODEL)
        self.assertEqual(report["status"],"candidate_requires_validation")
        self.assertEqual(report["correction"]["key"],KEY)
        expected=copy.deepcopy(MODEL);del expected["immersion"]["languages"]["ht-native"]["boundaries"][KEY]
        self.assertEqual(c,expected);self.assertIn(KEY,MODEL["immersion"]["languages"]["ht-native"]["boundaries"])
    def test_fresh_paired_improvement(self):
        report,_=a.propose(*fixture(),MODEL)
        v=a.evaluate(report,*fixture(True),MODEL)
        self.assertEqual(v["status"],"research_candidate_preferred");self.assertFalse(v["release_authorized"])
    def test_regression_blocks_one_voice(self):
        report,_=a.propose(*fixture(),MODEL)
        m,rows,r=fixture(True)
        for row in rows:
            if "female-candidate" in row["trial_id"]:row["continuity"]=1
        self.assertEqual(a.evaluate(report,m,rows,r,MODEL)["status"],"retain_current")
    def test_reused_listener_or_prompt(self):
        report,_=a.propose(*fixture(),MODEL)
        m,rows,r=fixture(True);rows[0]["listener_id"]="old0"
        with self.assertRaises(ValueError):a.evaluate(report,m,rows,r,MODEL)
        m,rows,r=fixture(True);m[0]["references"]=["discovery words 0"]
        with self.assertRaises(ValueError):a.evaluate(report,m,rows,r,MODEL)
    def test_insufficient_complete_listeners(self):
        m,rows,r=fixture()
        with self.assertRaises(ValueError):a.propose(m,rows[:-1],r,MODEL)
    def test_no_evidence_or_tied_correlation(self):
        m,rows,r=fixture()
        for row in rows:row.update(transcript=next(t["references"][0] for t in m if t["trial_id"]==row["trial_id"]),naturalness=4)
        self.assertIsNone(a.propose(m,rows,r,MODEL)[1])
        m,rows,r=fixture();model=copy.deepcopy(MODEL)
        model["immersion"]["languages"]["ht-native"]["timing"]["C|A|0|B"]={}
        # Add a tied key to both failing prompts, but not the control.
        model["immersion"]["languages"]["ht-native"]["timing"]["A|B|0|#"]={}
        self.assertIsNone(a.propose(m,rows,r,model)[1])
    def test_unchanged_or_unexpected_waveform(self):
        report,_=a.propose(*fixture(),MODEL);m,rows,r=fixture(True)
        r["trials"][1]["raw_sha256"]=r["trials"][0]["raw_sha256"]
        with self.assertRaises(ValueError):a.evaluate(report,m,rows,r,MODEL)

if __name__=="__main__":unittest.main()
