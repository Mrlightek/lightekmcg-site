"""Local image service tests. The subprocess fixture only tests the interface."""

import base64
import json
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import zlib

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from film import lii, lii_setup

REQUEST = dict(prompt="a blue porcelain bowl", seed=42, steps=6, size="384x512")


def fixture():
    def chunk(name, data):
        return (
            struct.pack(">I", len(data))
            + name
            + data
            + struct.pack(">I", zlib.crc32(name + data))
        )

    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", 384, 512, 8, 2, 0, 0, 0))
        + chunk(b"tEXt", b"prompt\0private")
        + chunk(b"IDAT", zlib.compress(b"\0" * (384 * 3 + 1) * 512))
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

        with (
            patch.dict(os.environ, OPENAI_API_KEY="fixture"),
            patch.object(subprocess, "run", process),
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

        def fake(req, runtime):
            mode = "img2img" if req.get("reference") else "txt2img"
            return dict(
                art="fixture", receipt=dict(config, mode=mode, sha256=mode[0] * 64)
            )

        with patch.object(lii, "generate", side_effect=fake) as inference:
            lii_setup.ensure(root)
            self.assertEqual(inference.call_count, 2)
            lii_setup.ensure(root)
            self.assertEqual(inference.call_count, 2)
            lii_setup.ensure(root, strict=True)
            self.assertEqual(inference.call_count, 4)
            (self.path / "probe.json").write_text("corrupt")
            lii_setup.ensure(root)
            self.assertEqual(inference.call_count, 6)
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
        with patch.object(subprocess, "run", process):
            result = lii.generate(
                dict(REQUEST, reference=ref, finish="shelly", redraw=32), self.path
            )
        self.assertEqual(result["receipt"]["finish"], "shelly")
        self.assertNotIn(ref, json.dumps(result["receipt"]))

    def test_real_bounded_child(self):
        result = subprocess.check_output(lii.bounded_cpu_command([sys.executable,"-c",
            "import resource,json; print(json.dumps(resource.getrlimit(resource.RLIMIT_AS)))"]))
        soft,hard=json.loads(result)
        self.assertTrue(0 < soft <= hard <= 5120*1024**2)

    def test_failure(self):
        with patch.object(
            subprocess, "run", side_effect=subprocess.TimeoutExpired(["test"], 1)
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
