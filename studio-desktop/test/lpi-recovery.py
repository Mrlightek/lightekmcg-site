"""Exercise LPI resume using a real render's retained centre EXR and pose cache."""

import sys, json, shutil, tempfile
from pathlib import Path
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from film.portrait_finish import restore_frames

root = Path(sys.argv[1]).resolve()
with tempfile.TemporaryDirectory() as tmp:
    source = Path(tmp) / "failed"
    out = Path(tmp) / "resume"
    source.mkdir()
    out.mkdir()
    raw = (root / "cycles-scene.json").read_text()
    (source / "cycles-scene.json").write_text(raw.replace(str(root) + "/", str(source) + "/"))
    payload = json.loads(raw.replace(str(root) + "/", str(out) + "/"))
    payload.pop("restored", None)
    mid = payload["frames"] // 2
    shutil.copyfile(root / "master.exr", source / ("linear-%04d.exr" % mid))
    (source / "linear-0000.exr").write_bytes(b"corrupt")
    for p in [*root.glob("rig-*"), *(Path(x) for x in payload["assets"].values())]:
        for dest in (source, out):
            shutil.copyfile(root / p.name, dest / p.name)
    shutil.copyfile(root / "cycles-poses.npz", source / "cycles-poses.npz")
    with np.load(source / "cycles-poses.npz", allow_pickle=False) as poses:
        assert restore_frames(source, out, payload, poses) == [mid]
        try:
            restore_frames(source, out, dict(payload, width=500), poses)
        except ValueError:
            pass
        else:
            raise AssertionError("Changed scene accepted")
    print("PASS only intact EXR recovered, altered resolution refused")
