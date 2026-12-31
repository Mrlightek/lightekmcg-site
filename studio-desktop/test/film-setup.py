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
        block = build[build.index("# A normal desktop launch"):build.index("# Keep the editor")]
        script = """set -eu
ltk_arch=x86_64
ltk_app=/tmp/example
ltk_verify=false
ltk_lii=false
ltk_repair=()
python3() { echo "$@"; return "$status"; }
""" + block + 'echo "metal=$ltk_verify"'
        for mode, strict, film, calls in [
                ("false","false","auto",False), ("true","false","auto",True),
                ("false","true","auto",True), ("false","false","no",False),
                ("false","false","yes",True)]:
            for status in (0,1):
                result = subprocess.run(["bash","-c",script],text=True,capture_output=True,
                    env=dict(os.environ,ltk_film=film,ltk_strict=strict,ltk_build_only=mode,status=str(status)))
                self.assertEqual(result.returncode,status if strict=="true" else 0,result.stderr)
                self.assertEqual("install_intel.py --strict" in result.stdout,calls)
                if result.returncode==0:
                    self.assertIn("metal="+strict,result.stdout)

    def test_timeline_retry(self):
        def response(ok):
            return {"OpenTimelineIO":{"verified":ok}}
        for sequence in ([True], [False,True], [False,False]):
            with patch.object(install_intel,"verify",side_effect=list(map(response,sequence))), patch.object(install_intel,"run") as run:
                if sequence[-1]:
                    install_intel.retry_wheel("python","OpenTimelineIO",install_intel.COMPONENTS["timeline"])
                else:
                    with self.assertRaises(RuntimeError):
                        install_intel.retry_wheel("python","OpenTimelineIO",install_intel.COMPONENTS["timeline"])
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
            for name in ("bin/python","bin/ltk-film-geometry","lib/libLLVM-18.dylib","cycles/cycles",Path("cycles/ltk-cycles-core")):
                (p/name).parent.mkdir(exist_ok=True,parents=True)
                (p/name).touch()
            with patch.object(managed,"CURRENT",p):
                self.assertEqual(film_jobs.command()[0],str(p/"bin/python"))
                self.assertEqual(os.environ["LIGHTEK_CYCLES_CORE"],str(p/Path("cycles/ltk-cycles-core")))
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
                         "cycles-sdk/include/OpenImageIO/paramlist.h", "cycles-sdk/bin/cmake", "cycles-build/build/CMakeCache.txt",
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
            stack.enter_context(patch.object(install_intel,"shared_dependencies",return_value=[]))
            build = stack.enter_context(patch.object(install_intel,"install",side_effect=AssertionError))
            sdk = stack.enter_context(patch.object(install_intel,"environment",side_effect=AssertionError))
            run = stack.enter_context(patch.object(install_intel,"run"))
            renderer = stack.enter_context(patch.object(install_intel,"build_renderer"))
            results = {name:dict(verified=name!="Cycles Standalone") for name in engines}
            probe = stack.enter_context(patch.object(install_intel,"verify",side_effect=[
                engines, {"OpenTimelineIO":dict(verified=False)}, {"OpenTimelineIO":dict(verified=True)}, results]))
            args = type("Options",(),dict(repair=False,strict=True))()
            with self.assertRaisesRegex(SystemExit,"Strict film setup failed"):
                install_intel.main(args)
            self.assertFalse(current.is_symlink())
            self.assertEqual(run.call_count,2)
            renderer.assert_called_once()
            self.assertIn(install_intel.HERE/"otio-intel-retry.lock",run.call_args_list[0].args)
            self.assertEqual(renderer.call_args.args[1]["LIGHTEK_CYCLES_BUILD_DIR"],str(job/"cycles-build"))
            self.assertEqual((job/"cycles-sdk/include/fmt/format.h").read_text(),"retained")
            self.assertEqual((job/"cycles-build/build/kernel.cpp.o").read_text(),"retained")
            self.assertEqual(json.loads(report.read_text())["engines"],results)
            probe.assert_called_with(prefix/"bin/python")
            run.reset_mock()
            results["Cycles Standalone"]["verified"] = True
            probe.side_effect = [results, results]
            install_intel.main(args)
            self.assertEqual(current.resolve(),prefix.resolve())
            self.assertEqual(run.call_count,0)
            install_intel.main(args)
            self.assertEqual(run.call_count,0)
            renderer.assert_called_once()
            self.assertEqual(probe.call_count,6)
            build.assert_not_called()
            sdk.assert_not_called()

    def test_all_recovery_routes(self):
        from film import engine_registry as registry
        self.assertEqual(len(registry.ENGINES),14)
        with tempfile.TemporaryDirectory() as folder, contextlib.ExitStack() as stack:
            p=Path(folder)
            stack.enter_context(patch.object(install_intel,"shared_dependencies",return_value=[]))
            stack.enter_context(patch.object(install_intel,"package_tool",return_value="micromamba"))
            stack.enter_context(patch.object(install_intel,"verify",side_effect=lambda py,names: {
                n:dict(verified=False) for n in names}))
            stack.enter_context(patch.object(install_intel,"retry_wheel"))
            stack.enter_context(patch.object(install_intel,"BUILDERS",{
                key:lambda prefix,retry:None for key in install_intel.BUILDERS}))
            def inspect(*args,**kw):
                if "--file" in args:
                    lines=Path(args[-1]).read_text().splitlines()
                    self.assertEqual(lines[0],"@EXPLICIT")
                    self.assertIn("--no-deps",args)
                    self.assertTrue(set(lines[1:]).issubset((ROOT/"film/intel.lock").read_text().splitlines()))
                if "-r" in args:
                    self.assertIn("--require-hashes",args)
                    self.assertTrue(set(Path(args[-1]).read_text().splitlines()).issubset(
                        (ROOT/"film/wheels-intel.lock").read_text().splitlines()))
            stack.enter_context(patch.object(install_intel,"run",side_effect=inspect))
            for name in registry.ENGINES:
                with self.subTest(engine=name):
                    steps=install_intel.repair(p,{name})
                    self.assertEqual(len(steps),1)
                    self.assertEqual(steps[0]["failed"],[name])
                    self.assertIn(name,steps[0]["recheck"])
                    self.assertNotIn("error",steps[0])
            self.assertEqual(len(install_intel.repair(p,{"Ozz Animation","OpenSubdiv"})),1)
            self.assertIn("Cycles",registry.plan({"OpenImageIO"})[0]["recheck"])
            with self.assertRaises(ValueError):
                registry.order({"a":{"requires":["b"]},"b":{"requires":["a"]}})
            with self.assertRaises(ValueError):
                registry.plan(["unknown"])

    def test_recheck_before_dependent_repair(self):
        with patch.object(install_intel,"shared_dependencies",return_value=[]), \
             patch.object(install_intel,"packages") as packages, \
             patch.object(install_intel,"verify",return_value={"Cycles":{"verified":True}}):
            steps=install_intel.repair(ROOT,{"Cycles","OpenImageIO"})
            self.assertEqual([s["component"] for s in steps],["images"])
            packages.assert_called_once()

    def test_active_rollback(self):
        with tempfile.TemporaryDirectory() as d, contextlib.ExitStack() as stack:
            root=Path(d).resolve()
            key=install_intel.runtime_key()
            prefix=root/(key+"-test")/"runtime"
            (prefix/"bin").mkdir(parents=True)
            binary=prefix/"bin/python"
            binary.write_text("original")
            current=root/"current"
            current.symlink_to(prefix)
            checks={n:{"verified":True} for n in verify_runtime.ENGINES}
            report=prefix/"verification.json"
            original=json.dumps(dict(recipe=key,architecture="x86_64",engines=checks))
            report.write_text(original)
            checks["Bullet"]["verified"]=False
            stack.enter_context(patch.dict(os.environ))
            stack.enter_context(patch.object(sys,"platform","darwin"))
            stack.enter_context(patch.object(install_intel.platform,"machine",return_value="x86_64"))
            def mutate(p,failed):
                self.assertEqual(failed,{"Bullet"})
                binary.write_text("unverified")
                return []
            stack.enter_context(patch.multiple(install_intel, ROOT=root, CURRENT=current,repair=mutate,
                                              verify=lambda _:checks))
            with self.assertRaises(SystemExit):
                install_intel.main(type("Args",(),{"repair":False})())
            self.assertEqual(binary.read_text(),"original")
            self.assertEqual(report.read_text(),original)
            self.assertFalse(json.loads((root/"last-attempt.json").read_text())["engines"]["Bullet"]["verified"])

    def test_local_intelligence(self):
        import lom_intelligence as li
        from film import engine_registry as registry
        with tempfile.TemporaryDirectory() as folder, patch.object(managed,"ROOT",Path(folder)):
            checks={n:dict(verified=n!="OpenVDB") for n in registry.ENGINES}
            (Path(folder)/"last-attempt.json").write_text(json.dumps(dict(time=1,engines=checks)))
            key,kwargs=li.parse("Nevaeh.filmHealth()")
            ctx={"results":{k:li.HANDLERS[k]({}) for k in li.ACTIVE[key]["requires"]}}
            result=li.HANDLERS[key](ctx,**kwargs)
            self.assertEqual(result["lastBuild"]["plan"][0]["component"],"volumes")
            self.assertEqual(li.ACTIVE[key]["scope"],"localAnalysis")
            import lom_music_label as label
            def call(action,**kw):
                return label.act(dict(action=action,workspace="university",**kw),Path(folder)/"workshop")
            home = call("toolHome")
            saved = call("toolRun",revision=home["revision"],program="Nevaeh.filmHealth()")
            self.assertEqual(saved["result"]["lastBuild"]["failed"],["OpenVDB"])
            self.assertTrue(saved["run"])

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
            stack.enter_context(patch.object(install_intel,"repair",return_value=[]))
            with self.assertRaisesRegex(SystemExit,"Strict film setup failed"):
                install_intel.main(args)
            self.assertEqual(old,(p/"current").resolve())
            args.strict = True
            with self.assertRaisesRegex(SystemExit,"Strict film setup failed"):
                install_intel.main(args)
            self.assertEqual(old,(p/"current").resolve())
            self.assertTrue(json.loads((old/"verification.json").read_text())["engines"]["OpenMesh"]["verified"])


if __name__ == "__main__":
    unittest.main()
