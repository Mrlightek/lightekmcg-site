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
