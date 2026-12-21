#!/usr/bin/env python3
"""Verify the normal repository build contains the exact approved opening."""
import importlib.util
import shutil
import tempfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("opening", root / "scripts/lmmi-opening-master.py")
opening = importlib.util.module_from_spec(spec)
spec.loader.exec_module(opening)
source = root / "web/assets/production"
assert opening.verify(source)
with tempfile.TemporaryDirectory() as temp:
    temp = Path(temp)
    resources = temp / "Resources"
    assets = resources / "web/assets/production"
    assets.mkdir(parents=True)
    shutil.copyfile(source / "Lightek-Opening-Master.mp4", assets / "Lightek-Opening-Master.mp4")
    opening.stage(source, resources)
    assert (resources / "Lightek-Opening-Master.mp4").read_bytes() == (source / "Lightek-Opening-Master.mp4").read_bytes()
    assert (assets / "lightek-approved-opening.ltkstudio").read_bytes() == (source / "lightek-approved-opening.ltkstudio").read_bytes()
    assert not (assets / "Lightek-Opening-Master.mp4").exists()
    legacy = temp / "Legacy"
    legacy.mkdir()
    for filename in ("Lightek-Opening-Master.mp4", "lightek-approved-opening.ltkstudio"):
        shutil.copyfile(source / filename, legacy / filename)
    shutil.copyfile(source / "lightek-opening-manifest.json", legacy / "manifest.json")
    assert opening.verify(legacy)
    (legacy / "Lightek-Opening-Master.mp4").write_bytes(b"changed")
    try:
        opening.verify(legacy)
    except ValueError:
        pass
    else:
        raise AssertionError("Tampered master was accepted")
print("Repository master, clean bundle assembly, legacy override, and integrity rejection passed.")
