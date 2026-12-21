"""Run from studio-desktop with python3 test/film-maintenance.py."""
import argparse
import contextlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT),str(ROOT/"film")]
import install_intel as setup
from film import managed,checkpoints
import film_jobs


class Maintenance(unittest.TestCase):
    def setUp(self):
        self.stack=contextlib.ExitStack()
        self.addCleanup(self.stack.close)
        self.root=Path(self.stack.enter_context(tempfile.TemporaryDirectory())).resolve()
        self.current=self.root/"current"
        self.key=setup.runtime_key()
        self.p=self.root/(self.key+"-test")/"runtime"
        self.write("bin/python")
        self.current.symlink_to(self.p)
        self.stack.enter_context(patch.dict(os.environ))
        for module in (setup,managed):
            self.stack.enter_context(patch.multiple(module,ROOT=self.root,CURRENT=self.current))
        self.good={n:dict(verified=True) for n in setup.ENGINES}
        setup.save_report(self.p/"verification.json",dict(recipe=self.key,architecture="x86_64",engines=self.good))
        self.stack.enter_context(patch.object(setup.platform,"machine",return_value="x86_64"))
        self.stack.enter_context(patch.object(sys,"platform","darwin"))
        self.stack.enter_context(patch.object(setup,"media"))

    def write(self,name):
        path=self.p/name
        path.parent.mkdir(parents=True,exist_ok=True)
        path.write_text("verified")
        return path

    def invoke(self,operation,engine=None):
        setup.main(argparse.Namespace(operation=operation,engine=engine,repair=False))

    def test_startup_runs_without_rebuilding(self):
        initial = dict(self.good,Bullet=dict(verified=False))
        with patch.object(setup,"verify",side_effect=[initial,self.good]) as probe, \
             patch.object(setup,"repair",return_value=[]) as repair, \
             patch.object(setup,"install",side_effect=AssertionError):
            self.invoke("startup")
            self.assertEqual(probe.call_count,2)
            repair.assert_called_once_with(self.p,{"Bullet"})
            self.assertEqual(json.loads((self.root/"last-attempt.json").read_text())["operation"],"startup")

    def test_startup_preserves_inactive_candidate_on_failure(self):
        self.current.unlink()
        checks = dict(self.good,OpenTimelineIO=dict(verified=False))
        checks["Cycles Standalone"] = dict(verified=False)
        setup.save_report(self.p/"verification.json",dict(architecture="x86_64",recipe=self.key,engines=checks))
        with patch.object(setup,"verify",return_value=checks), \
             patch.object(setup,"repair",return_value=[]) as repair, \
             patch.object(setup,"install",side_effect=AssertionError), self.assertRaises(SystemExit):
            self.invoke("startup")
        repair.assert_called_once_with(self.p,{"OpenTimelineIO","Cycles Standalone"})
        self.assertFalse(self.current.is_symlink())
        self.assertTrue((self.p/"verification.json").is_file())

    def test_component_ownership(self):
        samples={}
        for name,entry in setup.TOOLS.items():
            recipe=setup.COMPONENTS[entry["component"]]
            paths=[]
            for artifact in recipe.get("artifacts",[]):
                paths.append(self.write(artifact if artifact.startswith("bin/") else artifact+"/sample"))
            for package in recipe.get("conda",[]):
                item="lib/"+package+".dylib"
                paths.append(self.write(item))
                self.write("conda-meta/"+package+".json").write_text(json.dumps(dict(name=package,files=[item])))
            for wheel in recipe.get("wheels",[]):
                site="lib/python3.12/site-packages/"
                item=wheel+".so"
                paths.append(self.write(site+item))
                self.write(site+wheel+"-1.dist-info/RECORD").write_text(item+",,\n")
            self.assertTrue(paths)
            samples[name]=paths
        other=self.write("unrelated")
        checkpoints.save(self.p)
        other.write_text("keep")
        for name,paths in samples.items():
            with self.subTest(engine=name):
                for f in paths:
                    f.write_text("broken")
                checkpoints.apply(self.p,name,self.key)
                self.assertTrue(all(f.read_text()=="verified" for f in paths))
                self.assertEqual(other.read_text(),"keep")
        checkpoints.apply(self.p,None,self.key)
        self.assertEqual(other.read_text(),"verified")

    def test_exclusive(self):
        with managed.acquire_runtime():
            with self.assertRaises(ValueError):
                managed.acquire_runtime(True)
        with managed.acquire_runtime(True):
            with self.assertRaises(ValueError):
                film_jobs.run_native({})
            with self.assertRaises(ValueError):
                film_jobs.action(None,dict(action="filmInventory",verify=True))

    def test_project_has_no_authority(self):
        import lom_music_label as label
        db=self.root/"studio.db"
        home=label.act(dict(action="toolHome",workspace="university"),db)
        for prog in ("Nevaeh.repair()","Nevaeh.rollback()","Nevaeh.filmHealth(operation: 1)"):
            with self.assertRaises(ValueError):
                label.act(dict(action="toolRun",workspace="university",program=prog,revision=home["revision"]),db)
        with self.assertRaises(ValueError):
            self.invoke("repair","../../not-an-engine")

    def test_rollback_rejected_on_regression(self):
        binary=self.write("bin/ltk-film-geometry")
        checkpoints.save(self.p)
        binary.write_text("prior")
        def probe(*args):
            self.assertEqual(binary.read_text(),"verified")
            return dict(self.good, Bullet=dict(verified=False))
        with patch.object(setup,"verify",side_effect=probe),self.assertRaises(SystemExit):
            self.invoke("rollback","OpenSubdiv")
        self.assertEqual(binary.read_text(),"prior")
        self.assertFalse((self.p.parent/"runtime.rollback").exists())

    def test_failed_checkpoint_does_not_replace_baseline(self):
        binary=self.write("bin/ltk-film-geometry")
        checkpoints.save(self.p)
        binary.write_text("damaged")
        with patch.object(setup,"verify",return_value=dict(self.good,Bullet=dict(verified=False))),self.assertRaises(SystemExit):
            self.invoke("checkpoint")
        self.assertEqual((self.p.parent/"runtime.verified/bin/ltk-film-geometry").read_text(),"verified")

    def test_scoped_repair_and_recheck(self):
        for name in self.good:
            with self.subTest(name=name):
                failures={**self.good,name:dict(verified=False)}
                with patch.object(setup,"verify",side_effect=[failures,self.good]) as probe, \
                     patch.object(setup,"repair",return_value=[]) as repair:
                    self.invoke("repair",name)
                    repair.assert_called_once_with(self.p,{name})
                    self.assertEqual(probe.call_count,2)
                    probe.assert_called_with(self.p/"bin/python")

    def test_diagnosis_does_not_mutate(self):
        with patch.object(setup,"verify",return_value={"Bullet":dict(verified=False)}), \
             patch.object(setup,"repair") as repair,self.assertRaises(SystemExit):
            self.invoke("diagnose","Bullet")
        repair.assert_not_called()
        self.assertEqual(json.loads((self.root/"diagnosis.json").read_text())["plan"][0]["component"],"physics")

if __name__=="__main__":
    unittest.main()
