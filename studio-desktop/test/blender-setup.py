"""Installer safety and optional Blender 3.6 runtime acceptance."""

import hashlib
import json
import os
from pathlib import Path
import shutil
import sys
import subprocess
from tempfile import TemporaryDirectory
from threading import Event
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from zipfile import ZipFile

STUDIO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDIO))

from blender_bridge_detector import PACKAGE, Readiness
from blender_setup import BlenderSetup, dry_run
from blender_setup_files import (ADDON_ARCHIVE, ADDON_SHA256, MAC_BINARY, SetupError,
                                extract_addon, verify_sha256)
from chunk_queue import ChunkQueue
from worker_process import Cancelled


class SetupTest(unittest.TestCase):
    def setUp(self):
        sandbox = TemporaryDirectory(prefix="studio setup ")
        self.addCleanup(sandbox.cleanup)
        self.scratch = Path(sandbox.name).resolve()
        self.manager = BlenderSetup(self.scratch / "tools", system="darwin", architecture="x86_64")
        space = patch("blender_setup.shutil.disk_usage", return_value=SimpleNamespace(free=3 * 1024 ** 3))
        space.start()
        self.addCleanup(space.stop)

    def finished(self):
        self.manager.thread.join(timeout=5)
        info = self.manager.status()
        self.assertFalse(info["busy"])
        self.assertFalse(list(self.manager.root.glob(".blender-setup-*")))
        return info

    def test_checksum_authenticates_the_shipped_addon(self):
        archive = STUDIO / "dependencies" / ADDON_ARCHIVE
        verify_sha256(archive, ADDON_SHA256, Event())
        target = self.scratch / "addon"
        extract_addon(archive, target, Event())
        self.assertTrue((target / PACKAGE / "__init__.py").is_file())
        with self.assertRaisesRegex(SetupError, "checksum_mismatch"):
            verify_sha256(archive, "0" * 64, Event())
        cancel = Event()
        cancel.set()
        with self.assertRaises(Cancelled):
            verify_sha256(archive, ADDON_SHA256, cancel)
        unsafe = self.scratch / "unsafe.zip"
        with ZipFile(unsafe, "w") as output:
            output.writestr(f"{PACKAGE}/../escaped.py", "escape")
        with self.assertRaisesRegex(SetupError, "unsafe_addon_archive"):
            extract_addon(unsafe, target, Event())
        self.assertFalse((target / "escaped.py").exists())

    def test_setup_is_opt_in_and_standalone_persists_through_queue(self):
        with patch("blender_setup.download_release") as download, patch("blender_setup.detect") as detect:
            info = self.manager.start({"action": "status"})
            self.assertEqual((info["mode"], info["stage"]), ("automatic", "idle"))
            self.assertFalse(self.manager.root.exists())
            self.manager.start({"action": "standalone"})
            restored = BlenderSetup(self.manager.root, system="darwin", architecture="x86_64")
            worker = ChunkQueue(self.scratch / "queue", lambda *_: None, lambda _: None,
                                lambda: self.fail("Discovery ran in standalone mode"), blender_setup=restored)
            try:
                state = worker.settings()
                self.assertEqual(state["bridge"]["state"], "standalone")
                self.assertEqual(state["bridge"]["fallback"], "local-mac")
                self.assertFalse(state["blender"])
            finally:
                worker.shutdown()
            download.assert_not_called()
            detect.assert_not_called()

    def test_link_uses_explicit_paths_and_requires_dry_run(self):
        self.manager.start({"action": "standalone"})
        bundle = self.scratch / "Blender.app"
        binary, addon = bundle / "Contents/MacOS/Blender", self.scratch / "addons" / PACKAGE
        for p in (binary, addon / "__init__.py"):
            p.parent.mkdir(parents=True, exist_ok=True)
            p.touch(mode=0o700)
        found = Readiness("ready", binary, addon, (3, 6, 23), (3, 4, 4))
        payload = {"action": "detect", "bundle": str(bundle), "addon": str(addon)}
        with patch("blender_setup.detect", return_value=found) as detect, patch(
                "blender_setup.dry_run", side_effect=SetupError("bridge_check_failed")):
            self.manager.start(payload)
            self.assertEqual(self.finished()["error"], "bridge_check_failed")
            self.assertEqual(self.manager.selection(), {"mode": "standalone"})
            detect.assert_called_once_with(STUDIO, blender=str(binary), addon=str(addon))
        with patch("blender_setup.detect", return_value=found), patch("blender_setup.dry_run") as probe:
            self.manager.start(payload)
            state = self.finished()
            self.assertEqual((state["mode"], state["stage"]), ("linked", "ready"))
            self.assertNotIn(str(self.scratch), json.dumps(state))
            self.assertEqual(probe.call_args.args[:2], (binary, addon))
            self.assertEqual(self.manager.binary(lambda: None), str(binary))

    def test_guided_install_stages_atomic_relative_selection(self):
        def download(arch, file, cancel, progress):
            self.assertEqual(arch, "x86_64")
            file.write_bytes(b"fixture dmg")
            progress(100)

        def install_image(dmg, folder, cancel):
            binary = folder / MAC_BINARY
            binary.parent.mkdir(parents=True)
            binary.touch(mode=0o700)

        def inspect(_, blender, addon):
            return Readiness("ready", Path(blender), Path(addon), (3, 6, 23), (3, 4, 4))

        digest = hashlib.sha256(b"fixture dmg").hexdigest()
        with patch.dict("blender_setup.MAC_RELEASES", {"x86_64": ("x64", digest)}), patch(
                "blender_setup.download_release", side_effect=download), patch(
                "blender_setup.install_dmg", side_effect=install_image), patch(
                "blender_setup.detect", side_effect=inspect), patch(
                "blender_setup.dry_run") as probe, patch.object(self.manager, "update", wraps=self.manager.update) as update:
            self.manager.start({"action": "install"})
            state = self.finished()
        self.assertEqual(state["stage"], "ready")
        self.assertEqual([call.args[0] for call in update.call_args_list],
                         ["checking", "downloading", "downloading", "verifying_sha256", "installing_addon", "verifying_bridge", "ready"])
        probe.assert_called_once()
        selected = self.manager.selection()
        self.assertEqual(selected["mode"], "managed")
        self.assertRegex(selected["slot"], "^[0-9a-f]{32}$")
        self.assertNotIn(str(self.scratch), json.dumps(selected))
        binary, addon = self.manager.paths()
        self.assertTrue(binary.is_file() and (addon / "headless.py").is_file())

    def test_bad_download_and_cancellation_preserve_previous_selection(self):
        self.manager.start({"action": "standalone"})
        with patch("blender_setup.download_release", side_effect=lambda _, path, *unused: path.write_bytes(b"bad checksum")), patch(
                "blender_setup.install_dmg") as installer:
            self.manager.start({"action": "install"})
            self.assertEqual(self.finished()["error"], "checksum_mismatch")
            installer.assert_not_called()
        entered = Event()

        def slow_download(arch, path, cancel, progress):
            path.write_bytes(b"partial")
            entered.set()
            if cancel.wait(4):
                raise Cancelled()
            self.fail("Cancellation was not delivered")

        with patch("blender_setup.download_release", side_effect=slow_download):
            self.manager.start({"action": "install"})
            self.assertTrue(entered.wait(2))
            self.manager.start({"action": "cancel"})
            self.assertEqual(self.finished()["stage"], "cancelled")
        self.assertEqual(self.manager.selection(), {"mode": "standalone"})
        self.assertFalse((self.manager.root / "releases").exists())

    def test_dry_run_rejects_a_process_that_writes_no_valid_receipt(self):
        with patch("blender_setup.quiet_process", return_value=True):
            with self.assertRaisesRegex(SetupError, "bridge_check_failed"):
                dry_run("blender", self.scratch / PACKAGE, self.scratch / "probe", Event())

    @unittest.skipUnless(os.environ.get("LTK_BLENDER_SETUP_TEST_BINARY"), "optional real Blender 3.6 integration")
    def test_real_bundled_addon_runs_a_cpu_frame(self):
        binary = Path(os.environ["LTK_BLENDER_SETUP_TEST_BINARY"])
        cancel = Event()
        archive = STUDIO / "dependencies" / ADDON_ARCHIVE
        verify_sha256(archive, ADDON_SHA256, cancel)
        extract_addon(archive, self.scratch, cancel)
        root = self.scratch / "probe"
        dry_run(binary, self.scratch / PACKAGE, root, cancel)
        self.assertTrue((root / "output" / "frame-000001.png").is_file())
        self.assertTrue((root / "output" / "bridge_result.json").is_file())

    @unittest.skipUnless(sys.platform == "darwin" and os.environ.get("LTK_BLENDER_SETUP_LIVE_MAC"),
                         "optional Mac disk image installation")
    def test_real_mac_download_mount_and_registration(self):
        self.manager = BlenderSetup(self.scratch / "tools")
        self.manager.start({"action": "install"})
        self.manager.thread.join(timeout=720)
        state = self.manager.status()
        self.assertEqual((state["busy"], state["stage"]), (False, "ready"), state)
        binary, addon = self.manager.paths()
        self.assertTrue(binary.is_file() and (addon / "headless.py").is_file())
        result = subprocess.run([str(binary), "--background", "--factory-startup", "--disable-autoexec",
                                 "--addons", PACKAGE, "--python-exit-code", "1", "--python-expr",
                                 "import bpy; assert hasattr(bpy.context.scene, 'lightek')"],
                                env={"BLENDER_USER_SCRIPTS": str(addon.parent.parent),
                                     "BLENDER_USER_CONFIG": str(self.scratch / "blender-config")},
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=90)
        self.assertEqual(result.returncode, 0)
        self.assertFalse(list(self.manager.root.glob(".blender-setup-*")))

    def test_non_mac_retains_legacy_discovery(self):
        other = BlenderSetup(self.manager.root, system="win32", architecture="x86_64")
        self.assertFalse(other.status()["available"])
        self.assertEqual(other.binary(lambda: "legacy"), "legacy")
        with self.assertRaisesRegex(SetupError, "mac_only"):
            other.start({"action": "install"})


if __name__ == "__main__":
    unittest.main()
