"""Discover Blender and inspect the Studio add-on without importing it."""

import ast
from functools import lru_cache
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from typing import NamedTuple

STUDIO_ROOT = Path(__file__).resolve().parent
PACKAGE = "lightek_blender_tools"
BLENDER_VERSION = re.compile(r"^Blender (\d+)\.(\d+)\.(\d+)(?:\s|$)", re.MULTILINE)
BINARY_NAMES = ("blender", "blender.exe")


class Readiness(NamedTuple):
    state: str
    binary: object = None
    addon: object = None
    blender_version: tuple = ()
    addon_version: tuple = ()

    def public(self, platform=sys.platform):
        return {"state": self.state, "fallback": local_worker(platform),
                "blender_version": list(self.blender_version), "addon_version": list(self.addon_version)}


def local_worker(platform):
    return "local-mac" if platform == "darwin" else "local-win" if platform == "win32" else "local-linux"


def configured(value, base):
    raw = Path(value).expanduser()
    return (raw if raw.is_absolute() else base / raw).resolve()


def install_roots(binary, version, platform, env):
    family = f"{version[0]}.{version[1]}"
    home = Path.home()
    if platform == "darwin":
        profile = home / "Library/Application Support/Blender"
    elif platform == "win32":
        profile = Path(env.get("APPDATA") or home / "AppData/Roaming") / "Blender Foundation/Blender"
    else:
        profile = Path(env.get("XDG_CONFIG_HOME") or home / ".config") / "blender"
    scripts = env.get("BLENDER_USER_SCRIPTS")
    return [binary.parent / family / "scripts", profile / family / "scripts",
            *([configured(scripts, binary.parent)] if scripts else [])]


def candidate_binaries(value, base, env, platform):
    if value:
        paths = [configured(value, base)]
    else:
        found = shutil.which("blender", path=env.get("PATH", os.defpath))
        paths = ([Path(found)] if found else []) + [STUDIO_ROOT / "bin" / ("blender.exe" if platform == "win32" else "blender")]
        if platform == "darwin":
            for folder in (Path("/Applications"), Path.home() / "Applications"):
                bundles = [folder / "Blender.app", *sorted(folder.glob("Blender*.app"))]
                paths.extend(bundle / "Contents/MacOS/Blender" for bundle in bundles)
        elif platform == "win32":
            for option in ("ProgramFiles", "ProgramW6432"):
                if env.get(option):
                    folder = Path(env[option]) / "Blender Foundation"
                    paths.extend(directory / "blender.exe" for directory in sorted(folder.glob("Blender *")))
    return list(dict.fromkeys(target.resolve() for target in paths if target.name.lower() in BINARY_NAMES
                              and target.is_file() and os.access(target, os.X_OK)))


def runtime_environment(source=None):
    source = os.environ if source is None else source
    # Keep only platform process necessities. In particular, credentials and
    # Blender/Python extension configuration never enter the worker environment.
    names = ("PATH", "SYSTEMROOT", "WINDIR", "TEMP", "TMP", "TMPDIR", "LANG", "LC_ALL")
    return {name: value for name, value in source.items() if name.upper() in names}


@lru_cache(maxsize=32)
def probe_version(binary, modified, size):
    try:
        result = subprocess.run([str(binary), "--version"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                timeout=8, text=True, errors="replace", env=runtime_environment())
        match = BLENDER_VERSION.search(result.stdout[:4096]) if result.returncode == 0 else None
        return tuple(map(int, match.groups())) if match else ()
    except (OSError, subprocess.TimeoutExpired):
        return ()


def supports_version(binary, minimum):
    return binary >= max((3, 6, 0), minimum) and (binary[:2] == (3, 6) or binary[:2] == minimum[:2])


def addon_metadata(addon):
    path = addon / "__init__.py"
    try:
        with path.open("rb") as source:
            raw = source.read(512 * 1024 + 1)
        if len(raw) > 512 * 1024:
            return None
        for node in ast.parse(raw).body:
            if isinstance(node, ast.Assign) and any(isinstance(key, ast.Name) and key.id == "bl_info" for key in node.targets):
                info = ast.literal_eval(node.value)
                if type(info) is dict and info.get("name") == "Lightek Studio":
                    minimum, version = info.get("blender"), info.get("version")
                    if all(type(item) is tuple and len(item) == 3 and all(type(n) is int and 0 <= n <= 999 for n in item)
                           for item in (minimum, version)):
                        return minimum, version
    except (OSError, SyntaxError, ValueError, TypeError, RecursionError):
        return None
    return None


def detect(base, blender=None, addon=None, *, env=None, platform=sys.platform, probe=probe_version):
    env = os.environ if env is None else env
    explicit = blender or env.get("LIGHTEK_BLENDER")
    binaries = candidate_binaries(explicit, base, env, platform)
    if not binaries:
        return Readiness("blender_missing")
    unavailable = []
    for binary in binaries:
        info = binary.stat()
        version = probe(binary, info.st_mtime_ns, info.st_size)
        if not version or version < (3, 6, 0):
            unavailable.append(Readiness("incompatible_version", binary, blender_version=version))
            continue
        outcome = detect_addon(base, binary, version, addon or env.get("LIGHTEK_BLENDER_ADDON"), platform, env)
        if outcome.state == "ready":
            return outcome
        unavailable.append(outcome)
    return next((item for item in unavailable if item.state == "addon_missing"), unavailable[0])


def detect_addon(base, binary, version, explicit_addon, platform, env):
    if explicit_addon:
        target = configured(explicit_addon, base)
        candidates = [target if target.name == PACKAGE else target / PACKAGE]
    else:
        scripts = install_roots(binary, version, platform, env)
        candidates = [STUDIO_ROOT / "addons" / PACKAGE] + [root / "addons" / PACKAGE for root in scripts]
    found = False
    for target in candidates:
        if not (target / "__init__.py").is_file():
            continue
        found = True
        metadata = addon_metadata(target)
        if metadata:
            minimum, addon_version = metadata
            if supports_version(version, minimum) and (3, 4, 4) <= addon_version < (4, 0, 0):
                return Readiness("ready", binary, target.resolve(), version, addon_version)
    return Readiness("incompatible_version" if found else "addon_missing", binary, blender_version=version)
