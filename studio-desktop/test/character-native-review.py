"""Real local Look & Cast film job acceptance; no synthetic render receipts.

Pass a saved editable volume from character-wish-volume.py. The source can
be the repository's public fixture, or a private local project (never upload).
"""
import argparse
import base64
import hashlib
import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import film_jobs
import lom
from film.verify_runtime import verify


def run(source, output, renderer):
    output.mkdir(parents=True, exist_ok=True)
    # Exercise the exact worker interpreter, using the actual PNG write/read
    # probe already used by Nevaeh's managed runtime repair.
    checks = verify(film_jobs.command()[0], ("OpenImageIO",))
    (output / "image-io-verification.json").write_text(json.dumps(checks, indent=2))
    if not checks["OpenImageIO"]["verified"]:
        raise RuntimeError("OpenImageIO failed in the selected native worker runtime")
    doc = json.loads(source.read_text())
    import tempfile
    e = lom.Engine(Path(tempfile.mkdtemp(prefix="review-", dir=output)) / "review.db")
    record = e.action(dict(action="import", document=doc))["project"]
    bound = e.action(dict(action="filmBindStage", project=record["id"],
                          revision=record["revision"], shot=doc["shots"][0]["id"],
                          profile="character-review", renderer=renderer))
    assert bound["document"]["stage3d"] == doc["stage3d"]
    p = bound["project"]
    assert e.action(dict(action="open", project=p["id"]))["document"] == bound["document"]
    job = e.action(dict(action="filmStart", project=p["id"], revision=p["revision"],
                       mode="still", quality="review"))
    try:
        while job["status"] == "rendering":
            time.sleep(2)
            job = e.action(dict(action="filmJob", job=job["job"]))
        assert job["status"] == "completed", job
        assert job["project"] == p["id"] and job["commit"] == p["head"]
        receipt = job["receipt"]
        assert receipt["stageBinding"] is True and receipt["skinnedCharacters"] > 0
        assert receipt["renderer"].startswith("Mitsuba" if renderer == "mitsuba" else "Cycles")
        assert receipt["frames"] == 1 and receipt["samples"] > 0
        for filename in ("preview.png", "master.exr", "materials.mtlx", "timeline.otio"):
            artifact = e.action(dict(action="filmArtifact", job=job["job"], file=filename))
            data = base64.b64decode(artifact["data"], validate=True)
            assert data, filename
            (output / filename).write_bytes(data)
        # Decode the actual returned image and EXR in the worker's native
        # runtime. Never equate a job status with visual acceptance.
        import subprocess
        code = """import OpenImageIO as oiio, OpenEXR, numpy as np, sys
from pathlib import Path
p=Path(sys.argv[1]); img=oiio.ImageBuf(str(p/'preview.png'))
px=img.get_pixels(oiio.UINT8); assert px.shape[:2]==(int(sys.argv[3]),int(sys.argv[2]))
assert px.astype('float32').std(axis=(0,1)).max()>5, 'Blank/constant PNG'
with OpenEXR.File(str(p/'master.exr')) as f:
    c=f.channels()
    assert c and all(np.isfinite(x.pixels).all() for x in c.values())
"""
        subprocess.run([film_jobs.command()[0], "-c", code, str(output),
                        str(receipt["width"]), str(receipt["height"])], check=True)
        job["previewSHA256"] = hashlib.sha256((output / "preview.png").read_bytes()).hexdigest()
        job["artisticReview"] = "pending"
        print("PASS actual native skinned character still, OpenImageIO PNG, EXR, MaterialX and OTIO", flush=True)
    finally:
        (output / "native-review-receipt.json").write_text(json.dumps(job, indent=2))
        log = film_jobs.base(e) / job["job"] / "worker.log"
        if log.is_file():
            (output / "worker.log").write_bytes(log.read_bytes())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--renderer", choices=("mitsuba", "cycles"), default="mitsuba")
    args = parser.parse_args()
    run(args.source, args.output, args.renderer)
