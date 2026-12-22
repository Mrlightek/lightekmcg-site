"""Exercise the missing-renderer repair paths without mutating an installed runtime."""

import os
import sys
import tempfile
import unittest
from types import SimpleNamespace
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from film import install_intel as installer


class RendererRepair(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.prefix = self.root / "runtime"
        self.sdk = self.root / "cycles-sdk"
        self.sdk.mkdir()
        (self.sdk / "lib").mkdir()

    def test_incremental_build(self):
        # Exercise the real compiler under the installer's environment. Stand in
        # for the upstream checkout, not the separate functional render probe.
        for path in (
            "cycles-sdk/include/OpenImageIO/paramlist.h",
            "cycles-sdk/bin/cmake",
            "runtime/include/fmt/format.h",
            "cycles-build/build/retained.o",
        ):
            file = self.root / path
            file.parent.mkdir(parents=True, exist_ok=True)
            file.touch()
        (self.root / "install-cycles.sh").write_text("""set -eu
test -f "$LIGHTEK_CYCLES_BUILD_DIR/build/retained.o"
test "$MACOSX_DEPLOYMENT_TARGET" = "11.0"
mkdir -p "$LIGHTEK_CYCLES_PREFIX"
printf '#include <fmt/format.h>\\nint main(){}\\n' | c++ -x c++ - -o "$LIGHTEK_CYCLES_PREFIX/cycles"
""")
        with (
            patch.object(installer, "HERE", self.root),
            patch.object(installer, "environment", side_effect=AssertionError),
        ):
            installer.renderer(self.prefix, True)
        self.assertTrue(os.access(self.prefix / "cycles/cycles", os.X_OK))
        self.assertTrue((self.sdk / "include/fmt/format.h").is_file())

    def test_first_diagnostic(self):
        log = self.root / "cycles-build.log"
        with self.assertRaisesRegex(RuntimeError, "missing-header"):
            installer.build_renderer(
                [
                    "bash",
                    "-c",
                    "echo 'fatal error: missing-header' >&2; echo 'make: Error 2'; exit 2",
                ],
                os.environ,
                log,
            )
        self.assertIn("make: Error 2", log.read_text())

    def test_only_missing_packages(self):
        (self.sdk / "bin").mkdir()
        (self.sdk / "bin/cmake").touch()
        (self.sdk / "include/OpenImageIO").mkdir(parents=True)
        (self.sdk / "include/OpenImageIO/paramlist.h").touch()

        def restore(*args):
            lines = Path(args[-1]).read_text().splitlines()
            self.assertEqual(len(lines), 2)
            self.assertIn("/fmt-", lines[1])
            self.assertIn(lines[1], (installer.HERE / "cycles-intel.lock").read_text())
            (self.sdk / "include/fmt").mkdir()
            (self.sdk / "include/fmt/format.h").touch()

        with (
            patch.object(installer, "package_tool", return_value="test"),
            patch.object(installer, "run", side_effect=restore),
        ):
            installer.repair_sdk(self.prefix)

    failure = """CMake Warning (dev): CMP0167
[ 23%] Linking CXX executable ../../bin/zstd_compress
Undefined symbols for architecture x86_64:
  "std::__1::__vector_base_common<true>::__throw_length_error() const", referenced from:
      _main in zstd_compress.cpp.o
ld: symbol(s) not found for architecture x86_64
clang: error: linker command failed with exit code 1
make: *** [all] Error 2
"""

    def test_saved_link_failure(self):
        log = self.root / "cycles-build.log"
        log.write_text(self.failure)
        diagnosis = installer.renderer_diagnosis(log)
        self.assertIn("throw_length_error", diagnosis["summary"])
        self.assertEqual(diagnosis["target"], "zstd_compress")
        sdk = self.root / "Mac OS.sdk"
        stub = sdk / "usr/lib/libc++.tbd"
        stub.parent.mkdir(parents=True)
        stub.touch()
        with (
            patch.object(installer, "sys", SimpleNamespace(platform="darwin")),
            patch.object(installer.platform, "machine", return_value="x86_64"),
            patch.object(installer.subprocess, "check_output", return_value=str(sdk)),
            patch.object(
                installer,
                "apple_link_probe",
                side_effect=[(False, self.failure), (True, "Apple libc++")],
            ) as probe,
            patch.object(installer, "build_renderer") as build,
        ):
            env = {"LIBRARY_PATH": str(self.sdk / "lib")}
            recovery = installer.resume_renderer(
                ["bash", "install-cycles.sh"], env, self.root
            )
            self.assertEqual(recovery["action"], "apple-libcxx")
            self.assertEqual(probe.call_count, 2)
            build.assert_called_once()
            cmd, modified, _ = build.call_args.args
            self.assertIn("CMAKE_EXE_LINKER_FLAGS", cmd[-1])
            overlay = self.root / "cycles-build/apple-cxx"
            self.assertEqual((overlay / "libc++.tbd").resolve(), stub)
            self.assertEqual(
                modified["LIBRARY_PATH"].split(os.pathsep)[0], str(overlay)
            )
            self.assertEqual(
                (self.root / "cycles-build.before-repair.log").read_text(), self.failure
            )
            self.assertEqual(env["LIBRARY_PATH"], str(self.sdk / "lib"))

    def test_fresh_log_retries_only_once(self):
        env = dict(os.environ, LIBRARY_PATH=str(self.sdk / "lib"))

        def fail(cmd, env, log):
            log.write_text(self.failure)
            raise RuntimeError("link failed")

        with (
            patch.object(installer, "build_renderer", side_effect=fail) as build,
            patch.object(installer, "apple_link_repair", return_value=self.sdk) as fix,
        ):
            with self.assertRaisesRegex(RuntimeError, "link failed"):
                installer.resume_renderer(["bash"], env, self.root)
            self.assertEqual(build.call_count, 2)
            fix.assert_called_once()

    def test_no_unproven_switch(self):
        sdk = self.root / "MacOS.sdk"
        stub = sdk / "usr/lib/libc++.tbd"
        stub.parent.mkdir(parents=True)
        stub.touch()
        log = self.root / "cycles-build.log"
        log.write_text(self.failure)
        diagnosis = installer.renderer_diagnosis(log)
        with (
            patch.object(installer, "sys", SimpleNamespace(platform="darwin")),
            patch.object(installer.platform, "machine", return_value="x86_64"),
            patch.object(installer.subprocess, "check_output", return_value=str(sdk)),
        ):
            for result in [(True, "ok"), (False, "No space left on device")]:
                with patch.object(
                    installer, "apple_link_probe", return_value=result
                ) as probe:
                    self.assertIsNone(
                        installer.apple_link_repair(self.root, {}, diagnosis)
                    )
                    probe.assert_called_once()
            with patch.object(
                installer, "apple_link_probe", return_value=(False, self.failure)
            ):
                with self.assertRaisesRegex(RuntimeError, "No link flags changed"):
                    installer.apple_link_repair(self.root, {}, diagnosis)

    def test_unknown_symbol_is_evidence_only(self):
        log = self.root / "cycles-build.log"
        log.write_text(self.failure.replace("__throw_length_error", "other"))
        with (
            patch.object(installer, "apple_link_repair") as fix,
            patch.object(installer, "build_renderer") as build,
        ):
            installer.resume_renderer(["bash"], {}, self.root)
            fix.assert_not_called()
            build.assert_called_once_with(["bash"], {}, log)

    @unittest.skipUnless(sys.platform.startswith("linux"), "ELF link-order fixture")
    def test_real_link_order(self):
        # Use the native host compiler with two libraries exporting different
        # symbols. Only translate the Apple driver arguments and stub suffix.
        import subprocess

        run = subprocess.run
        log = self.root / "cycles-build.log"
        log.write_text(self.failure)
        diagnosis = installer.renderer_diagnosis(log)
        sym = installer.ABI_PROBES[diagnosis["symbols"][0]]
        sdk = self.root / "Mac OS.sdk"
        stub = sdk / "usr/lib/libc++.tbd"
        stub.parent.mkdir(parents=True)
        for path, name in [(self.sdk / "lib/libfixture.so", "other"), (stub, sym)]:
            run(
                ["c++", "-shared", "-fPIC", "-x", "c++", "-", "-o", str(path)],
                input=f'extern "C" void test() asm("{name}"); void test(){{}}',
                text=True,
                check=True,
            )

        def driver(args, **kwargs):
            self.assertEqual(args[0], "/usr/bin/xcrun")
            opts = [a for a in args if a.startswith("-L")]
            if len(opts) == 2:
                overlay = Path(opts[0][2:])
                (overlay / "libfixture.so").symlink_to(overlay / "libc++.tbd")
            return run(["c++", *opts, *args[args.index("-x") :], "-lfixture"], **kwargs)

        with (
            patch.object(installer, "sys", SimpleNamespace(platform="darwin")),
            patch.object(installer.platform, "machine", return_value="x86_64"),
            patch.object(installer.subprocess, "check_output", return_value=str(sdk)),
            patch.object(installer.subprocess, "run", side_effect=driver),
        ):
            self.assertEqual(
                installer.apple_link_repair(self.root, dict(os.environ), diagnosis),
                self.root / "cycles-build/apple-cxx",
            )

    def test_pending_candidate(self):
        key = installer.runtime_key()
        prefix = self.root / (key + "-pending") / "runtime"
        (prefix / "bin").mkdir(parents=True)
        (prefix / "bin/python").touch()
        name = "Cycles Standalone"
        checks = {n: dict(verified=n != name) for n in installer.ENGINES}
        installer.save_report(
            prefix / "verification.json",
            dict(architecture="x86_64", recipe=key, engines=checks),
        )
        with patch.object(installer, "ROOT", self.root):
            self.assertEqual(
                installer.resume_candidate(key, self.root / "current"), (prefix, {name})
            )

        # A selected repair may work on an unactivated candidate. Even if
        # only one engine was requested, never activate on a partial pass.
        args = SimpleNamespace(operation="repair", engine=name, repair=False)
        with (
            patch.dict(os.environ),
            patch.object(installer, "ROOT", self.root),
            patch.object(installer, "CURRENT", self.root / "current"),
            patch.object(
                installer, "sys", SimpleNamespace(platform="darwin", stderr=sys.stderr)
            ),
            patch.object(installer.platform, "machine", return_value="x86_64"),
            patch.object(installer, "configure"),
            patch.object(installer, "verify", return_value=checks) as verify,
            patch.object(installer, "shared_dependencies", return_value=[]),
            patch.object(
                installer, "standalone", side_effect=RuntimeError("compile failure")
            ) as build,
            patch.object(
                installer, "install", side_effect=AssertionError("unexpected reinstall")
            ),
        ):
            with self.assertRaisesRegex(SystemExit, "No new runtime"):
                installer.main(args)
            build.assert_called_once_with(prefix, reuse=False)
            self.assertEqual(verify.call_count, 2)
            self.assertFalse(installer.CURRENT.is_symlink())
            self.assertIn(
                "compile failure", (self.root / "last-attempt.json").read_text()
            )


if __name__ == "__main__":
    unittest.main()
