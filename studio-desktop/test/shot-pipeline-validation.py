from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import unittest

STUDIO = Path(__file__).resolve().parents[1]
FIXTURES = STUDIO / "schemas" / "fixtures"
SHOT = FIXTURES / "waiting-room.shot-pipeline.json"
MANIFEST = FIXTURES / "waiting-room.png-chunk-manifest.json"
sys.path.insert(0, str(STUDIO))

from validate_shot_pipeline import Invalid, check_files, load, validate


class ContractTest(unittest.TestCase):
    def setUp(self):
        self.shot, self.manifest = load(SHOT), load(MANIFEST)

    def test_fixture_through_shell_entrypoint(self):
        subprocess.run([str(STUDIO / "validate-render-inputs.sh"), str(SHOT), str(MANIFEST)],
                       check=True, capture_output=True)

    def test_local_fallback_contract(self):
        routing = self.manifest["routing"]
        routing["mode"] = "local"
        del routing["central_index_id"]
        validate(self.shot, self.manifest)

    def test_reject_bad_inputs(self):
        cases = [
            (("version",), True, "expected 1"),
            (("show", "path"), "bibles/../show.ltkshow", "invalid string format"),
            (("gimp", "assets", 0, "path"), "art/COM1.png", "non-portable"),
            (("gimp", "assets", 0, "path"), "data:image/png;base64,AA==", "invalid string format"),
            (("gimp", "assets", 0, "payload"), "AA==", "unknown member"),
            (("gimp", "layers", 1, "mask_id"), "room-art", "alpha mask or matte"),
            (("continuity", "anchors", 0, "parent_id"), "eyeline", "anchor parent cycle"),
            (("cad", "continuity_state_id"), "other", "state reference differs"),
            (("cad", "cameras", 0, "target_anchor_id"), "unknown", "unknown reference"),
            (("js", "motion", 0, "keyframes", 1, "frame"), 0, "increase strictly"),
            (("js", "motion", 0, "keyframes", 0, "easing", "x1"), 2, "permitted value shape"),
            (("js", "filter_injections", 0, "keyframes", 1, "props", "radius_x_px"), 17, "parameter declaration"),
            (("js", "filter_injections", 0, "keyframes", 1, "props", "amount"), 1, "unknown reference amount"),
            (("js", "beat_grid", "triggers", 0, "frame"), 23, "off the beat"),
            (("js", "fx", 0, "frame"), 25, "linked cue is off the beat"),
            (("js", "physics", 0, "partner_id"), "wall", "requires collide"),
            (("manifest", "routing", "token"), "secret", "unknown member"),
            (("manifest", "routing", "central_index_id"), "ghp_example", "credential-like"),
            (("manifest", "chunks", 0, "continuity_hash"), "1" * 64, "does not match shot state"),
            (("manifest", "chunks", 1, "start_frame"), 47, "gap, overlap"),
            (("manifest", "chunks", 1, "assembly_order"), 0, "unique and contiguous"),
            (("manifest", "chunks", 1, "sequences", "draft", "directory"),
             "frames/draft/waiting-room-push/push-00", "directories overlap"),
            (("manifest", "chunks", 1, "sequences", "final", "resolution", "width"),
             540, "incorrect final resolution"),
            (("manifest", "mux", "output"), "frames/final/output.mp4", "must be under video"),
        ]
        for fields, value, reason in cases:
            with self.subTest(fields=fields, value=value):
                shot, manifest = load(SHOT), load(MANIFEST)
                current, path = (manifest, fields[1:]) if fields[0] == "manifest" else (shot, fields)
                for field in path[:-1]:
                    current = current[field]
                current[path[-1]] = value
                with self.assertRaisesRegex(Invalid, reason):
                    validate(shot, manifest)

    def test_duplicate_members_rejected_at_load(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "bad.json"
            path.write_text('{"version":1,"version":0}')
            with self.assertRaisesRegex(Invalid, "duplicate JSON member"):
                load(path)

    def test_project_files_and_mux_preflight(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            inputs = [self.shot["show"]["path"], *(item["path"] for item in self.shot["gimp"]["assets"])]
            for relative in inputs:
                path = root / relative
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(b"fixture")
            check_files(root, self.shot, self.manifest, None)
            with self.assertRaisesRegex(Invalid, "rendered frame is missing"):
                check_files(root, self.shot, self.manifest, "final")
            png_header = b"\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR"
            for chunk in self.manifest["chunks"]:
                folder = root / chunk["sequences"]["final"]["directory"]
                folder.mkdir(parents=True)
                for frame in range(chunk["start_frame"], chunk["end_frame_exclusive"]):
                    path = folder / f"frame-{frame:06}.png"
                    path.write_bytes(png_header + struct.pack(">II", 1080, 1920))
            check_files(root, self.shot, self.manifest, "final")
            path.write_bytes(png_header + struct.pack(">II", 540, 960))
            with self.assertRaisesRegex(Invalid, "incorrect dimensions"):
                check_files(root, self.shot, self.manifest, "final")
            asset = root / inputs[-1]
            asset.unlink()
            asset.symlink_to(root.parent / "outside.png")
            with self.assertRaisesRegex(Invalid, "resolves outside"):
                check_files(root, self.shot, self.manifest, None)


if __name__ == "__main__":
    unittest.main()
