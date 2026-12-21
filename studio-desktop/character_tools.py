"""Validate and run 3.4.23 authoring recipes in Studio's local Blender worker."""
import base64
import binascii
import json
import math
from pathlib import Path
import re
from tempfile import TemporaryDirectory
from threading import Lock

from blender_bridge_detector import runtime_environment
from blender_setup_files import SetupError, quiet_process

ROOT = Path(__file__).resolve().parent
WORKER = Lock()
OUTFITS = {"", "TOP", "JACKET", "PANTS", "DRESS", "RACERBACK", "HALTER", "RUCHED",
           "MERMAID", "BLAZER", "VEST", "SLIM_PANTS"}


def number(value, low, high):
    if type(value) not in (int, float) or not math.isfinite(value) or not low <= value <= high:
        raise ValueError("A character control is out of range.")
    return value


def plain(value, limit, *, empty=False):
    if not isinstance(value, str) or len(value) > limit or (not empty and not value.strip()) or any(ord(c) < 32 for c in value):
        raise ValueError("Invalid character or rig name.")
    return value.strip()


def choice(value, options):
    if not isinstance(value, str) or value not in options:
        raise ValueError("Choose a supported character tool option.")
    return value


def decode(value, limit):
    if not isinstance(value, str) or len(value) > ((limit + 2) // 3) * 4:
        raise ValueError("A character source file exceeds the size limit.")
    try:
        raw = base64.b64decode(value, validate=True)
    except (ValueError, binascii.Error):
        raise ValueError("Invalid character source file.") from None
    if not raw or len(raw) > limit:
        raise ValueError("Invalid character source file size.")
    return raw


def validate(data, root):
    recipe = {"name": plain(data["name"], 64), "rig": plain(data["rig"], 100, empty=True),
              "profile": choice(data["profile"], {"DEFINED", "SOFT", "ROUND"}),
              "existing": bool(data.get("source")), "mirrorSide": data.get("mirrorSide") is True,
              "body": {key: number(data["body"][key], -1, 1.5) for key in ("chest", "waist", "hips", "bust")}}
    if recipe["existing"]:
        raw = decode(data["source"], 30_000_000)
        if not raw.startswith((b"BLENDER", b"\x28\xb5\x2f\xfd", b"\x1f\x8b")):
            raise ValueError("Choose a local Blender character file.")
        (root / "source.blend").write_bytes(raw)
    outfit = data["outfit"]
    recipe["outfit"] = {"style": choice(outfit["style"], OUTFITS),
                        "fabric": choice(outfit["fabric"], {"COTTON", "DENIM", "SATIN", "LEATHER", "KNIT", "WOOL"})}
    for key, bounds in {"waist": (.72, 1.3), "hips": (.82, 1.45), "fit_offset": (-.35, .8),
                        "length": (.35, 1.7), "thickness": (.001, .07), "ruching": (0, 2),
                        "flare": (.87, 2.1), "scale": (.2, 3)}.items():
        recipe["outfit"][key] = number(outfit[key], *bounds)
    for key in ("color", "trim"):
        value = outfit[key]
        if not isinstance(value, str) or not re.fullmatch(r"#[0-9a-fA-F]{6}", value):
            raise ValueError("Choose a garment color.")
        channels = [int(value[i:i+2], 16) / 255 for i in (1, 3, 5)]
        recipe["outfit"][key] = [c / 12.92 if c <= .04045 else ((c + .055) / 1.055)**2.4 for c in channels]
    pbr = data["pbr"]
    recipe["pbr"] = {key: number(pbr[key], *limits) for key, limits in
                     {"roughness": (.02, 1), "metallic": (0, 1), "detail": (0, .3)}.items()}
    recipe["photos"] = {}
    for view, photo in data["photos"].items():
        choice(view, {"FRONT", "LEFT", "RIGHT", "BACK"})
        raw = decode(photo["image"], 6_000_000)
        if raw.startswith(b"\x89PNG\r\n\x1a\n"):
            ext = ".png"
        elif raw.startswith(b"\xff\xd8\xff"):
            ext = ".jpg"
        else:
            raise ValueError("Use PNG or JPEG photos.")
        filename = view.lower() + ext
        (root / filename).write_bytes(raw)
        recipe["photos"][view] = {
            "filename": filename, "offset_x": number(photo["offset_x"], -2, 2),
            "offset_y": number(photo["offset_y"], -2, 2), "zoom": number(photo["zoom"], .15, 6),
            "rotation": number(photo["rotation"], -180, 180), "mirror": photo.get("mirror") is True,
        }
    return recipe


def author(data, ready):
    if ready.state != "ready" or ready.addon_version[:2] != (3, 4) or ready.addon_version[2] < 23:
        raise ValueError("Link Blender 3.6 and Lightek Studio add-on 3.4.23 in Blender & Add-on Setup.")
    if not WORKER.acquire(blocking=False):
        raise ValueError("Wait for the active character bake to finish.")
    try:
        with TemporaryDirectory(prefix="lightek-character-") as directory:
            root = Path(directory)
            recipe = validate(data, root)
            (root / "recipe.json").write_text(json.dumps(recipe), encoding="utf-8")
            env = runtime_environment()
            env.update(HOME=directory, USERPROFILE=directory, XDG_CONFIG_HOME=directory,
                       BLENDER_USER_CONFIG=directory, OMP_NUM_THREADS="2", OPENBLAS_NUM_THREADS="2")
            args = [str(ready.binary), "-b", "--factory-startup", "--disable-autoexec", "--threads", "2"]
            args += [str(root / "source.blend")] if recipe["existing"] else []
            args += ["--python-exit-code", "1", "--python", str(ROOT / "character_worker.py"), "--", str(ready.addon)]
            try:
                ok = quiet_process(args, root, None, 180, env)
            except SetupError:
                raise ValueError("The character bake timed out. Try smaller photos.") from None
            if not ok:
                failed = root / "error.txt"
                raise ValueError(failed.read_text()[:160] if failed.is_file() else
                                 "Blender could not build this character. Check the rig and photos.")
            result = {}
            outputs = [("glb", "character.glb", 12_000_000), ("blend", "character.blend", 36_000_000)]
            if recipe["photos"]:
                outputs.append(("maps", "face-pbr.zip", 5_000_000))
            for key, filename, limit in outputs:
                path = root / filename
                if not path.is_file() or not 0 < path.stat().st_size <= limit:
                    raise ValueError("The character exceeds this build’s asset limits.")
                result[key] = base64.b64encode(path.read_bytes()).decode("ascii")
            return result
    finally:
        WORKER.release()
