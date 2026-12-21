"""Lightek language, typed graph, inherited revisions and transaction tests."""
import copy
import json
import os
from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import lom
from lom_procedure import Parser,source_code,overrides,conflicts,inherit

def fixture():
    path=os.environ.get("LTK_GRANNY_PROJECT")
    if path:return json.loads(Path(path).read_text())
    # Synthetic schema fixture only, never used for a production/render.
    actors=[]
    bones=["body","head","arm_l","arm_r","hand_l","hand_r","foot_l","foot_r"]
    for role in ("Granny","Boy"):
        actors.append(dict(id=role.lower(),name=role,rig={"height":1.6},x=.5,depth=1,
            chibiRig={"meta":{"characterComposition":{"kind":"fixture"},"customMotions":["legacy-motion"]},
                      "canvas":{"w":300,"h":600},"bones":[{"name":n,"parent":None,"pivot":[150+(-40 if n.endswith("_l") else 40),300]} for n in bones],
                      "parts":[{"name":"eye_l","y":0,"h":600,"variants":{"left":"test"}}],
                      "animations":{"blink":{"duration":.2},"legacy-motion":{"duration":1}},"clips":[{"name":"legacy-motion"}]},
            poses=[{"time":0}],heldProps=[{"id":"legacy"}]))
    return {"format":"lightek.studio","version":1,"title":"Fixture","show":"Fixture","scene":"One","bpm":90,"chair":{},
            "duration":42,"actors":actors,"shots":[{"id":"master","name":"Master","focal":35,"target":"both","start":0}],"lines":[],
            "planning":{"script":"","notes":"","casting":{}},"productionPack":{"segments":[{"screenplay":{"heading":"EXT. GRANNY'S YARD, CASTARA, TOBAGO — DUSK","dialogue":[{"speaker":"GRANNY","text":"A boat?"},{"speaker":"BOY","text":"Yes."},{"speaker":"BOY","text":"Listen."}]}}]}}

class Procedure(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.path=Path(self.tmp.name)/"lom.sqlite3"
        self.original=fixture();self.source=self.call("import",document=self.original)["project"]
        self.args={"project":self.source["id"],"revision":1}
    def tearDown(self):self.tmp.cleanup()
    def call(self,action,**fields):return lom.act({"action":action,**fields},self.path)
    def plan(self):return self.call("planProduction",**self.args)
    def produce(self):
        d=self.plan();return self.call("applyProgram",**self.args,program=d["program"],mode="new",receipt=d["receipt"])
    def test_language_and_preview_commit(self):
        before=self.call("stats");preview=self.plan()
        self.assertEqual(self.call("stats"),before)
        self.assertEqual(Parser(preview["program"]).parse(),preview["graph"])
        self.assertEqual(source_code(preview["graph"]),preview["program"])
        with self.assertRaises(ValueError):self.call("applyProgram",**self.args,program=preview["program"],mode="new",receipt="bad")
        self.assertEqual(self.call("stats"),before)
        prod=self.call("applyProgram",**self.args,program=preview["program"],mode="new",receipt=preview["receipt"])
        self.assertNotEqual(prod["project"]["id"],self.source["id"])
        self.assertEqual(prod["document"],preview["document"])
        self.assertEqual(self.call("open",project=prod["project"]["id"])["document"],prod["document"])
        # Canonical JSON materialization sorts all input-port map keys. Export
        # and re-import must preserve semantics rather than rejecting the file.
        round_trip=json.loads(json.dumps(prod["document"],sort_keys=True,ensure_ascii=False))
        imported=self.call("import",document=round_trip)["project"]
        self.assertEqual(self.call("open",project=imported["id"])["document"],round_trip)
        self.assertEqual(self.call("open",project=self.source["id"])["document"],self.original)
        self.assertEqual(len(prod["document"]["shots"]),8)
        self.assertEqual([len(a["chibiRig"]["clips"]) for a in prod["document"]["actors"]],[19,10])
        self.assertNotIn("legacy-motion",prod["document"]["actors"][0]["chibiRig"]["animations"])
        actor=self.call("query",project=prod["project"]["id"],type="Character.Instance")["objects"][0]
        self.assertEqual(self.call("inspect",project=prod["project"]["id"],object=actor["id"])["inheritance"]["source"]["commit"],self.source["head"])
        nodes=self.call("query",project=prod["project"]["id"],type="Composition.Node")["objects"]
        camera=next(n for n in nodes if n["name"]=="coverage")
        self.assertTrue(any(x["relation"]=="evaluatesFrom" for x in self.call("inspect",project=prod["project"]["id"],object=camera["id"])["relationships"]))
        self.assertEqual(self.call("stats")["assets"],before["assets"])
    def test_dependency_validation_and_incremental(self):
        prod=self.produce();args={"project":prod["project"]["id"],"revision":1}
        graph=copy.deepcopy(prod["graph"])
        def node(id):return next(n for n in graph["nodes"] if n["id"]==id)
        node("coverage")["params"]["lensScale"]=1.2
        p=self.call("previewGraph",**args,graph=graph)
        before={x["id"]:x["fingerprint"] for x in prod["trace"]}
        self.assertEqual({x["id"] for x in p["trace"] if x["fingerprint"]!=before[x["id"]]}, {"coverage","master"})
        self.assertEqual(p["document"]["shots"][0]["focal"],48)
        self.assertEqual(p["document"]["actors"],prod["document"]["actors"])
        self.assertTrue(any(x["cacheHit"] for x in p["trace"] if x["id"]=="acting"))
        self.assertEqual(self.call("applyGraph",**args,graph=graph,receipt=p["receipt"])["project"]["revision"],2)
        with self.assertRaises(ValueError):self.call("applyGraph",**args,graph=graph,receipt=p["receipt"])
        args["revision"]=2;node("coverage")["inputs"]["scene"]="master"
        with self.assertRaisesRegex(ValueError,"cycle"):self.call("previewGraph",**args,graph=graph)
        node("coverage")["inputs"]["scene"]="yard"
        with self.assertRaisesRegex(ValueError,"Incompatible"):self.call("previewGraph",**args,graph=graph)
        node("coverage")["inputs"]["scene"]="absent"
        with self.assertRaisesRegex(ValueError,"Missing"):self.call("previewGraph",**args,graph=graph)
        with self.assertRaises(ValueError):self.call("previewProgram",**args,program="workflow Hack { let x = [LOM shell: {}]; return x; }")
    def test_inheritance_rebase_and_manual_edit(self):
        prod=self.produce();project=prod["project"]["id"]
        args={"project":project,"revision":1}
        original=copy.deepcopy(self.original)
        granny=next(a for a in original["actors"] if a["name"]=="Granny")
        granny["rig"]["height"]=1.61
        revised=self.call("commit",**self.args,document=original)["project"]
        unchanged=self.call("previewGraph",**args,graph=prod["graph"])
        self.assertEqual(unchanged["document"],prod["document"])
        rebase=self.call("previewRebase",**args,node="grannySource",sourceCommit=revised["head"])
        self.assertEqual(rebase["document"]["actors"][1]["rig"]["height"],1.61)
        applied=self.call("applyRebase",**args,node="grannySource",sourceCommit=revised["head"],receipt=rebase["receipt"])
        self.assertEqual(applied["project"]["revision"],2)
        # A local rig edit that is unrelated to camera lens changes survives.
        document=copy.deepcopy(applied["document"]);document["title"]="My authored title"
        self.call("commit",project=project,revision=2,document=document)
        graph=copy.deepcopy(applied["graph"]);next(n for n in graph["nodes"] if n["id"]=="coverage")["params"]["lensScale"]=1.25
        reviewed=self.call("previewGraph",project=project,revision=3,graph=graph)
        self.assertEqual(reviewed["document"]["title"],"My authored title")
        self.assertEqual(reviewed["document"]["shots"][0]["focal"],50)
        next(n for n in graph["nodes"] if n["id"]=="master")["params"]["title"]="Conflicting title"
        with self.assertRaisesRegex(ValueError,"conflicts with manual edit"):self.call("previewGraph",project=project,revision=3,graph=graph)
        granny["name"]="Renamed upstream"
        changed=self.call("commit",project=self.source["id"],revision=2,document=original)["project"]
        with self.assertRaisesRegex(ValueError,"rebase conflict"):self.call("previewRebase",project=project,revision=3,node="grannySource",sourceCommit=changed["head"])
        with sqlite3.connect(self.path) as db:self.assertEqual(db.execute("PRAGMA integrity_check").fetchone()[0],"ok")
    def test_nested_typed_overrides(self):
        source={"id":"base","rig":{"height":1.6,"material":"blue"}}
        first=inherit(source,{"id":"derived","overrides":{"rig":{"height":1.8}}},{"object":"base"})
        last=inherit(first,{"id":"second","overrides":{"rig":{"material":"red"}}},{"object":"base"},first["lomInheritance"]["layers"])
        self.assertEqual(last["rig"],{"height":1.8,"material":"red"})
        self.assertEqual(last["lomInheritance"]["layers"],[{"rig":{"height":1.8}},{"rig":{"material":"red"}}])
        self.assertEqual(source["rig"]["height"],1.6)
        with self.assertRaises(ValueError):overrides(source,{"id":"bad"})
        with self.assertRaises(ValueError):overrides(source,{"rig":{"height":"bad"}})
        self.assertEqual(conflicts(source,{"id":"base","rig":{"height":1.7,"material":"blue"}},{"rig":{"height":1.8}}),["rig.height"])

if __name__=="__main__":unittest.main()
