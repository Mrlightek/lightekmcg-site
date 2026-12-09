"""User-controlled Blender setup for the standalone Mac app."""

import json
import os
from pathlib import Path
import platform
import re
import shutil
import sys
from tempfile import TemporaryDirectory
from threading import Event, RLock, Thread
from uuid import uuid4
from zipfile import BadZipFile

from blender_bridge import RESULT, RESULT_NAME, read_contract, verify_outputs
from blender_bridge_detector import PACKAGE, Readiness, detect, runtime_environment
from blender_setup_files import (ADDON_ARCHIVE, ADDON_SHA256, MAC_BINARY, MAC_RELEASES, RELEASE,
                                SetupError, check_cancel, download_release, extract_addon, install_dmg,
                                quiet_process, verify_sha256)
from cad_worker import atomic_json
from worker_process import Cancelled

ROOT = Path(__file__).resolve().parent


def dry_run(binary, addon, root, cancel):
    job = {"schema_version": "1.0", "job_id": "setup-probe", "action": "render_chunk",
           "scene_path": "probe.blend", "character_bible_ref": "studio/probe", "camera_preset": "scene",
           "preset_mode": "draft", "frame_range": {"start": 1, "end": 2}, "output_dir": "output",
           "continuity_state": {"state_id": "setup-probe", "version": 1, "scene_id": "setup-probe",
                                "seed": 0, "coordinate_system": "right-handed-z-up-mm", "axis_side": 1,
                                "anchors": [{"id": "Camera", "position_mm": [0, 0, 0]}],
                                "active_camera_id": "Camera"}}
    root.mkdir(mode=0o700)
    atomic_json(root / "job.json", job)
    env = runtime_environment()
    env.update(HOME=str(root), USERPROFILE=str(root), XDG_CONFIG_HOME=str(root / "config"),
               BLENDER_USER_CONFIG=str(root / "blender-config"))
    args = [str(binary), "--background", "--factory-startup", "--disable-autoexec", "--threads", "2",
            "--python-exit-code", "1", "--python", str(ROOT / "blender_setup_probe.py"), "--", str(root), str(addon)]
    if not quiet_process(args, root, cancel, 90, env):
        raise SetupError("bridge_check_failed")
    try:
        receipt = read_contract(root / "output" / RESULT_NAME, RESULT)
        verify_outputs(root / "output", job, receipt)
    except (ValueError, OSError, KeyError, TypeError):
        raise SetupError("bridge_check_failed") from None


class BlenderSetup:
    def __init__(self, root, *, system=sys.platform, architecture=None):
        self.root = Path(root).expanduser().resolve()
        self.system = system
        self.architecture = architecture or platform.machine()
        self.lock = RLock()
        self.thread = None
        self.cancel = Event()
        self.state = "idle"
        self.error = None
        self.percent = None

    def selection(self):
        if self.system != "darwin":
            return {}
        try:
            value = json.loads((self.root / "selection.json").read_bytes())
            return value if isinstance(value, dict) else {}
        except (OSError, ValueError):
            return {}

    def paths(self):
        selected = self.selection()
        if selected.get("mode") == "managed":
            slot = selected.get("slot")
            if isinstance(slot, str) and re.fullmatch(r"[0-9a-f]{32}", slot):
                base = self.root / "releases" / slot
                return base / MAC_BINARY, base / "scripts" / "addons" / PACKAGE
        if selected.get("mode") == "linked":
            binary, addon = selected.get("binary"), selected.get("addon")
            if all(isinstance(path, str) and Path(path).is_absolute() for path in (binary, addon)):
                return Path(binary), Path(addon)
        return None, None

    def binary(self, fallback):
        selected = self.selection().get("mode")
        if selected == "standalone":
            return None
        if selected in ("linked", "managed"):
            path, _ = self.paths()
            return str(path) if path and path.is_file() and os.access(path, os.X_OK) else None
        return fallback()

    def managed_addon(self):
        if self.selection().get("mode") == "managed":
            _, addon = self.paths()
            return addon
        return None

    def bridge_status(self, fallback):
        mode = self.selection().get("mode")
        if mode == "standalone":
            return {**Readiness("blender_missing").public(platform=self.system), "state": "standalone"}
        if mode in ("linked", "managed"):
            binary, addon = self.paths()
            if not binary or not binary.is_file():
                return Readiness("blender_missing").public(platform=self.system)
            if not addon or not (addon / "__init__.py").is_file():
                return Readiness("addon_missing").public(platform=self.system)
            return detect(ROOT, str(binary), str(addon)).public(platform=self.system)
        return fallback()

    def status(self):
        with self.lock:
            selected = self.selection()
            return {"available": self.system == "darwin", "installable": self.system == "darwin" and
                    self.architecture in MAC_RELEASES, "release": RELEASE,
                    "mode": selected.get("mode", "automatic"), "stage": self.state,
                    "busy": bool(self.thread and self.thread.is_alive()), "error": self.error,
                    "percent": self.percent, "blender": self.binary(lambda: None) is not None,
                    "blenderVersion": selected.get("blender_version"), "addonVersion": selected.get("addon_version")}

    def update(self, state, *, error=None, percent=None):
        with self.lock:
            self.state, self.error, self.percent = state, error, percent

    def persist(self, value):
        self.root.mkdir(mode=0o700, parents=True, exist_ok=True)
        atomic_json(self.root / "selection.json", value)

    def start(self, request):
        if self.system != "darwin":
            raise SetupError("mac_only")
        if not isinstance(request, dict):
            raise SetupError("invalid_request")
        action = request.get("action")
        fields = {"status": set(), "standalone": set(), "cancel": set(), "install": set(),
                  "detect": {"bundle", "addon"}}
        if not isinstance(action, str) or action not in fields or request.keys() - {"action"} - fields[action]:
            raise SetupError("invalid_request")
        if any(not isinstance(value, str) or len(value) > 4096 or any(ord(ch) < 32 for ch in value)
               for key, value in request.items() if key != "action"):
            raise SetupError("invalid_request")
        with self.lock:
            if action == "status":
                return self.status()
            if action == "cancel":
                if self.thread and self.thread.is_alive():
                    self.cancel.set()
                return self.status()
            if self.thread and self.thread.is_alive():
                raise SetupError("setup_busy")
            if action == "standalone":
                self.persist({"mode": "standalone"})
                self.update("standalone")
            else:
                if action == "install" and self.architecture not in MAC_RELEASES:
                    raise SetupError("architecture_unavailable")
                self.cancel = Event()
                self.update("checking")
                self.thread = Thread(target=self.run, args=(request,), name="studio-blender-setup")
                self.thread.start()
            return self.status()

    def shutdown(self):
        self.cancel.set()
        if self.thread:
            self.thread.join(timeout=4)

    def check(self, folder, binary=None, addon=None):
        check_cancel(self.cancel)
        found = detect(ROOT, blender=binary, addon=addon)
        if found.state != "ready":
            raise SetupError(found.state)
        self.update("verifying_bridge")
        dry_run(found.binary, found.addon, folder, self.cancel)
        check_cancel(self.cancel)
        return found

    def run(self, request):
        try:
            self.root.mkdir(mode=0o700, parents=True, exist_ok=True)
            with TemporaryDirectory(prefix=".blender-setup-", dir=self.root) as path:
                work = Path(path)
                if request["action"] == "install":
                    self.install(work)
                else:
                    self.link(work, request)
            self.update("ready")
        except Cancelled:
            self.update("cancelled")
        except SetupError as exc:
            self.update("failed", error=str(exc))
        except (ValueError, OSError, BadZipFile, RuntimeError):
            self.update("failed", error={"downloading": "download_failed",
                                        "verifying_sha256": "checksum_unavailable",
                                        "installing_addon": "install_failed",
                                        "verifying_bridge": "bridge_check_failed"}.get(self.state, "setup_failed"))

    def link(self, work, request):
        binary = None
        if request.get("bundle"):
            bundle = Path(request["bundle"])
            if not bundle.is_absolute() or bundle.suffix.lower() != ".app":
                raise SetupError("invalid_bundle")
            binary = str(bundle / "Contents/MacOS/Blender")
        addon = request.get("addon") or None
        if addon and not Path(addon).is_absolute():
            raise SetupError("invalid_bundle")
        found = self.check(work / "probe", binary, addon)
        with self.lock:
            check_cancel(self.cancel)
            self.persist({"mode": "linked", "binary": str(found.binary), "addon": str(found.addon),
                          "blender_version": list(found.blender_version), "addon_version": list(found.addon_version)})

    def install(self, work):
        archive = ROOT / "dependencies" / ADDON_ARCHIVE
        launcher = ROOT / "dependencies" / "headless.py"
        if not launcher.is_file():
            launcher = ROOT.parent / "blender/lightek_workspace_addon/headless.py"
        if not archive.is_file() or not launcher.is_file():
            raise SetupError("addon_archive_missing")
        if shutil.disk_usage(work).free < 2 * 1024 ** 3:
            raise SetupError("disk_space")
        dmg = work / "blender.dmg"
        self.update("downloading")
        download_release(self.architecture, dmg, self.cancel, lambda value: self.update("downloading", percent=value))
        self.update("verifying_sha256")
        verify_sha256(dmg, MAC_RELEASES[self.architecture][1], self.cancel)
        verify_sha256(archive, ADDON_SHA256, self.cancel)
        stage = work / "release"
        stage.mkdir()
        self.update("installing_addon")
        install_dmg(dmg, stage, self.cancel)
        addon = stage / "scripts" / "addons" / PACKAGE
        extract_addon(archive, addon.parent, self.cancel)
        shutil.copyfile(launcher, addon / "headless.py")
        found = self.check(work / "probe", str(stage / MAC_BINARY), str(addon))
        slot = uuid4().hex
        directory = self.root / "releases" / slot
        with self.lock:
            check_cancel(self.cancel)
            directory.parent.mkdir(mode=0o700, exist_ok=True)
            stage.rename(directory)
            try:
                self.persist({"mode": "managed", "slot": slot, "blender_version": list(found.blender_version),
                              "addon_version": list(found.addon_version)})
            except OSError:
                shutil.rmtree(directory)
                raise
