"""Contract tests. Run with CPython from the release regression bundle."""
import importlib.util
import json
from multiprocessing import get_context
from pathlib import Path
import shutil
import sys
from tempfile import TemporaryDirectory
import time
import types
import unittest

SOURCE = Path(sys.argv.pop(1)).resolve()
PACKAGE = "lightek_blender_tools"
pkg = types.ModuleType(PACKAGE)
pkg.__path__ = [str(SOURCE)]
sys.modules[PACKAGE] = pkg
from lightek_blender_tools.production_workflow import Workflow, WorkflowError, atomic_write, read
from lightek_blender_tools.workflow_requirements import STAGES, required


def competing_claim(root, ready):
    try:
        Workflow(root).claim("pre_production", "parallel worker")
    except WorkflowError:
        ready.put("locked")
    else:
        ready.put("claimed")


class GovernanceTest(unittest.TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.workflow = Workflow(self.root)

    def init(self, profile="narrative", **flags):
        self.workflow.initialize("Workflow contract fixture", profile, **flags)

    def evidence(self, key, **overrides):
        state = self.workflow.load()
        task = state["tasks"][key]
        stage = task["stage"]
        fields = dict.fromkeys(required(state, stage), "Fixture evidence")
        for field in ("checkpoint", "screenplay", "manifest", "storyboard"):
            if field in fields:
                name = f"{key}-{field}" + (".blend" if field == "checkpoint" else ".txt")
                (self.root / name).write_text("BLENDER-TEST-DATA" if field == "checkpoint" else "Test document.", encoding="utf-8")
                fields[field] = name
        fields.update({k: 60 for k in ("runtime_seconds", "duration_frames", "focal_length_mm") if k in fields})
        if "classification" in fields:
            fields["classification"] = "production"
        if "origin" in fields:
            fields["origin"] = "studio_character_creator"
        fields.update(stage=stage, subject=task["subject"])
        fields.update(overrides)
        path = self.root / f"{key}.json"
        atomic_write(path, fields)
        return path

    def complete(self, key, **overrides):
        path = self.evidence(key, **overrides)
        token = self.workflow.claim(key, "fixture worker")
        self.workflow.submit(key, token, path)
        if STAGES[self.workflow.load()["tasks"][key]["stage"]].review:
            self.workflow._director_action(key, "Fixture-only reviewer", "Fixture review for acceptance tests.")
        return path

    def test_dependency_and_human_approval(self):
        self.init()
        self.assertEqual(self.workflow.status()["tasks"]["character_development"]["effective_state"], "locked")
        self.assertEqual(self.workflow.status()["verified_stage_count"], 0)
        with self.assertRaises(WorkflowError):
            self.workflow.claim("performance_blocking", "worker")
        with self.assertRaises(WorkflowError):
            self.workflow._director_action("director_approval", "director", "Review")
        with self.assertRaises(WorkflowError):
            self.workflow.authorize("render")
        with self.assertRaises(WorkflowError):
            self.workflow.authorize("publish", target="local_export")

    def test_missing_and_placeholder_evidence(self):
        self.init("documentary")
        bad = self.evidence("pre_production", research="")
        with self.assertRaisesRegex(WorkflowError, "research"):
            self.workflow.submit("pre_production", self.workflow.claim("pre_production", "test"), bad)
        self.complete("pre_production")
        for key in ("character_development", "world_environment"):
            path = self.evidence(key, classification="placeholder")
            with self.assertRaisesRegex(WorkflowError, "Placeholder"):
                self.workflow.submit(key, self.workflow.claim(key, "test"), path)
        self.assertEqual(self.workflow.status()["tasks"]["performance_blocking"]["effective_state"], "locked")

    def test_task_graph_and_selective_invalidation(self):
        self.init()
        self.workflow.add_task("rig:a", "character_development", "character", "Rig A")
        self.workflow.add_task("rig:b", "character_development", "character", "Rig B")
        self.workflow.add_task("shot:a", "performance_blocking", "shot", "Shot A", ["rig:a"])
        self.workflow.add_task("shot:b", "performance_blocking", "shot", "Shot B", ["rig:b"])
        for key in ("pre_production", "rig:a", "rig:b", "character_development", "world_environment",
                    "shot:a", "shot:b", "performance_blocking", "cinematography_lighting"):
            self.complete(key)
        (self.root / "rig:a-checkpoint.blend").write_text("Revised rig")
        states = Workflow(self.root).refresh()["tasks"]
        self.assertEqual(states["rig:a"]["state"], "revision_required")
        self.assertEqual(states["shot:a"]["effective_state"], "locked")
        self.assertEqual(states["rig:b"]["state"], "approved")
        self.assertEqual(states["shot:b"]["state"], "approved")
        self.assertEqual(states["world_environment"]["state"], "approved")
        self.assertEqual(states["cinematography_lighting"]["effective_state"], "locked")

    def test_focus_and_applicability(self):
        self.init("ident", cast_required=False, world_required=False)
        self.complete("pre_production")
        self.complete("character_development", not_applicable="Typography-only ident, no characters")
        self.workflow.focus("world_environment", True)
        self.assertEqual(Workflow(self.root).status()["focus"], {"enabled": True, "task": "world_environment"})
        with self.assertRaisesRegex(WorkflowError, "applies"):
            path = self.evidence("pre_production", not_applicable="skip")
            self.workflow.revise("pre_production", "test revision")
            self.workflow.submit("pre_production", self.workflow.claim("pre_production", "worker"), path)

    def test_simultaneous_claim(self):
        self.init()
        ctx = get_context("fork")
        results = ctx.Queue()
        agents = [ctx.Process(target=competing_claim, args=(self.root, results)) for _ in range(5)]
        for process in agents:
            process.start()
        for process in agents:
            process.join(10)
            self.assertEqual(process.exitcode, 0)
        self.assertCountEqual([results.get(timeout=3) for _ in agents], ["claimed", *(["locked"] * 4)])

    def test_interruption_and_stale_submission(self):
        self.init()
        self.complete("pre_production")
        token = self.workflow.claim("character_development", "crashed worker", seconds=1)
        time.sleep(1.05)
        self.assertEqual(self.workflow.refresh()["tasks"]["character_development"]["state"], "interrupted")
        new = self.workflow.claim("character_development", "recovery worker")
        path = self.evidence("character_development")
        with self.assertRaisesRegex(WorkflowError, "Stale"):
            self.workflow.submit("character_development", token, path)
        self.workflow.submit("character_development", new, path)
        self.assertEqual(self.workflow.load()["tasks"]["pre_production"]["state"], "approved")

    def test_approval_needs_rendered_qa(self):
        self.init()
        for stage in list(STAGES)[:5]:
            self.complete(stage)
        fake = self.evidence("dailies_qa", checkpoint="cinematography_lighting-checkpoint.blend")
        with self.assertRaises(WorkflowError):
            self.workflow.submit("dailies_qa", self.workflow.claim("dailies_qa", "worker"), fake)
        with self.assertRaisesRegex(WorkflowError, "Outstanding"):
            self.workflow._director_action("director_approval", "Fixture", "Missing dailies")
        with self.assertRaisesRegex(WorkflowError, "director approval"):
            self.workflow.authorize("render")

    def test_incomplete_write_leaves_current_state_readable(self):
        self.init()
        original = self.workflow.load()
        with self.assertRaises(ValueError):
            with self.workflow.transaction() as state:
                state["bad"] = float("nan")
        self.assertEqual(self.workflow.load(), original)


if __name__ == "__main__":
    unittest.main(verbosity=2)
