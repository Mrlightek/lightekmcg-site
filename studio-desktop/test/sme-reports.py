import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))

from intelligence_service import IntelligenceService
from lightek_intelligence import DEFAULT_CONFIG, WorkflowStore
from lightek_intelligence.sme import VOICES
from lightek_intelligence.contract import validate_report
from lightek_intelligence.store import platform_id

ENGINE = "a" * 64


def evidence(config=None, setting="png_compression", value=2, *, pixel=True, av=True, continuity=True):
    config = config or dict(DEFAULT_CONFIG)
    baseline = {"frames": 8, "elapsed_ms": 800, "peak_rss_mib": 250, "failed_frames": 0,
                "pixel_match": True, "av_match": True, "continuity_match": True}
    candidate = {**baseline, "elapsed_ms": 640, "peak_rss_mib": 200,
                 "pixel_match": pixel, "av_match": av, "continuity_match": continuity}
    return {"version": 1, "platform": platform_id(), "workload_sha256": "b" * 64, "engine_set_sha256": ENGINE,
            "baseline": {"config": config, "samples": [baseline] * 3},
            "candidate": {"config": {**config, setting: value}, "samples": [candidate] * 3}}


class ReportTest(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / "workflow.sqlite3"

    def test_four_voices_share_facts_and_use_domain_terms(self):
        expected = {"graphics": ("edge halos", "alpha mattes", "LUT drift", "full-res"),
                    "cad": ("sightlines", "clearance", "mesh density", "rig stability"),
                    "motion": ("easing curves", "frame holds", "beat-sync snap", "[PHYS: ...]"),
                    "render": ("chunk frame ranges", "retry counts", "Draft and Final", "local-win")}
        with WorkflowStore(self.path) as store:
            base = store.main()["commit"]
            store.propose("should/png-cost", evidence(), base=base)
            for voice in VOICES:
                report = store.report("should/png-cost", voice)
                refreshed = store.report("should/png-cost", voice)
                refreshed["contract"]["generated_at"] = report["contract"]["generated_at"]
                self.assertEqual(report, refreshed)
                for term in expected[voice]:
                    self.assertIn(term, report["text"])
                self.assertIn("What should be better", report["text"])
                self.assertIn("100 → 80 ms/frame", report["text"])
                self.assertEqual(report["rating"]["score"], 20)
                self.assertEqual(report["diff"], [{"setting": "png_compression", "before": 3, "after": 2}])
                self.assertEqual(report["baseline"]["ms_per_frame"], 100)
                self.assertEqual(report["candidate"]["rss_mib"], 200)
                self.assertEqual(report["samples_per_side"], 3)
                self.assertEqual(report["actions"]["manual"], [])
                self.assertIn("auto-disabled", report["actions"]["auto"])
                self.assertNotIn(str(self.path), json.dumps(report))

    def test_policy_and_history_use_real_snapshot_ids(self):
        with WorkflowStore(self.path) as store:
            base = store.main()["commit"]
            store.set_policy({"enabled": True, "min_score": 8, "allowed": ["png_compression"]})
            store.propose("could/quiet", evidence(), base=base)
            store.propose("should/png", evidence(), base=base, local_benchmark=True)
            experiment = store.report("could/quiet", current_engine_set=ENGINE)
            self.assertIn("What could be better", experiment["text"])
            self.assertEqual(experiment["actions"]["auto"], ["experimental"])
            self.assertEqual(store.report("should/png", current_engine_set=ENGINE)["actions"]["idle_auto"], [])
            self.assertIn("runtime", store.report("should/png")["actions"]["auto"])
            merged = store.merge("should/png", automatic=True, current_engine_set=ENGINE)["commit"]
            historical = store.report("should/png", current_engine_set=ENGINE)
            self.assertEqual(historical["branch"]["merged_commit"], merged)
            self.assertEqual(historical["branch"]["merge_kind"], "auto-merge")
            self.assertEqual(historical["branch"]["restore_commit"], base)
            self.assertIn("already-merged", historical["actions"]["manual"])
            self.assertIn("stale-base", store.report("could/quiet")["actions"]["manual"])
            head = store.rollback(historical["branch"]["restore_commit"])["commit"]
            after = store.report("should/png")
            self.assertEqual(after["branch"]["main_commit"], head)
            self.assertEqual(after["branch"]["main_restores"], base)
            self.assertEqual(after["branch"]["merged_commit"], merged)
            self.assertEqual(store.main()["config"], dict(DEFAULT_CONFIG))

    def test_output_failures_explain_gate_without_diagnosing_a_defect(self):
        with WorkflowStore(self.path) as store:
            base = store.main()["commit"]
            store.propose("should/png", evidence(pixel=False, av=False), base=base)
            report = store.report("should/png", "cad")
            self.assertIn("benchmark-failed", report["actions"]["manual"])
            self.assertIn("Decoded pixels  pass → fail", report["text"])
            self.assertIn("A/V output  pass → fail", report["text"])
            self.assertNotIn("halos detected", report["text"])
            with self.assertRaisesRegex(ValueError, "acceptance gate"):
                store.merge("should/png")
            invalid = evidence()
            invalid["candidate"]["samples"][0]["log"] = "sensitive free text"
            with self.assertRaisesRegex(ValueError, "sample fields"):
                store.propose("should/unknown", invalid, base=base)
            with self.assertRaisesRegex(ValueError, "safe lowercase slug"):
                store.propose("should/sk-proj-a1b2c3d4e5", evidence(), base=base)
            with self.assertRaisesRegex(ValueError, "voice profile"):
                store.report("should/png", "unregistered")

    def test_cli_and_preferences_projection(self):
        with WorkflowStore(self.path) as store:
            store.propose("could/extra-thread", evidence(setting="render_threads", value=3), base=store.main()["commit"])
        cmd = [sys.executable, "-m", "lightek_intelligence", "--store", str(self.path),
               "report", "could/extra-thread", "--voice", "motion"]
        payload = json.loads(subprocess.check_output([*cmd, "--json"], cwd=STUDIO))
        self.assertEqual(payload["branches"][0]["changes"], [{"path": "workflow/render_threads", "op": "set", "summary": "2 → 3"}])
        self.assertEqual(subprocess.check_output(cmd, cwd=STUDIO, text=True).rstrip(), payload["branches"][0]["sme_note"])
        native = IntelligenceService(self.path, lambda: False, lambda: None, verify_engines=lambda: ENGINE)
        reply = native.action("report", {"branch": "could/extra-thread", "voice": "motion"})
        self.assertNotIn("runtime", reply["actions"]["auto"])
        self.assertEqual(reply["contract"]["job_id"], payload["job_id"])
        self.assertEqual(reply["contract"]["branches"][0]["changes"], payload["branches"][0]["changes"])
        self.assertEqual(reply["contract"]["branches"][0]["sme_role"], "motion_timing")
        self.assertEqual(native.status()["main"]["config"], dict(DEFAULT_CONFIG))

    def test_contract_batch_could_opt_in_and_snapshot_command(self):
        import os
        with WorkflowStore(self.path) as store:
            base = store.main()["commit"]
            store.propose("should/png.v1", evidence(), base=base)
            store.propose("could/extra_thread", evidence(setting="render_threads", value=3), base=base,
                          local_benchmark=True)
            branch = "could/extra_thread"
            policy = {"enabled": True, "min_score_delta": 10.01, "allow_could_branches": True,
                      "allowed": ["render_threads"]}
            store.set_policy(policy)
            self.assertIn("threshold", store.report(branch, current_engine_set=ENGINE)["actions"]["auto"])
            store.set_policy({**policy, "min_score_delta": 10})
            self.assertEqual(store.report(branch, current_engine_set=ENGINE)["actions"]["idle_auto"], [])
            report = store.contract(["should/png.v1", branch], "cad_scene")
            self.assertEqual([row["branch_type"] for row in report["branches"]], ["should", "could"])
            self.assertEqual(report["auto_merge_policy"],
                             {"enabled": True, "min_score_delta": 10, "allow_could_branches": True})
            self.assertEqual(report["branches"][1]["score_before"], 50)
            self.assertEqual(report["branches"][1]["score_after"], 60)
            self.assertEqual(report["branches"][1]["score_delta"], 10)
            self.assertEqual(report["branches"][1]["merge_state"]["status"], "pending_review")
            result = store.merge(branch, automatic=True, current_engine_set=ENGINE)
            self.assertEqual(result["snapshot_id"], base)
            report = store.contract([branch])
            self.assertEqual(report["branches"][0]["merge_state"], {
                "status": "merged", "mode": "auto", "merged_commit": result["commit"]})
        if sys.platform == "win32":
            command = [sys.executable, "-m", "lightek_intelligence", "rollback", base]
        else:
            command = [str(STUDIO / "rollback.command"), base]
        subprocess.run(command, cwd=STUDIO, check=True, capture_output=True,
                       env={**os.environ, "LIGHTEK_WORKFLOW_STORE": str(self.path)})
        with WorkflowStore(self.path) as store:
            after = store.contract([branch])
            self.assertEqual(after["branches"][0]["merge_state"]["status"], "rolled_back")
            self.assertEqual(after["rollback"], report["rollback"])
            self.assertEqual(store.main()["config"], dict(DEFAULT_CONFIG))

    def test_contract_semantic_validation(self):
        import copy
        with WorkflowStore(self.path) as store:
            store.propose("should/check", evidence(), base=store.main()["commit"])
            valid = store.contract(["should/check"])
        invalid = [
            (("generated_at",), "2026-02-30T15:00:00Z"),
            (("target_branch",), "preview"),
            (("branches", 0, "branch_type"), "could"),
            (("branches", 0, "sme_role"), "other"),
            (("branches", 0, "score_delta"), 12),
            (("branches", 0, "score_before"), True),
            (("branches", 0, "changes", 0, "path"), "../outside"),
            (("branches", 0, "sme_note"), "api_key = credential"),
            (("branches", 0, "merge_state", "status"), "merged"),
            (("rollback", "command"), "sh arbitrary"),
        ]
        for location, value in invalid:
            with self.subTest(location=location):
                changed = copy.deepcopy(valid)
                nested = changed
                for key in location[:-1]:
                    nested = nested[key]
                nested[location[-1]] = value
                with self.assertRaises(ValueError):
                    validate_report(changed)
        self.assertEqual(validate_report(valid), valid)
        fixture = STUDIO / "schemas" / "fixtures" / "lightek-intelligence-sme-report.json"
        subprocess.run([sys.executable, "-m", "lightek_intelligence", "validate-report", str(fixture)],
                       cwd=STUDIO, check=True, capture_output=True)


if __name__ == "__main__":
    unittest.main()
