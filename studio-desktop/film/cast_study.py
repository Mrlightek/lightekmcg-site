"""Local casting trials. No write to a project until the editor commits a selection."""

import base64
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import threading

ROOT = Path(__file__).resolve().parents[1]
SLOT = threading.Lock()


def request(data):
    import film_jobs
    from film.managed import acquire_runtime

    if data.get("task") not in ("source", "adapt", "speak", "art", "concept"):
        raise ValueError("Unknown cast study")
    if len(json.dumps(data)) > 4000000:
        raise ValueError("Choose a smaller Artistry source")
    if not SLOT.acquire(False):
        raise ValueError("A casting study is already running.")
    try:
        with acquire_runtime(), tempfile.TemporaryDirectory() as tmp:
            command = [film_jobs.command()[0], str(Path(__file__).resolve()), tmp]
            job = subprocess.run(
                command,
                input=json.dumps(data),
                text=True,
                cwd=ROOT,
                capture_output=True,
                timeout=900,
            )
            if job.returncode:
                raise ValueError("Cast study failed. " + job.stderr[-500:])
            return json.loads((Path(tmp) / "result.json").read_text())
    finally:
        SLOT.release()


def customize(stage, data):
    import numpy as np
    import re
    from film.portrait_realism import iris
    from film.character_surface import png_map

    palette = data["palette"]

    def rgb(key):
        color = palette[key]
        if not re.fullmatch("#[a-fA-F0-9]{6}", color):
            raise ValueError("Invalid swatch")
        return np.array(list(bytes.fromhex(color[1:])), float) / 255

    obj = stage["stage3d"]["objects"][0]
    rig = obj["rig"]
    mats = rig["materials"]
    eye = next(c for c in obj["realism"]["components"] if c["component"] == "Eye")
    eye["iris_color"] = (rgb("eyes") ** 2.2).tolist()
    mats[8]["baseMap"] = iris(eye)
    eye["wetness"] = 0.42
    mats[8]["roughness"] = 0.22
    stage["shots"][0]["camera3d"].update(azimuth=-17, distance=0.96, targetY=1.53)
    obj["filmExpressions"]["mouth-corner-puller"][0]["value"] = 0.12
    mats[0]["base"] = np.clip(
        (rgb("skin") / [0.58, 0.37, 0.28]) ** 1.2, 0.12, 1
    ).tolist() + [1]
    y, x = np.mgrid[:512, :512]
    for index, key in [(1, "cloth"), (3, "wrap")]:
        color = rgb(key) * 255
        pixels = (
            color
            + (
                2 * np.sin(x * 2.3)
                + 3 * np.cos(y * 2.5)
                + 4 * np.sin(x * 0.09 + y * 0.07)
            )[..., None]
        )
        if key == "wrap":
            pixels[y % 84 < 3] = [213, 170, 100]
        mats[index]["baseMap"] = png_map(np.clip(pixels, 0, 255))
    for i, gain in [(5, 0.8), (6, 1), (7, 1.25)]:
        mats[i]["base"] = np.clip(rgb("hair") ** 2.2 * gain, 0, 1).tolist() + [1]
    shape = data["shape"]
    for k in ("nose", "jaw", "lips", "cheeks", "eyes"):
        if not 0.7 <= shape[k] <= 1.35:
            raise ValueError("Invalid facial proportions")

    features = data.get("features", {})
    ranges = {
        "width": (0.5, 1.6),
        "height": (0.5, 1.6),
        "top": (0.4, 2),
        "bottom": (0.4, 2),
        "arch": (0, 12),
        "tilt": (-5, 5),
        "thick": (0.4, 2.5),
        "bow": (0.4, 2),
        "depth": (0.5, 1.6),
        "length": (0.5, 1.6),
        "horizontal": (-0.4, 0.4),
        "vertical": (-0.4, 0.4),
    }
    allowed = {
        "eye_l",
        "eye_r",
        "brow_l",
        "brow_r",
        "nose",
        "mouth",
        "ear",
        "jaw",
        "forehead",
        "chin",
        "cheek_l",
        "cheek_r",
    }
    if not isinstance(features, dict) or features.keys() - allowed:
        raise ValueError("Unknown facial region")
    for fields in features.values():
        if not isinstance(fields, dict) or fields.keys() - ranges.keys():
            raise ValueError("Unknown facial dimension")
        for key, value in fields.items():
            lo, hi = ranges[key]
            if type(value) not in (int, float) or not lo <= value <= hi:
                raise ValueError("Invalid facial dimension")

    def offset(region, key, neutral=1):
        return features.get(region, {}).get(key, neutral) - neutral

    def sculpt(v):
        x, y, z = v.T
        front = np.clip((z - 0.09) / 0.04, 0, 1)

        def zone(h, w, r):
            return np.exp(-(((y - h) / r) ** 2) - (x / w) ** 4) * front

        nose = zone(0.69, 0.026, 0.012)
        lips = zone(0.663, 0.034, 0.011)
        side = np.clip((abs(x) - 0.034) / 0.021, 0, 1) * np.clip(
            (z - 0.05) / 0.05, 0, 1
        )
        jaw = side * np.exp(-(((y - 0.646) / 0.023) ** 2))
        cheek = side * np.exp(-(((y - 0.69) / 0.019) ** 2))
        socket = (
            np.exp(-(((abs(x) - 0.033) / 0.023) ** 4) - ((y - 0.718) / 0.014) ** 4)
            * front
        )
        width = (
            (shape["nose"] - 1) * nose
            + (shape["jaw"] - 1 + 0.45 * offset("jaw", "horizontal", 0)) * jaw
            + (shape["cheeks"] - 1) * cheek
        )

        # Evaluate the same continuous deformation on the rest pose and
        # every expression endpoint, including the separate eye surfaces.
        def bilateral(region, key, neutral=1):
            return np.where(
                x < 0,
                offset(region + "_l", key, neutral),
                offset(region + "_r", key, neutral),
            )

        u = abs(x) - 0.033
        brow = np.exp(-((u / 0.024) ** 4) - ((y - 0.734) / 0.006) ** 2) * front
        ear = np.clip((abs(x) - 0.061) / 0.012, 0, 1) * np.exp(
            -(((y - 0.703) / 0.028) ** 4) - ((z - 0.06) / 0.036) ** 4
        )
        chin = zone(0.633, 0.03, 0.013)
        forehead = zone(0.755, 0.06, 0.023)
        dx = x * (
            width
            + 0.65 * nose * offset("nose", "width")
            + 0.65 * lips * offset("mouth", "width")
        )
        dx += np.sign(x) * (
            0.6 * u * socket * bilateral("eye", "width")
            + 0.014 * ear * offset("ear", "width")
            + 0.014 * cheek * bilateral("cheek", "horizontal", 0)
        )
        dx += (
            x
            * 0.35
            * (
                chin * offset("chin", "horizontal", 0)
                + forehead * offset("forehead", "horizontal", 0)
            )
        )
        dy = (shape["eyes"] - 1) * (y - 0.718) * socket + (shape["lips"] - 1) * (
            y - 0.663
        ) * lips
        dy += socket * (
            0.45
            * (y - 0.718)
            * np.where(y > 0.718, bilateral("eye", "top"), bilateral("eye", "bottom"))
            - 0.08 * u * bilateral("eye", "tilt", 0)
        )
        dy += brow * (
            0.00055 * bilateral("brow", "arch", 5)
            + 0.4 * (y - 0.734) * bilateral("brow", "thick")
        )
        dy += lips * (
            0.65 * (y - 0.663) * offset("mouth", "thick")
            + 0.003 * np.cos(x * 220) * offset("mouth", "bow")
        )
        dy += ear * (y - 0.703) * offset("ear", "height") - 0.012 * nose * offset(
            "nose", "length"
        )
        dy += 0.015 * (
            forehead * offset("forehead", "vertical", 0)
            - chin * offset("chin", "vertical", 0)
            + cheek * bilateral("cheek", "vertical", 0)
        )
        dz = 0.016 * nose * offset("nose", "depth") + 0.012 * cheek * bilateral(
            "cheek", "horizontal", 0
        )
        return np.column_stack([x + dx, y + dy, z + dz])

    for p in rig["parts"]:
        if not p["name"].startswith(
            (
                "Face, ears and neck",
                "Eye ",
                "Upper lashes",
                "Expressive brows",
                "Lip ",
                "Stud",
                "Filigree hoop",
            )
        ):
            continue
        v = np.asarray(p["points"])
        q = sculpt(v)
        for m in p.get("morphs", []):
            m["deltas"] = (sculpt(v + np.asarray(m["deltas"])) - q).round(6).tolist()
        p["points"] = q.round(6).tolist()
    stage["castDesign"] = dict(
        schema="cast-design/1", palette=palette, shape=shape, features=features
    )


def run(data, out):
    import lom_lpi, lom_lbi
    from artistry.render import compile_character
    from artistry.contract import validate
    from film.portrait_landmarks import from_bytes, validate as validate_ratios

    def measure(raw):
        # Non-human and stylized artwork can use its original hierarchy without
        # satisfying the optional human portrait ratio contract.
        try:
            measured = from_bytes(raw.encode())
            validate_ratios(measured)
            return measured
        except (KeyError, ValueError, ZeroDivisionError):
            return None

    task = data["task"]
    if task == "art":
        source = json.loads(data["raw"])
        validate(source)
        result = dict(name=source["name"], character=compile_character(source))
        result["measurement"] = measure(data["raw"])
        return result
    if data.get("template"):
        doc = lom_lpi.templates(data["template"])["document"]
    else:
        doc = {"portraitBrief": data["brief"], "artistrySource": data.get("raw")}
    raw = doc.get("artistrySource")
    brief = doc["portraitBrief"]
    if task in ("source", "adapt"):
        if not isinstance(raw, str):
            raise ValueError("Choose an authored Artistry character.")
        source = json.loads(raw)
        validate(source)
        measured = measure(raw)
        if brief.get("artistry") and brief["artistry"] != measured:
            raise ValueError("The portrait source changed. Rebind it first.")
        if measured is not None:
            brief["artistry"] = measured
        if task == "source":
            return dict(brief=brief, raw=raw, character=compile_character(source))
    if data.get("line"):
        if data["line"] != brief["text"]:
            brief.pop("unit", None)
        brief["text"] = data["line"]
    if data.get("voice"):
        brief["voice"] = data["voice"]
    handoff = lom_lbi.context_for_document(doc)
    performance = lom_lbi.direct({"results": {"lbi.buildContextPack": handoff}})
    from film import portrait_human as human

    if task == "speak":
        return human.dialogue(performance["performanceTake"], out)[2][0]["takes"][0]
    if task == "adapt" or data.get("referenceImage"):
        import lom_multimedia as lmmi

        scene = data.get("scene")
        if not scene:
            raise ValueError("Supply a blank casting scene for reconstruction")
        scene.update(
            lbi=handoff,
            lmmi=performance["lmmi"],
            lmmiTakes=performance["lmmiTakes"],
            portraitBrief=brief,
        )
        return dict(
            document=lmmi.reconstruct_character(
                raw,
                scene,
                image=data.get("referenceImage"),
                fit=data.get("referenceFit"),
            )
        )
    from film import portrait_finish
    from film_binding import validate as validate_binding

    stage, _ = human.compose(brief, out, performance["performanceTake"])
    stage = human.style(stage, brief)
    stage.update(
        lbi=handoff, lmmi=performance["lmmi"], lmmiTakes=performance["lmmiTakes"]
    )
    if data.get("palette"):
        customize(stage, data)
    stage["conceptSource"] = hashlib.sha256(
        json.dumps([brief, stage.get("castDesign")], sort_keys=True).encode()
    ).hexdigest()
    stage["title"] = brief["name"] + " · 3D casting study"

    def render(candidate, folder):
        validate_binding(candidate)
        human.native_worker.render(
            candidate, folder, 432, 648, 6, "still", publish=False
        )

    folder = out / "still"
    render(stage, folder)
    portrait_finish.resolve(stage, folder, out / "resolved", 1)
    image = (out / "resolved/frame-0000.png").read_bytes()
    return dict(
        document=stage,
        preview="data:image/png;base64," + base64.b64encode(image).decode(),
    )


if __name__ == "__main__":
    sys.path.insert(0, str(ROOT))
    folder = Path(sys.argv[1])
    result = run(json.load(sys.stdin), folder)
    (folder / "result.json").write_text(json.dumps(result, allow_nan=False))
