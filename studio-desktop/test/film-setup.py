"""Offline setup contract tests. Run from studio-desktop with python3 test/film-setup.py."""
import contextlib
import io
import json
import os
from pathlib import Path
import sys
import subprocess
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
        fmt = next(p for p in (ROOT/"film/intel.lock").read_text().splitlines() if "/fmt-" in p)
        self.assertIn(fmt,packages)
        wheels = (ROOT/"film/wheels-intel.lock").read_text().splitlines()
        for line in (ROOT/"film/requirements-macos-intel.txt").read_text().splitlines():
            if "==" in line:
                self.assertTrue(any(w.startswith(line+" --hash=sha256:") for w in wheels))

    def test_intel_default(self):
        build = (ROOT/"macos/Build-Lightek-Studio.command").read_text()
        block = build[build.index("# On Intel every"):build.index('if [[ -x "$ltk_managed')]
        for mode in ("true","false"):
            script = """set -eu
ltk_film=auto
ltk_arch=x86_64
ltk_app=/tmp/example
ltk_verify=false
ltk_strict=false
ltk_repair=()
python3() { echo "$@"; return "$status"; }
""" + block + 'echo "$ltk_verify"'
            for status in (0,1):
                result = subprocess.run(["bash","-c",script], text=True, capture_output=True,
                    env=dict(os.environ,ltk_build_only=mode,status=str(status)))
                self.assertEqual(result.returncode,status)
                self.assertIn("install_intel.py --strict",result.stdout)
                if not status:
                    self.assertTrue(result.stdout.strip().endswith("true"))

    def test_timeline_retry(self):
        def response(ok):
            return {"OpenTimelineIO":{"verified":ok}}
        for sequence in ([True], [False,True], [False,False]):
            with patch.object(install_intel,"verify",side_effect=list(map(response,sequence))), patch.object(install_intel,"run") as run:
                if sequence[-1]:
                    install_intel.check_timeline("python")
                else:
                    with self.assertRaises(RuntimeError):
                        install_intel.check_timeline("python")
                self.assertEqual(run.call_count,0 if sequence[0] else 2)
                if run.called:
                    self.assertIn("--require-hashes",run.call_args_list[0].args)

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

    def test_resume_prior_intel_build(self):
        with tempfile.TemporaryDirectory() as folder, contextlib.ExitStack() as stack:
            root = Path(folder)
            current = root/"current"
            job = root/"607fee525d568516-bg8hop8f"
            prefix = job/"runtime"
            for path in ("runtime/bin/python", "runtime/include/fmt/format.h",
                         "cycles-sdk/include/OpenImageIO/paramlist.h", "cycles-build/build/CMakeCache.txt",
                         "cycles-build/build/kernel.cpp.o"):
                f = job/path
                f.parent.mkdir(parents=True, exist_ok=True)
                f.write_text("retained")
            engines = {name:dict(verified=name not in ("OpenTimelineIO", "Cycles Standalone"))
                       for name in verify_runtime.ENGINES}
            report = prefix/"verification.json"
            report.write_text(json.dumps(dict(recipe="607fee525d568516",architecture="x86_64",engines=engines)))
            other = root/"unrelated-newer/runtime"
            other.mkdir(parents=True)
            (other/"verification.json").write_text("invalid")
            stack.enter_context(patch.dict(os.environ))
            stack.enter_context(patch.object(sys,"platform","darwin"))
            stack.enter_context(patch.object(install_intel.platform,"machine",return_value="x86_64"))
            stack.enter_context(patch.multiple(install_intel, ROOT=root, CURRENT=current, media=lambda _:None))
            build = stack.enter_context(patch.object(install_intel,"install",side_effect=AssertionError))
            sdk = stack.enter_context(patch.object(install_intel,"environment",side_effect=AssertionError))
            run = stack.enter_context(patch.object(install_intel,"run"))
            results = {name:dict(verified=name!="Cycles Standalone") for name in engines}
            probe = stack.enter_context(patch.object(install_intel,"verify",side_effect=[
                {"OpenTimelineIO":dict(verified=False)}, {"OpenTimelineIO":dict(verified=True)}, results]))
            args = type("Options",(),dict(repair=False,strict=True))()
            with self.assertRaisesRegex(SystemExit,"Strict film setup failed"):
                install_intel.main(args)
            self.assertFalse(current.is_symlink())
            self.assertEqual(run.call_count,3)
            self.assertIn(install_intel.HERE/"otio-intel-retry.lock",run.call_args_list[0].args)
            self.assertEqual(run.call_args.kwargs["env"]["LIGHTEK_CYCLES_BUILD_DIR"],str(job/"cycles-build"))
            self.assertEqual((job/"cycles-sdk/include/fmt/format.h").read_text(),"retained")
            self.assertEqual((job/"cycles-build/build/kernel.cpp.o").read_text(),"retained")
            self.assertEqual(json.loads(report.read_text())["engines"],results)
            probe.assert_called_with(prefix/"bin/python")
            run.reset_mock()
            results["Cycles Standalone"]["verified"] = True
            probe.side_effect = [results, results]
            install_intel.main(args)
            self.assertEqual(current.resolve(),prefix.resolve())
            self.assertEqual(run.call_count,1)
            self.assertEqual(run.call_args.args[0],"bash")
            install_intel.main(args)
            self.assertEqual(run.call_count,1)
            self.assertEqual(probe.call_count,5)
            build.assert_not_called()
            sdk.assert_not_called()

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
