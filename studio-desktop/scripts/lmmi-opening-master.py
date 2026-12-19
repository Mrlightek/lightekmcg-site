#!/usr/bin/env python3
"""Verify the private opening master before a local Studio build stages it."""
import hashlib, json, sys
from pathlib import Path

def verify(path):
    path=Path(path)
    m=json.loads((path/"manifest.json").read_text())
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

if __name__=="__main__":
    try:
        verify(sys.argv[1])
        print("Verified private Opening Master.")
    except (OSError,ValueError,IndexError,KeyError,TypeError) as exc:
        print(f"Opening Master: {exc}",file=sys.stderr);sys.exit(1)
