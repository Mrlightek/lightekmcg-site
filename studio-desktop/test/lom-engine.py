"""LOM database regression tests. Set LTK_GRANNY_PROJECT to the authored scene."""
import base64
import copy
import json
import os
from pathlib import Path
import sqlite3
import sys
import tempfile
import types
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import lom

def scene():
    return {"format":"lightek.studio","version":1,"title":"Test","show":"Test","scene":"One",
        "duration":42,"actors":[{"id":"actor-a","name":"Granny","art":"data:image/png;base64,YWJj","x":.5}],
        "shots":[{"id":"shot-a","name":"Master","focal":35,"target":"actor-a","start":0}],
        "lines":[{"id":"line-a","actor":"actor-a","text":"Hear me."}]}

class EngineTest(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.path=Path(self.tmp.name)/"objects.sqlite3";self.engine=lom.Engine(self.path)
    def tearDown(self):self.tmp.cleanup()
    def call(self,action,**fields):return self.engine.action({"action":action,**fields})
    def create(self,doc):return self.call("import",document=doc)["project"]
    def test_roundtrip_and_revision(self):
        original=scene();p=self.create(original);ident=p["id"]
        self.assertEqual(self.call("open",project=ident)["document"],original)
        camera=self.call("query",project=ident,type="Camera.Shot")["objects"][0]
        actor=self.call("query",project=ident,type="Character.Instance")["objects"][0]
        inspect=self.call("inspect",project=ident,object=camera["id"])
        self.assertEqual(inspect["relationships"][0]["target"],actor["id"])
        payload={"project":ident,"revision":p["revision"],"object":camera["id"],"version":camera["version"],"set":{"focal":49.5}}
        preview=self.call("previewPatch",**payload)
        self.assertEqual(self.call("open",project=ident)["document"],original)
        changed=self.call("patch",**payload)
        self.assertEqual(changed["document"],preview["document"])
        self.assertEqual(changed["document"]["actors"],original["actors"])
        self.assertEqual(changed["document"]["shots"][0]["focal"],49.5)
        updated=self.call("query",project=ident,type="Camera.Shot")["objects"][0]
        self.assertEqual(updated["id"],camera["id"]);self.assertNotEqual(updated["version"],camera["version"])
        with self.assertRaises(ValueError):self.call("patch",**payload)
        # A reopened engine sees the same database history, not volatile state.
        self.engine=lom.Engine(self.path)
        undone=self.call("undo",project=ident,revision=changed["project"]["revision"])
        self.assertEqual(undone["document"],original)
        redone=self.call("redo",project=ident,revision=undone["project"]["revision"])
        self.assertEqual(redone["document"],changed["document"])
        fork=self.call("fork",project=ident,revision=redone["project"]["revision"],title="Variant")
        self.assertEqual(fork["project"]["origin_commit"],redone["project"]["head"])
        self.assertEqual(self.call("stats")["assets"],1)
        self.assertEqual(self.call("open",project=ident)["document"]["title"],"Test")
        with sqlite3.connect(self.path) as db:self.assertEqual(db.execute("PRAGMA integrity_check").fetchone()[0],"ok")
    def test_rollback_identity_and_reuse(self):
        original=scene();p=self.create(original);actor=self.call("query",project=p["id"],type="Character.Instance")["objects"][0]
        bad=copy.deepcopy(original);bad["lines"][0]["actor"]="nonexistent"
        before=self.call("stats")
        with self.assertRaises(ValueError):self.call("commit",project=p["id"],revision=1,document=bad)
        self.assertEqual(self.call("stats"),before)
        d=copy.deepcopy(original);d["actors"]=[];d["lines"]=[];d["shots"][0]["target"]="both"
        q=self.create(d)
        payload={"project":q["id"],"revision":q["revision"],"sourceProject":p["id"],"sourceCommit":p["head"],"sourceObject":actor["id"],"sourceVersion":actor["version"]}
        preview=self.call("previewReuse",**payload)
        self.assertEqual(len(self.call("open",project=q["id"])["document"]["actors"]),0)
        reused=self.call("reuse",**payload,newId=preview["newId"])
        self.assertEqual(reused["document"]["actors"][0]["name"],"Granny")
        self.assertNotEqual(reused["document"]["actors"][0]["id"],"actor-a")
        target=self.call("query",project=q["id"],type="Character.Instance")["objects"][0]
        self.assertEqual(self.call("inspect",project=q["id"],object=target["id"])["lineage"][0]["source_version"],actor["version"])
        self.assertEqual(self.call("stats")["assets"],1)
        self.assertEqual(self.call("open",project=p["id"])["document"],original)
    def test_music_label_migration(self):
        import music_label_library as old,lom_music_label as label
        folder=Path(self.tmp.name)/"label";bundle=Path(self.tmp.name)/"bundle";bundle.mkdir()
        from unittest.mock import patch
        with patch.dict(os.environ,{"LIGHTEK_MUSIC_LIBRARY":str(folder),"LIGHTEK_BUNDLED_LABEL":str(bundle)}):
            doc={"action":"save","title":"Test recording","duration":1,"data":"data:audio/wav;base64,YWJj","kind":"sample"}
            prior=old.act(doc)["master"]
            self.assertEqual(label.act({"action":"list"},self.path)["masters"],[prior])
            self.assertEqual(label.act({"action":"get","id":prior["id"]},self.path)["data"],doc["data"])
            second={**doc,"title":"New sample","data":"data:audio/wav;base64,ZGVm"}
            result=label.act(second,self.path)["master"]
            self.assertFalse((folder/(result["id"]+".audio")).exists())
            self.assertEqual(label.act({"action":"get","id":result["id"]},self.path)["data"],second["data"])
            self.assertEqual(self.call("stats")["assets"],2)
    def test_resource_catalog_migration(self):
        # The legacy catalog module only requires the chibi_cpu package for
        # still rendering. Production on this harness uses its real SQL code,
        # not the unrelated optional still generator.
        try:import studio_asset_library as old
        except ModuleNotFoundError:
            chibi=types.ModuleType("chibi_cpu");chibi.assetlib=types.ModuleType("chibi_cpu.assetlib")
            paths=types.ModuleType("chibi_cpu.paths");paths.asset_root=lambda:Path(self.tmp.name)/"library"
            sys.modules.update({"chibi_cpu":chibi,"chibi_cpu.assetlib":chibi.assetlib,"chibi_cpu.paths":paths})
            import studio_asset_library as old
        import lom_resource_library as lib
        folder=Path(self.tmp.name)/"library"
        prior=old.act({"action":"put","kind":"anatomy","name":"Original nose","data":{"width":2}},folder)["resource"]
        migrated=lib.act({"action":"get","id":prior["id"]},folder,self.path)["resource"]
        self.assertEqual(prior,migrated)
        updated=lib.act({"action":"put","kind":"anatomy","name":"New nose","data":{"width":3},"id":prior["id"],"revision":1},folder,self.path)["resource"]
        self.assertEqual(updated["revision"],2)
        self.assertEqual(old.act({"action":"get","id":prior["id"]},folder)["resource"],prior)
        with self.assertRaises(ValueError):lib.act({"action":"put","kind":"anatomy","name":"Stale","data":{},"id":prior["id"],"revision":1},folder,self.path)
        self.assertEqual(self.call("query",project=lib.CATALOG,type="Library.Anatomy")["total"],1)
    def test_authored_production(self):
        f=os.environ.get("LTK_GRANNY_PROJECT")
        if not f:self.skipTest("Set LTK_GRANNY_PROJECT to actual authored scene")
        d=json.loads(Path(f).read_text());p=self.create(d);self.assertEqual(self.call("open",project=p["id"])["document"],d)
        types=self.call("query",project=p["id"])["types"]
        self.assertTrue(any(x["type"]=="Rig.Bone" and x["count"]>=40 for x in types))
        self.assertEqual(self.call("query",project=p["id"],type="Character.Instance")["total"],2)
        self.assertEqual(self.call("query",project=p["id"],type="Camera.Shot")["total"],8)
        print("Authored scene:",self.call("stats"))

if __name__=="__main__":unittest.main()
