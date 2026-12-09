"""Verified acquisition and staging for the Mac Blender installer."""

import hashlib
import hmac
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import subprocess
import time
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, ProxyHandler, build_opener
from zipfile import ZipFile

from blender_bridge_detector import PACKAGE, runtime_environment
from worker_process import Cancelled, stop_process

RELEASE = "3.6.23"
DOWNLOAD_ROOT = f"https://download.blender.org/release/Blender3.6/blender-{RELEASE}-macos-"
# https://download.blender.org/release/Blender3.6/blender-3.6.23.sha256
MAC_RELEASES = {
    "x86_64": ("x64", "910bd19e4d0f87be301df380a4fb03a08b9dcdb2b164dd0cabfb889a8dac03c2"),
    "arm64": ("arm64", "ecbeaef4abbeb045de8465e78b3f97aec9b67faf2fc71b20e5eca37bf1caf874"),
}
ADDON_ARCHIVE = "Lightek-Studio-Blender-3.6-v3.4.4.zip"
ADDON_SHA256 = "c554e2805b819c7ecc59a01699a2301b364c412176ce871b60ded126d987411b"
MAC_BINARY = Path("Blender.app/Contents/MacOS/Blender")


class SetupError(ValueError):
    """A fixed, UI-safe diagnostic code."""


def check_cancel(cancel):
    if cancel.is_set():
        raise Cancelled()


def verify_sha256(path, expected, cancel):
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            check_cancel(cancel)
            digest.update(block)
    if not hmac.compare_digest(digest.hexdigest(), expected):
        raise SetupError("checksum_mismatch")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, url):
        raise HTTPError(request.full_url, code, "Unexpected redirect", headers, None)


def download_release(architecture, target, cancel, progress):
    suffix, _ = MAC_RELEASES[architecture]
    opener = build_opener(ProxyHandler({}), NoRedirect())
    check_cancel(cancel)
    with opener.open(f"{DOWNLOAD_ROOT}{suffix}.dmg", timeout=12) as source, target.open("xb") as output:
        limit = 450 * 1024 * 1024
        size = int(source.headers.get("Content-Length") or 0)
        if not 0 <= size <= limit:
            raise SetupError("download_failed")
        written = 0
        deadline = time.monotonic() + 900
        while True:
            check_cancel(cancel)
            if time.monotonic() >= deadline:
                raise SetupError("download_failed")
            block = source.read(256 * 1024)
            if not block:
                break
            written += len(block)
            if written > limit:
                raise SetupError("download_failed")
            output.write(block)
            if size:
                progress(min(99, written * 100 // size))
        if size and written != size:
            raise SetupError("download_failed")


def quiet_process(args, directory, cancel, timeout, env=None):
    if cancel is not None:
        check_cancel(cancel)
    with subprocess.Popen(args, cwd=directory, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                          env=env or runtime_environment(), start_new_session=os.name == "posix") as process:
        deadline = time.monotonic() + timeout
        try:
            while process.poll() is None:
                if cancel is not None:
                    check_cancel(cancel)
                if time.monotonic() >= deadline:
                    raise SetupError("process_timeout")
                time.sleep(.1)
            return process.returncode == 0
        finally:
            if process.poll() is None:
                stop_process(process)
                process.wait()


def install_dmg(dmg, destination, cancel):
    mount = dmg.parent / "volume"
    mount.mkdir()
    check_cancel(cancel)
    try:
        # Finish attaching before honoring cancellation so the finally block can detach reliably.
        mounted = quiet_process(["/usr/bin/hdiutil", "attach", "-readonly", "-nobrowse",
                                 "-mountpoint", str(mount), str(dmg)], dmg.parent, None, 120)
        if not mounted or not (mount / MAC_BINARY).is_file():
            raise SetupError("runtime_install_failed")
        if not quiet_process(["/usr/bin/ditto", str(mount / "Blender.app"), str(destination / "Blender.app")],
                             dmg.parent, cancel, 240):
            raise SetupError("runtime_install_failed")
    finally:
        if mount.is_mount():
            if not quiet_process(["/usr/bin/hdiutil", "detach", str(mount)], dmg.parent, None, 30):
                if not quiet_process(["/usr/bin/hdiutil", "detach", "-force", str(mount)], dmg.parent, None, 30):
                    raise SetupError("image_detach_failed")


def extract_addon(archive, folder, cancel):
    """Extract a verified ZIP without links, traversal, or resource forks."""
    seen = set()
    with ZipFile(archive) as source:
        if len(source.infolist()) > 2048 or sum(item.file_size for item in source.infolist()) > 32 * 1024 * 1024:
            raise SetupError("unsafe_addon_archive")
        for entry in source.infolist():
            check_cancel(cancel)
            name = entry.filename.rstrip("/")
            parts = name.split("/")
            key = name.casefold()
            if (not re.fullmatch(r"[A-Za-z0-9_./ -]+", name) or parts[0] != PACKAGE
                    or any(part in ("", ".", "..") or part != part.strip() for part in parts)
                    or key in seen or stat.S_IFMT(entry.external_attr >> 16) not in (0, stat.S_IFREG, stat.S_IFDIR)):
                raise SetupError("unsafe_addon_archive")
            seen.add(key)
            path = folder.joinpath(*PurePosixPath(name).parts)
            if entry.is_dir():
                path.mkdir(parents=True, exist_ok=True)
            else:
                path.parent.mkdir(parents=True, exist_ok=True)
                with source.open(entry) as original, path.open("xb") as target:
                    shutil.copyfileobj(original, target)
