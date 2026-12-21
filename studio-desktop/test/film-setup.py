"""Offline setup contract tests. Run from studio-desktop with python3 test/film-setup.py."""
import contextlib
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT),str(ROOT/"film")]
import film_jobs
from film import managed, verify_runtime
import install_intel


class Setup(unittest.TestCase):
    def test_locks(self):
        for filename in ("intel.lock","cycles-intel.lock"):
            header,*packages = (ROOT/"film"/filename).read_text().splitlines()
            self.assertEqual(header,"@EXPLICIT")
            self.assertGreater(len(packages),50)
            for p in packages:
                self.assertRegex(p,r"^https://conda\.anaconda\.org/conda-forge/(osx-64|noarch)/[^/]+#[a-f0-9]{64}$")
        wheels = (ROOT/"film/wheels-intel.lock").read_text().splitlines()
        for line in (ROOT/"film/requirements-macos-intel.txt").read_text().splitlines():
            if "==" in line:
                self.assertTrue(any(w.startswith(line+" --hash=sha256:") for w in wheels))

    def test_sdk_link_names(self):
        with tempfile.TemporaryDirectory() as folder:
            p = Path(folder)
            (p/"lib").mkdir()
            versioned = p/"lib/liblzma.5.dylib"
            versioned.touch()
            alias = p/"lib/liblzma.dylib"
            for _ in range(2):
                self.assertEqual(install_intel.prepare_link_libraries(p),str(p/"lib"))
                self.assertTrue(alias.samefile(versioned))
            alias.unlink()
            alias.write_bytes(b"SDK")
            install_intel.prepare_link_libraries(p)
            self.assertEqual(alias.read_bytes(),b"SDK")

    def test_failure_isolation(self):
        with contextlib.redirect_stdout(io.StringIO()):
            checks = verify_runtime.verify("/missing/python")
        self.assertEqual(len(checks),14)
        self.assertFalse(any(v["verified"] for v in checks.values()))

    def test_discovery(self):
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ,{},clear=True):
            p = Path(folder)
            for name in ("bin/python","bin/ltk-film-geometry","lib/libLLVM-18.dylib","cycles/cycles",managed.HOST):
                (p/name).parent.mkdir(exist_ok=True,parents=True)
                (p/name).touch()
            with patch.object(managed,"CURRENT",p):
                self.assertEqual(film_jobs.command()[0],str(p/"bin/python"))
                self.assertEqual(os.environ["LIGHTEK_CYCLES_HOST"],str(p/managed.HOST))
                self.assertIn("LLVM-18",os.environ["DRJIT_LIBLLVM_PATH"])
                os.environ["LIGHTEK_FILM_PYTHON"]="/custom/python"
                self.assertEqual(film_jobs.command()[0],"/custom/python")

    def test_reuse_and_rollback(self):
        def install(prefix):
            (prefix/"bin").mkdir(parents=True)
            (prefix/"bin/python").touch()
        with tempfile.TemporaryDirectory() as folder, contextlib.ExitStack() as stack:
            p = Path(folder)
            stack.enter_context(patch.dict(os.environ))
            stack.enter_context(patch.object(sys,"platform","darwin"))
            stack.enter_context(patch.object(install_intel.platform,"machine",return_value="x86_64"))
            stack.enter_context(patch.multiple(install_intel,ROOT=p,CURRENT=p/"current",media=lambda _:None))
            build = stack.enter_context(patch.object(install_intel,"install",side_effect=install))
            results = {k:dict(verified=True) for k in verify_runtime.ENGINES}
            stack.enter_context(patch.object(install_intel,"verify",return_value=results))
            args = type("Options",(),dict(repair=False))()
            install_intel.main(args)
            old = (p/"current").resolve()
            args.strict = False
            install_intel.main(args)
            self.assertEqual(build.call_count,1)
            args.repair=True
            results["OpenMesh"]["verified"]=False
            with self.assertRaisesRegex(SystemExit,"regressed"):
                install_intel.main(args)
            self.assertEqual(old,(p/"current").resolve())
            args.strict = True
            with self.assertRaisesRegex(SystemExit,"Strict film setup failed"):
                install_intel.main(args)
            self.assertEqual(old,(p/"current").resolve())
            self.assertTrue(json.loads((old/"verification.json").read_text())["engines"]["OpenMesh"]["verified"])


if __name__ == "__main__":
    unittest.main()
