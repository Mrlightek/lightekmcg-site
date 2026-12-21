from http.client import HTTPConnection
import json
import os
import shutil
from pathlib import Path
import sys
import time
from tempfile import TemporaryDirectory
from threading import Thread
import unittest
from unittest.mock import patch

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))

from benchmark_process import BenchmarkInterrupted, measure
from intelligence_service import IntelligenceService, QUIET_SECONDS
from lightek_intelligence import DEFAULT_CONFIG, WorkflowStore
from lightek_intelligence.activity import render_lease
from lightek_intelligence.store import platform_id

ENGINE = "b" * 64


def report(config, field, engine=ENGINE, ok=True):
    sample = {"frames": 8, "elapsed_ms": 2400, "peak_rss_mib": 800, "failed_frames": 0,
              "pixel_match": True, "av_match": True, "continuity_match": True}
    return {"version": 1, "platform": platform_id(), "workload_sha256": "a" * 64, "engine_set_sha256": engine,
            "baseline": {"config": config, "samples": [sample] * 3},
            "candidate": {"config": {**config, field: config[field] - 1}, "samples": [
                {**sample, "elapsed_ms": 1600, "pixel_match": ok}] * 3}}


class IntelligenceHostTest(unittest.TestCase):
    def setUp(self):
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.path = Path(temporary.name) / "workflow.sqlite3"
        self.now = 10
        self.busy = False
        self.started = []

        def collect(config, field, engine, stop, progress, blender):
            self.assertFalse(stop())
            self.started.append(field)
            progress(8, 8)
            return report(config, field, engine)

        self.service = IntelligenceService(self.path, lambda: self.busy, lambda: None,
                                           clock=lambda: self.now, collector=collect,
                                           verify_engines=lambda: ENGINE)

    def idle(self):
        self.now += QUIET_SECONDS + 1

    def test_defers_collection_and_merges_only_approved_local_proposals(self):
        self.service.action("settings", {"enabled": True, "min_score": 8, "allowed": ["png_compression"]})
        self.service.queue("png_compression")
        self.service.tick()
        self.assertFalse(self.started)
        self.idle()
        with self.service.production():
            self.idle()
            self.service.tick()
            self.assertFalse(self.started)
        self.idle()
        with render_lease(self.path):
            self.service.tick()
            self.assertFalse(self.started)
        self.service.activity("editor", True)
        self.idle()
        self.service.tick()
        self.assertFalse(self.started)
        self.service.activity("editor", False)
        self.idle()
        self.service.tick()
        self.assertEqual(self.started, ["png_compression"])
        self.assertTrue(self.service.status()["proposals"][0]["local_benchmark"])
        self.busy = True
        self.service.tick()
        self.assertEqual(self.service.render_config()["png_compression"], 3)
        self.busy = False
        self.service.tick()
        self.assertEqual(self.service.render_config()["png_compression"], 2)
        self.assertEqual(self.service.status()["history"][0]["kind"], "auto-merge")
        self.assertTrue(self.service.status()["proposals"][0]["merged"])
        self.service.action("rollback", {"commit": None})
        self.assertEqual(self.service.render_config(), dict(DEFAULT_CONFIG))

    def test_idle_scheduler_can_apply_an_explicitly_allowed_experiment(self):
        self.service.action("settings", {"enabled": True, "min_score_delta": 4,
                                         "allow_could_branches": True, "allowed": ["render_threads"]})
        self.service.queue("render_threads")
        self.idle()
        self.service.tick()
        self.service.tick()
        status = self.service.status()
        self.assertEqual(status["main"]["config"]["render_threads"], 1)
        self.assertEqual(status["history"][0]["kind"], "auto-merge")
        self.assertTrue(status["history"][0]["branch"].startswith("could/"))

    def test_interrupt_requeues_and_cancel_discards_partial_evidence(self):
        def interrupted(config, field, engine, stop, progress, blender):
            self.service.activity("editor", True)
            self.assertTrue(stop())
            raise BenchmarkInterrupted()

        self.service.collect = interrupted
        self.service.queue("png_compression")
        self.idle()
        self.service.tick()
        self.assertEqual(self.service.status()["benchmark"]["phase"], "queued")
        self.assertEqual(self.service.status()["proposals"], [])
        self.service.cancel()
        self.assertEqual(self.service.status()["benchmark"]["phase"], "cancelled")

    def test_auto_ignores_imports_and_never_applies_could(self):
        self.service.action("settings", {"enabled": True, "min_score": 8,
                                         "allowed": ["render_threads", "png_compression"]})
        with WorkflowStore(self.path) as store:
            base = store.main()
            store.propose("should/imported", report(base["config"], "png_compression"), base=base["commit"])
        self.service.queue("render_threads")
        self.idle()
        self.service.tick()
        self.service.tick()
        state = self.service.status()
        self.assertEqual(state["main"]["commit"], base["commit"])
        self.assertFalse(any(item["merged"] for item in state["proposals"]))
        branch = state["proposals"][0]["branch"]
        self.assertTrue(branch.startswith("could/"))
        self.service.action("merge", {"branch": branch})
        self.assertEqual(self.service.render_config()["render_threads"], 1)

    def test_running_measurement_cancels_a_live_child(self):
        deadline = time.monotonic() + .45
        with self.assertRaises(BenchmarkInterrupted):
            measure([sys.executable, "-c", "import time; time.sleep(30)"], self.path.parent,
                    lambda: time.monotonic() >= deadline)
        self.assertLess(time.monotonic() - deadline, 5)

    def test_rejects_wrong_engine_and_failed_checks(self):
        with WorkflowStore(self.path) as store:
            main = store.main()
            store.set_policy({"enabled": True, "min_score": 8, "allowed": ["png_compression"]})
            for name, evidence in (("wrong-engine", report(main["config"], "png_compression", "c" * 64)),
                                   ("output-mismatch", report(main["config"], "png_compression", ok=False))):
                store.propose("should/" + name, evidence, base=main["commit"], local_benchmark=True)
        self.idle()
        self.service.tick()
        self.assertEqual(self.service.render_config()["png_compression"], 3)

    @unittest.skipUnless(os.environ.get("LTK_LIVE_BENCHMARK") == "1", "enable live Blender benchmark explicitly")
    def test_live_paired_benchmark_persists_only_verified_proposal(self):
        from studio_benchmark import collect
        self.service.collect = collect
        self.service.blender = lambda: shutil.which("blender")
        self.service.verify_engines = self.service.engine_fingerprint
        self.service.queue("png_compression")
        self.idle()
        self.service.tick()
        result = self.service.status()
        self.assertEqual(result["benchmark"]["phase"], "complete")
        row, = result["proposals"]
        self.assertTrue(row["local_benchmark"])
        self.assertNotIn("reference-or-output-check-failed", row["reasons"])
        self.assertEqual(result["main"]["config"], dict(DEFAULT_CONFIG))

    def test_native_loopback_contract(self):
        import studio

        with WorkflowStore(self.path) as store:
            main = store.main()
            store.propose("should/review-png", report(main["config"], "png_compression"), base=main["commit"])
        with patch.object(studio, "INTELLIGENCE", self.service), studio.ThreadingHTTPServer(
                ("127.0.0.1", 0), studio.StudioHandler) as server:
            thread = Thread(target=server.serve_forever, daemon=True)
            thread.start()
            connection = HTTPConnection("127.0.0.1", server.server_port, timeout=5)
            try:
                origin = f"http://127.0.0.1:{server.server_port}"
                headers = {"Origin": origin, "X-Studio-Token": studio.TOKEN}

                def request(action, value, use_headers=True):
                    connection.request("POST", "/api/intelligence/" + action, body=json.dumps(value),
                                       headers=headers if use_headers else {})
                    response = connection.getresponse()
                    return response.status, json.loads(response.read())

                self.assertEqual(request("status", {}, use_headers=False)[0], 403)
                status, result = request("report", {"branch": "should/review-png", "voice": "graphics"})
                self.assertEqual(status, 200)
                self.assertIn("Decoded-frame parity", result["text"])
                self.assertEqual(result["diff"][0]["after"], 2)
                self.assertEqual(request("report", {"branch": "should/review-png", "voice": "other"})[0], 400)
                self.assertEqual(request("settings", {"enabled": False, "allowed": [], "min_score": 8})[0], 200)
                self.assertEqual(request("benchmark", {"setting": "unknown"})[0], 400)
                response = request("benchmark", {"setting": "png_compression"})
                self.assertEqual(response[0], 200)
                self.assertEqual(response[1]["benchmark"]["phase"], "queued")
                self.assertEqual(request("activity", {"id": "nle", "busy": True})[0], 200)
                self.assertEqual(request("cancel-benchmark", {})[1]["benchmark"]["phase"], "cancelled")
            finally:
                connection.close()
                server.shutdown()
                thread.join()


if __name__ == "__main__":
    unittest.main()
