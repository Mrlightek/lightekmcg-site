"""Local image service tests. The subprocess fixture only tests the interface."""

import base64
import json
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch
import zlib

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from film import lii, lii_setup

REQUEST = dict(prompt="a blue porcelain bowl", seed=42, steps=6, size="384x512")


def fixture(width=384, height=512, pixel=0):
    def chunk(name, data):
        return (
            struct.pack(">I", len(data))
            + name
            + data
            + struct.pack(">I", zlib.crc32(name + data))
        )

    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
        + chunk(b"tEXt", b"prompt\0private")
        + chunk(b"IDAT", zlib.compress((b"\0" + bytes([pixel]) * (width * 3)) * height))
        + chunk(b"IEND", b"")
    )


class Local(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name)
        self.cli = self.path / "sd-cli"
        self.cli.write_text("fixture")
        model = self.path / "model.safetensors"
        model.write_text("fixture")
        (self.path / "install.json").write_text(
            json.dumps(dict(engine=lii.digest(self.cli), model=lii.digest(model)))
        )

    def test_request(self):
        for bad in [
            dict(seed=True),
            dict(redraw=50),
            dict(redraw=100, reference=lii.PREFIX),
            dict(steps=0),
            dict(prompt=""),
            dict(prompt="<lora:bad>"),
            dict(size="4K"),
            dict(reference="file:///etc"),
            dict(model="other"),
        ]:
            with self.assertRaises(ValueError):
                lii.generate(dict(REQUEST, **bad), self.path)
        self.cli.write_text("modified")
        with self.assertRaisesRegex(ValueError, "changed"):
            lii.generate(REQUEST, self.path)

    def test_private(self):
        dirs = []

        def process(args, cwd, env, **kwargs):
            dirs.append(cwd)
            self.assertNotIn("OPENAI_API_KEY", env)
            self.assertNotIn(REQUEST["prompt"], args)
            self.assertEqual((cwd / "brief.txt").read_text(), REQUEST["prompt"])
            self.assertEqual("--init-img" in args, len(dirs) == 2)
            (cwd / "result.png").write_bytes(fixture())
            return {}

        with (
            patch.dict(os.environ, OPENAI_API_KEY="fixture"),
            patch.object(lii, "run_bounded", process),
        ):
            first = lii.generate(REQUEST, self.path)
            second = lii.generate(dict(REQUEST, reference=first["art"]), self.path)
        self.assertEqual(second["receipt"]["mode"], "img2img")
        self.assertNotIn(b"private", base64.b64decode(first["art"].split(",")[1]))
        self.assertFalse(any(p.exists() for p in dirs))

    def test_setup(self):
        root = self.path / "managed"
        with patch.object(subprocess, "run") as install:
            lii_setup.ensure(root)
            self.assertEqual(install.call_args.args[0][-1], "--download-sd15")
        (root / "current").symlink_to(self.path)
        self.cli.chmod(0o700)
        meta = self.path / "install.json"
        config = dict(json.loads(meta.read_text()), revision=lii_setup.REVISION)
        meta.write_text(json.dumps(config))

        def fake(req, runtime, _measurement, _diagnostics, _production_lease=None, _cpu_profile="standard"):
            # Synthetic fixture only; the test does not certify a real model.
            mode = "img2img" if req.get("reference") else "txt2img"
            source = runtime / "fixture.png"
            source.write_bytes(fixture(256, 320, 42 if mode == "img2img" else 7))
            raw = lii.clean_png(source, (256, 320))
            _measurement.update(peakRSSBytes=1024, addressSpaceCeilingBytes=lii.CPU_CAP_BYTES)
            import hashlib
            ref = req.get("reference")
            return dict(
                art=lii.PREFIX + base64.b64encode(raw).decode(),
                receipt=dict(config, mode=mode, size=req["size"], steps=req["steps"],
                             sha256=hashlib.sha256(raw).hexdigest(),
                             referenceSHA256=hashlib.sha256(base64.b64decode(ref[len(lii.PREFIX):])).hexdigest() if ref else None)
            )

        with patch.object(lii, "generate", side_effect=fake) as inference:
            lii_setup.ensure(root)
            self.assertEqual(inference.call_count, 2)
            lii_setup.ensure(root)
            self.assertEqual(inference.call_count, 2)
            lii_setup.ensure(root, strict=True)
            self.assertEqual(inference.call_count, 4)
            self.assertTrue(lii_setup.tested(self.path, config))
            # A saved receipt alone must never activate a model.
            (self.path / lii_setup.PROBE_FILES[0]).unlink()
            self.assertFalse(lii_setup.tested(self.path, config))
            lii_setup.ensure(root)
            self.assertEqual(inference.call_count, 6)
            (self.path / lii_setup.PROBE_FILES[1]).write_bytes(b"not a PNG")
            self.assertFalse(lii_setup.tested(self.path, config))
            lii_setup.ensure(root)
            self.assertEqual(inference.call_count, 8)
            (self.path / "probe.json").write_text("corrupt")
            lii_setup.ensure(root)
            self.assertEqual(inference.call_count, 10)
        self.cli.write_text("damaged")
        with patch.object(
            subprocess, "run", side_effect=subprocess.CalledProcessError(1, "setup")
        ) as repair:
            with self.assertRaises(subprocess.CalledProcessError):
                lii_setup.ensure(root)
            self.assertEqual(repair.call_args.args[0][-1], config["model"])
            self.assertEqual((root / "current").resolve(), self.path)
        (self.path / "model.safetensors").write_text("corrupt")
        with self.assertRaisesRegex(ValueError, "custom"):
            lii_setup.ensure(root)

    def test_shelly_mode(self):
        with self.assertRaisesRegex(ValueError, "reference"):
            lii.generate(dict(REQUEST, finish="shelly"), self.path)

        def process(args, cwd, **kwargs):
            self.assertIn("--negative-prompt", args)
            self.assertEqual(args[args.index("--strength") + 1], "0.32")
            self.assertIn("stylized", (cwd / "brief.txt").read_text())
            (cwd / "result.png").write_bytes(fixture())

        ref = lii.PREFIX + base64.b64encode(fixture()).decode()
        with patch.object(lii, "run_bounded", process):
            result = lii.generate(
                dict(REQUEST, reference=ref, finish="shelly", redraw=32), self.path
            )
        self.assertEqual(result["receipt"]["finish"], "shelly")
        self.assertNotIn(ref, json.dumps(result["receipt"]))

    def test_failed_inherited_limit_not_qualified_by_reapply(self):
        observation = dict(softBytes=lii.CPU_CAP_BYTES, hardBytes=lii.CPU_CAP_BYTES,
                           oversizedMappingRejected=False, sharedMappingRejected=False,
                           privateMappingRejected=True)
        reapplied = dict(observation, oversizedMappingRejected=True, sharedMappingRejected=True)
        with patch.object(lii, "_limit_observation", side_effect=[observation, reapplied]) as check:
            with self.assertRaises(lii.CpuLimitError) as caught:
                lii.verify_cpu_limit()
        self.assertEqual(check.call_count, 2)
        self.assertEqual(caught.exception.observation["inherited"], observation)
        self.assertEqual(caught.exception.observation["reappliedInDiagnosticChild"], reapplied)

    def test_low_memory_arguments_preserve_dimensions_steps_and_seed(self):
        request = dict(REQUEST, size="512x768", steps=24)
        def process(args, cwd, env, **kwargs):
            self.assertEqual(args[args.index("--width")+1],"512")
            self.assertEqual(args[args.index("--height")+1],"768")
            self.assertEqual(args[args.index("--steps")+1],"24")
            self.assertEqual(args[args.index("--seed")+1],"42")
            self.assertEqual(args[args.index("--threads")+1],"1")
            self.assertEqual(env["OMP_NUM_THREADS"],"1")
            self.assertIn("--vae-tiling",args)
            (cwd/"result.png").write_bytes(fixture(512,768))
            return dict(peakRSSBytes=1024,addressSpaceCeilingBytes=lii.CPU_CAP_BYTES)
        measured={}
        with patch.object(lii,"run_bounded",side_effect=process):
            result=lii.generate(request,self.path,_measurement=measured,_cpu_profile="low-memory")
        self.assertEqual(result["receipt"]["size"],"512x768")
        self.assertEqual(result["receipt"]["steps"],24)
        self.assertEqual(measured["cpuProfile"],"low-memory")

    def test_failure_classification_only_current_synthetic_log(self):
        log=self.path/"diagnostics.log"
        log.write_text("failed to allocate memory")
        offset=log.stat().st_size
        with log.open("a") as stream: stream.write("ordinary exit")
        self.assertEqual(lii._synthetic_failure(log,offset),"LII_WORKER_EXIT")
        self.assertEqual(lii._synthetic_failure(log,0),"LII_MEMORY_ALLOCATION_FAILED")
        self.assertEqual(lii._synthetic_failure(None,0),"LII_WORKER_EXIT")

    def test_real_bounded_child(self):
        result = subprocess.check_output(lii.bounded_cpu_command([sys.executable,"-c",
            "import resource,json; print(json.dumps(resource.getrlimit(resource.RLIMIT_AS)))"]))
        soft,hard=json.loads(result)
        self.assertTrue(0 < soft <= hard <= 5120*1024**2)
        checks = lii.verify_cpu_limit()
        self.assertTrue(checks["oversizedMappingRejected"])
        metrics = lii.run_bounded([sys.executable, "-c", "a=bytearray(8*1024*1024)"],
            cwd=self.path, env=os.environ.copy(), timeout=10, stdout=None, stderr=None)
        self.assertTrue(0 < metrics["peakRSSBytes"] <= lii.CPU_CAP_BYTES)
        with self.assertRaises(subprocess.TimeoutExpired):
            lii.run_bounded([sys.executable, "-c", "import time; time.sleep(30)"],
                cwd=self.path, env=os.environ.copy(), timeout=0.2, stdout=None, stderr=None)

    def test_native_child_retains_production_lock(self):
        # Actual child process, not a model. A killed Studio parent must not
        # release the inherited flock while its native worker is still alive.
        from film import managed
        script = """from pathlib import Path
from film import managed, lii
import os, sys
managed.ROOT = Path(sys.argv[1])
with managed.acquire_production() as lease:
    lii.run_bounded([sys.executable, "-c",
        "from pathlib import Path; import time; Path('ready').touch(); time.sleep(2)"],
        cwd=managed.ROOT, env=os.environ.copy(), timeout=10,
        stdout=None, stderr=None, lease=lease)
"""
        root = Path(__file__).resolve().parents[1]
        with patch.object(managed, "ROOT", self.path):
            parent = subprocess.Popen([sys.executable, "-c", script, str(self.path)], cwd=root)
            try:
                deadline=time.monotonic()+5
                while not (self.path / "ready").exists() and time.monotonic()<deadline:
                    time.sleep(0.02)
                self.assertTrue((self.path / "ready").exists())
                parent.kill()
                parent.wait(5)
                with self.assertRaisesRegex(ValueError, "production render"):
                    managed.acquire_production()
                deadline=time.monotonic()+5
                while True:
                    try:
                        with managed.acquire_production():
                            break
                    except ValueError:
                        if time.monotonic()>=deadline:
                            raise
                        time.sleep(0.1)
            finally:
                if parent.poll() is None:
                    parent.kill()
                    parent.wait(5)

    def test_failure(self):
        with patch.object(
            lii, "run_bounded", side_effect=subprocess.TimeoutExpired(["test"], 1)
        ):
            with self.assertRaisesRegex(ValueError, f"{lii.generation_timeout() // 60} minutes"):
                lii.generate(REQUEST, self.path)
        self.assertFalse(lii.LOCK.locked())
        with lii.LOCK, self.assertRaisesRegex(ValueError, "already"):
            lii.generate(REQUEST, self.path)
        png = self.path / "out.png"
        png.write_bytes(fixture()[:-2])
        with self.assertRaises(ValueError):
            lii.clean_png(png, (384, 512))
        with self.assertRaisesRegex(ValueError, "missing"):
            lii.generate(REQUEST, self.path / "empty")

    @unittest.skipUnless(
        os.getenv("LS_LII_LIVE") == "1", "requires installed local model"
    )
    def test_live(self):
        first = lii.generate(REQUEST)
        second = lii.generate(dict(REQUEST, reference=first["art"]))
        self.assertNotEqual(first["receipt"]["sha256"], second["receipt"]["sha256"])


if __name__ == "__main__":
    unittest.main()
