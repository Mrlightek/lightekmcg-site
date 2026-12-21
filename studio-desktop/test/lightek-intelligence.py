import copy
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from threading import Thread
import unittest

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))

from engine_packages import archive, digest, canonical, read_lock, registry, stage, verified_packages
from lightek_intelligence import DEFAULT_CONFIG, WorkflowStore, evaluate, recommend, trusted_config
from lightek_intelligence.store import platform_id


def report(settings=None, config=None):
    lock = read_lock(registry())
    base = config or dict(DEFAULT_CONFIG)
    sample = {"frames": 24, "elapsed_ms": 30000, "peak_rss_mib": 1300, "failed_frames": 0,
              "pixel_match": True, "av_match": True, "continuity_match": True}
    return {
        "version": 1, "platform": platform_id(), "workload_sha256": "1" * 64,
        "engine_set_sha256": digest(canonical(lock)),
        "baseline": {"config": base, "samples": [dict(sample) for _ in range(3)]},
        "candidate": {"config": settings or {**base, "png_compression": 2},
                      "samples": [{**sample, "elapsed_ms": 24000} for _ in range(3)]},
    }


class IntelligenceTest(unittest.TestCase):
    def setUp(self):
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.path = self.root / "workflow.sqlite3"

    def test_score_recommendation_and_closed_telemetry(self):
        evidence = report()
        result = evaluate(evidence)
        self.assertEqual(result["score"], 16)
        self.assertTrue(result["passed"])
        self.assertEqual(result, evaluate(json.loads(json.dumps(evidence, sort_keys=True))))
        self.assertEqual([item["branch_prefix"] for item in recommend(evidence)], ["should", "could"])
        for sample in evidence["candidate"]["samples"]:
            sample["peak_rss_mib"] = 1365
        self.assertTrue(evaluate(evidence)["passed"])
        evidence["candidate"]["samples"][0]["pixel_match"] = False
        self.assertFalse(evaluate(evidence)["passed"])
        broken = copy.deepcopy(evidence)
        broken["candidate"]["samples"][0]["stdout"] = "ignored"
        with self.assertRaisesRegex(ValueError, "fields"):
            evaluate(broken)
        broken = copy.deepcopy(evidence)
        broken["baseline"]["samples"][0]["frames"] = 12
        with self.assertRaisesRegex(ValueError, "same frame"):
            evaluate(broken)

    def test_auto_merge_and_rollback(self):
        evidence = report()
        with WorkflowStore(self.path) as store:
            base = store.main()["commit"]
            candidate = store.propose("should/compress", evidence, base=base)["commit"]
            with self.assertRaisesRegex(ValueError, "Auto-merge is off"):
                store.merge("should/compress", automatic=True, current_engine_set=evidence["engine_set_sha256"])
            store.set_policy({"enabled": True, "min_score": 8, "allowed": ["render_threads"]})
            with self.assertRaisesRegex(ValueError, "allowlist"):
                store.merge("should/compress", automatic=True, current_engine_set=evidence["engine_set_sha256"])
            store.set_policy({"enabled": True, "min_score": 20, "allowed": ["png_compression"]})
            with self.assertRaisesRegex(ValueError, "threshold"):
                store.merge("should/compress", automatic=True, current_engine_set=evidence["engine_set_sha256"])
            store.set_policy({"enabled": True, "min_score": 8, "allowed": ["png_compression"]})
            with self.assertRaisesRegex(ValueError, "engine set"):
                store.merge("should/compress", automatic=True, current_engine_set="2" * 64)
            store.merge("should/compress", automatic=True, current_engine_set=evidence["engine_set_sha256"])
            self.assertEqual(trusted_config(self.path)["png_compression"], 2)
            head = store.main()["commit"]
            self.assertEqual(store.history()[0]["candidate"], candidate)
            with self.assertRaisesRegex(ValueError, "earlier main"):
                store.rollback(candidate)
            restored = store.rollback(base)
            self.assertEqual(restored["config"], dict(DEFAULT_CONFIG))
            self.assertNotEqual(restored["commit"], base)
            self.assertEqual(store.history()[0]["parent"], head)
            self.assertEqual(store.events()[-1]["kind"], "rollback")

    def test_experiments_stale_merges_and_concurrency(self):
        evidence = report()
        with WorkflowStore(self.path) as store:
            base = store.main()["commit"]
            for branch in ("could/test", "should/one", "should/two"):
                store.propose(branch, evidence, base=base)
            store.set_policy({"enabled": True, "min_score": 8, "allowed": ["png_compression"]})
            with self.assertRaisesRegex(ValueError, "manual merge"):
                store.merge("could/test", automatic=True, current_engine_set=evidence["engine_set_sha256"])
        results = []

        def merge(branch):
            with WorkflowStore(self.path) as store:
                try:
                    results.append(store.merge(branch)["commit"])
                except ValueError as exc:
                    results.append(str(exc))

        threads = [Thread(target=merge, args=(branch,)) for branch in ("should/one", "should/two")]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        self.assertEqual(sum("stale" in value for value in results), 1)
        with WorkflowStore(self.path) as store:
            self.assertEqual(len(store.history()), 2)
            new_base = store.main()
            experiment = report({**new_base["config"], "render_threads": 3}, new_base["config"])
            store.propose("could/extra-thread", experiment, base=new_base["commit"])
            store.merge("could/extra-thread")
            self.assertEqual(store.main()["config"]["render_threads"], 3)

    def test_compatible_engine_bump_does_not_change_consumer_archive(self):
        engines = registry()
        before = archive("png-delivery", engines["png-delivery"])
        old = archive("raster", engines["raster"])
        engines["raster"]["version"] = "1.0.1"
        self.assertNotEqual(old, archive("raster", engines["raster"]))
        self.assertEqual(engines["png-delivery"]["requires"]["raster"], 1)
        self.assertEqual(before, archive("png-delivery", engines["png-delivery"]))

    def test_packaged_source_and_cache_have_same_ownership(self):
        cache = self.root / "cache"
        tool = [sys.executable, str(STUDIO / "engine_packages.py")]
        subprocess.run([*tool, "build", str(cache)], check=True)
        engines = registry()
        dest = self.root / "package"
        engine_set = stage(dest, engines, cache)
        subprocess.run([*tool, "stage-host-assets", str(dest)], check=True)
        lock, packages = verified_packages(engines)
        self.assertEqual(engine_set, digest(canonical(lock)))
        for package in packages.values():
            for name, content in package.items():
                self.assertEqual((dest / name).read_bytes(), content)
        subprocess.run([sys.executable, "-m", "lightek_intelligence", "--store",
                        str(self.path), "status"], cwd=dest, check=True, capture_output=True)
        subprocess.run([sys.executable, str(dest / "validate_shot_pipeline.py"),
                        str(dest / "schemas/fixtures/waiting-room.shot-pipeline.json"),
                        str(dest / "schemas/fixtures/waiting-room.png-chunk-manifest.json")],
                       check=True, capture_output=True)
        pin = lock["engines"]["cad"]["archive"]
        (cache / pin).write_bytes(b"unexpected")
        unused = self.root / "unused"
        with self.assertRaisesRegex(ValueError, "does not match"):
            stage(unused, engines, cache)
        self.assertFalse(unused.exists())


if __name__ == "__main__":
    unittest.main()
