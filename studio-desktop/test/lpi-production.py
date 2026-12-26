"""Run through real Kaiso, the managed film worker and LOM publication."""

import json
from pathlib import Path
import subprocess
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import film_jobs
import lom


def exercise(root,renderer="cycles"):
    root.mkdir(exist_ok=True)
    engine = lom.Engine(root / "test.db")
    doc = json.loads(
        (Path(__file__).resolve().parents[1] / "examples/Granny-Veranda.ltkstudio").read_text()
    )
    doc["portraitBrief"]["renderer"]=renderer
    from film.portrait_landmarks import measure

    character = Path(__file__).resolve().parents[1] / "examples/Granny-Artistry.ltkcharacter"
    doc["artistrySource"] = character.read_bytes().decode()
    doc["portraitBrief"]["artistry"] = measure(character)
    p = engine.action(dict(action="import", document=doc))["project"]

    def invoke(program):
        return engine.action(
            dict(action="intelligenceRun", project=p["id"], revision=p["revision"], program=program)
        )["result"]

    handoff = invoke("Nevaeh.lbi.buildContextPack()")
    import jsonschema, lom_lbi

    jsonschema.validate(handoff["pack"], {"$defs": lom_lbi.DEFS, "$ref": "#/$defs/handoff_LMMI"})
    job = invoke("Nevaeh.lpi.portrait()")
    folder = film_jobs.folder_for(engine, job)
    print(folder, flush=True)
    while job["job"] in film_jobs.RUNNING:
        time.sleep(1)
    result = invoke('Nevaeh.filmResult(job: "' + job["job"] + '")')
    assert result["status"] == "completed", result
    receipt = result["receipt"]
    assert receipt["lpi"]["technical"] == "pass" and receipt["lpi"]["approval"] == "pending"
    take = engine.action(dict(action="open", project=receipt["project"]["id"]))["document"]
    assert take == json.loads((folder / "take.ltkstudio").read_text())
    assert take["lbi"]["pack"]["id"] == handoff["pack"]["id"]
    assert take["lines"][0]["text"] == doc["portraitBrief"]["text"]
    assert engine.action(dict(action="open", project=p["id"]))["document"] == doc
    assert all(("standalone" if renderer=="cycles" else "native C++ Session API") in receipt[k]["renderer"] for k in ("portrait","performance"))
    assert receipt["portrait"]["height"] == 3840 and receipt["portrait"]["width"] == 2160
    check_delivery(folder, take, receipt)
    (folder/"acceptance.json").write_text(json.dumps(dict(accepted=True,renderer=renderer,source=job["commit"],
        deliveries=receipt["lpi"]["deliveryEvidence"],lpiTechnical=receipt["lpi"]["technical"]),indent=2))


def check_delivery(folder, take, receipt):
    still = json.loads((folder / "portrait.ltkstudio").read_text())
    assert still["deliveryFrame"] == "portrait" and take["deliveryFrame"] == "landscape"
    assert still["stage3d"] == take["stage3d"] and still["shots"] != take["shots"]
    actor = take["stage3d"]["objects"][0]
    components = {v["component"] for v in actor["realism"]["components"]}
    assert {"SkinMaterial", "HairGroom", "Eye", "ExpressionModel", "BlinkModel"} <= components
    assert take["lmmiTakes"]["dialogue"]["accent"] == "trinidadElder"
    assert take["lmmiTakes"]["dialogue"]["cadence"]["phrases"] > 0
    assert take["lmmiTakes"]["dialogue"]["provider"].startswith("LMMI ")
    assert take["portraitBrief"]["artistry"]["ratios"]["chin"] > 1
    assert any(m["name"] == "eye-left-slit" for p in actor["rig"]["parts"] for m in p.get("morphs", []))
    streams = json.loads(
        subprocess.check_output(
            ["ffprobe", "-v", "error", "-show_streams", "-of", "json", str(folder / "master.mp4")]
        )
    )["streams"]
    video = next(s for s in streams if s["codec_type"] == "video")
    audio = next(s for s in streams if s["codec_type"] == "audio")
    assert (video["width"], video["height"]) == (1920, 1080)
    assert video["r_frame_rate"] == "24/1"
    assert int(video["nb_frames"]) == receipt["performance"]["frames"]
    assert abs(float(audio["duration"]) - float(video["duration"])) < 1 / 12
    import array

    samples = array.array(
        "h",
        subprocess.check_output(
            [
                "ffmpeg",
                "-v",
                "error",
                "-i",
                str(folder / "master.mp4"),
                "-map",
                "0:a",
                "-f",
                "s16le",
                "-",
            ]
        ),
    )
    assert max(samples) > 500
    import struct

    with (folder / "portrait.png").open("rb") as f:
        assert struct.unpack(">II", f.read(24)[16:24]) == (2160, 3840)
    motion = take["stage3d"]["objects"][0]["filmExpressions"]
    assert max(k["value"] for k in motion["mouth-open"]) > 0.2
    assert max(k["value"] for k in motion["eye-left-closure"]) > 0.9
    import hashlib

    images = folder / "resolved" if (folder / "resolved").exists() else folder
    assert len(set(hashlib.sha256(p.read_bytes()).digest() for p in images.glob("frame-*.png"))) == int(
        video["nb_frames"]
    )
    print("PASS", flush=True)


if __name__ == "__main__":
    exercise(Path(sys.argv[1]), sys.argv[2] if len(sys.argv)>2 else "cycles")
