#!/usr/bin/env python3
"""Verify and stage the repository-bundled or explicitly overridden opening master."""
import argparse, hashlib, json, shutil, sys
from pathlib import Path

def manifest_path(path):
    path = Path(path)
    bundled = path / "lightek-opening-manifest.json"
    return bundled if bundled.is_file() else path / "manifest.json"

def verify(path):
    path=Path(path)
    m=json.loads(manifest_path(path).read_text())
    expected={"Lightek-Opening-Master.mp4","lightek-approved-opening.ltkstudio"}
    if m.get("version")!=1 or m.get("runtimeSeconds")!=8 or set(m.get("sha256",{}))!=expected:
        raise ValueError("Invalid Opening Master manifest")
    for filename in expected:
        f=path/filename
        if not f.is_file() or f.stat().st_size>30_000_000 or hashlib.sha256(f.read_bytes()).hexdigest()!=m["sha256"][filename]:
            raise ValueError(f"Missing or changed Opening Master asset: {filename}")
    project=json.loads((path/"lightek-approved-opening.ltkstudio").read_text())
    if (project.get("format")!="lightek.studio" or project.get("duration")!=8 or
        project.get("sequenceRole",{}).get("role")!="opening" or
        project.get("motionGraphics",{}).get("cards",[{}])[0].get("kind")!="guardian"):
        raise ValueError("Opening master must contain the editable eight-second guardian ident")
    return True

def stage(path, resources):
    path, resources = Path(path), Path(resources)
    verify(path)
    assets = resources / "web/assets/production"
    assets.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(path / "Lightek-Opening-Master.mp4", resources / "Lightek-Opening-Master.mp4")
    shutil.copyfile(path / "lightek-approved-opening.ltkstudio", assets / "lightek-approved-opening.ltkstudio")
    shutil.copyfile(manifest_path(path), assets / "lightek-opening-manifest.json")
    # Host asset staging also copies the bundled MP4 into web/. The startup
    # player reads the root resource, so avoid a redundant copy in the app.
    (assets / "Lightek-Opening-Master.mp4").unlink(missing_ok=True)
    return True

if __name__=="__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path", type=Path, nargs="?", default=Path(__file__).resolve().parents[1]/"web/assets/production")
    parser.add_argument("--stage", type=Path, metavar="APP_RESOURCES")
    args = parser.parse_args()
    try:
        if args.stage is not None:
            stage(args.path, args.stage)
        else:
            verify(args.path)
        print("Verified Lightek Opening Master.")
    except (OSError,ValueError,IndexError,KeyError,TypeError) as exc:
        print(f"Opening Master: {exc}",file=sys.stderr);sys.exit(1)
