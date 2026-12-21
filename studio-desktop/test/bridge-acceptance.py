"""Contract, fallback, and live bridge-to-University integration checks."""

import copy
import json
import os
from pathlib import Path
import shutil
import sys
from tempfile import TemporaryDirectory
from threading import Event
import unittest
from unittest.mock import patch

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))

from intelligence_service import IntelligenceService
from blender_setup_files import ADDON_ARCHIVE, ADDON_SHA256, extract_addon, verify_sha256
from lightek_intelligence.bridge_telemetry import PRESETS, findings, ingest, lab_record, outcomes, projected, reset
from lightek_intelligence.store import WorkflowStore
from lightek_intelligence.university.lab_record import validate
from lightek_intelligence.university.ledger import University, verify as verify_ledger
from lightek_intelligence.university.studio import action
from verify_bridge import metal_report, roundtrip, verify


def evidence():
    return {"version": 1, "readiness": "ready", "preset_mode": "final", "intel_big_sur": True,
            "cameras": {preset: {"receipt_sha256": "a" * 64, "mount_mm": 0, "aim_mdeg": 0,
                                  "focal_delta_um": 0, "framing_delta_ppm": 3, "frames": 8}
                        for preset in PRESETS},
            "png": {"frames": 8, "filter_applied": True, "av_match": True},
            "roundtrip": {"bridge": True, "standalone": True},
            "metal": {mode: {"samples": 75, "p95_ms": 45, "max_ms": 59} for mode in ("bridge", "standalone")}}


class Acceptance(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()

    def test_findings_remediation_optimization_and_snapshot(self):
        sample = evidence()
        self.assertTrue(all(outcomes(sample).values()))
        sample["cameras"]["wide_24"]["framing_delta_ppm"] = 4001
        sample["metal"]["bridge"]["p95_ms"] = 55
        sample["png"]["filter_applied"] = False
        sample["readiness"] = "addon_missing"
        with WorkflowStore(self.root / "workflow.sqlite") as store:
            original = store.main()["commit"]
            rows = ingest(store, sample)
            self.assertEqual({r["role"] for r in rows},
                             {"cad_spatial", "motion_timing", "graphics_lookdev", "render_pipeline"})
            self.assertEqual(sum(r["branch"].startswith("could/") for r in rows), 1)
            self.assertTrue(all(r["snapshot"] == original for r in rows))
            self.assertEqual(ingest(store, sample), rows)
            service = IntelligenceService(self.root / "workflow.sqlite", lambda: False, lambda: None)
            self.assertIn(rows[0]["branch"], {row["branch"] for row in service.status()["proposals"]})
            report = service.action("report", {"branch": rows[0]["branch"], "voice": "render"})
            self.assertIn(original, report["text"])
            self.assertEqual(report["bridge_finding"]["evidence"], sample)
            with self.assertRaises(ValueError):
                store.merge(rows[0]["branch"])
            with self.assertRaises(ValueError):
                reset(store, rows[0]["branch"], "f" * 64)
            reset(store, rows[0]["branch"], original)
            self.assertTrue(projected(store)[0]["reset"])
            self.assertEqual(store.main()["commit"], original)

    def test_schema_valid_reports_and_actual_local_ledger(self):
        sample = evidence()
        ledger = University(self.root / "university.sqlite3")
        for candidate, track in (("creator", "pipeline_systems"), ("engine_li_001", "intelligence_systems")):
            grade = action("bridge-grade", {"telemetry": sample, "candidate": candidate}, ledger)
            record = validate(grade["record"])
            self.assertEqual((record["track"], record["mastery"]["score"]), (track, 100))
            self.assertEqual(record["credential_ledger"]["status"], "pending")
            self.assertTrue(record["lab"]["passed"])
        self.assertEqual(ledger.status()["credentials"], [])
        self.assertTrue(verify_ledger(ledger.export())["valid"])
        sample["roundtrip"] = {}
        failed = lab_record(sample, "engine_li_001")
        self.assertFalse(failed["lab"]["passed"])
        with self.assertRaises(ValueError):
            action("bridge-grade", {"telemetry": {**sample, "user_path": "/Users/example"}, "candidate": "creator"}, ledger)

    def test_metal_uses_only_continuous_samples_and_does_not_trust_aggregate(self):
        source = self.root / "metal.json"
        rows = [{"gpu": "Intel Iris", "sampleMilliseconds": 40, "continuous": True}] * 60
        rows += [{"gpu": "Intel Iris", "sampleMilliseconds": 2500, "continuous": True}]
        rows += [{"gpu": "Intel Iris", "sampleMilliseconds": 900, "continuous": False}]
        source.write_text(json.dumps({"gpu": "Intel Iris", "bridgeMode": "bridge", "frameCount": len(rows), "p95FrameMilliseconds": 1, "samples": rows}))
        measured = metal_report(source, "bridge")
        self.assertIsNone(metal_report(source, "standalone"))
        self.assertEqual(measured, {"samples": 61, "max_ms": 2500, "p95_ms": 40})
        sample = evidence()
        sample["metal"]["bridge"] = measured
        self.assertIn("iris-frame-stall", [finding[1] for finding in findings(sample)])
        self.assertFalse(outcomes(sample)["device"])

    def test_roundtrip_checks_actual_project_edit_and_reopened_copy(self):
        source = {"format": "lightek.studio", "show": "Nerd Gang", "title": "Signed Bridge QA standalone",
                  "actors": [{"id": "nevaeh"}, {"id": "havic"}], "shots": [{"focal": 24}, {}, {}],
                  "lines": [{"active": "take", "takes": [{"id": "take", "audio": "data:audio/wav;base64,QQ=="}]}]}
        edited = self.root / "edited.ltkstudio"
        reopened = self.root / "reopened.ltkstudio"
        for path in (edited, reopened):
            path.write_text(json.dumps(source))
        (self.root / "playback-confirmed.txt").write_text("standalone")
        with patch("verify_bridge.media", return_value=True) as clip, patch("verify_bridge.run", return_value=b"\x01"):
            self.assertTrue(roundtrip(self.root, "standalone", "ffprobe", "ffmpeg"))
            clip.assert_called_once_with(self.root / "timeline.mp4", "ffprobe")
            reopened.write_text(json.dumps({**source, "title": "Signed"}))
            self.assertFalse(roundtrip(self.root, "standalone", "ffprobe", "ffmpeg"))

    def test_missing_blender_never_runs_a_worker(self):
        with patch("verify_bridge.run", side_effect=AssertionError("worker should not start")):
            sample = verify(self.root, str(self.root / "missing"), None, "draft", "", "", None)
        self.assertEqual(sample["readiness"], "blender_missing")
        self.assertFalse(any(outcomes(sample).values()))
        self.assertTrue(findings(sample)[0][0] == "should")
        wrong = copy.deepcopy(sample)
        wrong["metal"] = {"bridge": {"samples": 48, "p95_ms": 46, "max_ms": 12}}
        with self.assertRaises(ValueError):
            outcomes(wrong)

    @unittest.skipUnless(os.environ.get("LTK_BLENDER_QA_BINARY"), "opt-in real Blender bridge acceptance")
    def test_actual_blender_presets_filter_mux(self):
        archive = STUDIO / "dependencies" / ADDON_ARCHIVE
        cancel = Event()
        verify_sha256(archive, ADDON_SHA256, cancel)
        extract_addon(archive, self.root, cancel)
        sample = verify(self.root, os.environ["LTK_BLENDER_QA_BINARY"], str(self.root / "lightek_blender_tools"),
                        "draft", shutil.which("ffmpeg"), shutil.which("ffprobe"), None)
        result = outcomes(sample)
        self.assertTrue(all(result[key] for key in ("bridge", "camera", "png")), sample)
        self.assertFalse(result["device"])
        self.assertTrue((self.root / "verification-bridge.mp4").is_file())


if __name__ == "__main__":
    unittest.main()
