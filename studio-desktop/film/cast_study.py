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


def run(data, out):
    import lom_lpi, lom_lbi
    from artistry.render import compile_character
    from artistry.contract import validate
    from film.portrait_landmarks import from_bytes

    task = data["task"]
    if task == "art":
        source = json.loads(data["raw"])
        validate(source)
        return dict(name=source["name"], character=compile_character(source))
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
        measured = from_bytes(raw.encode())
        if brief.get("artistry") and brief["artistry"] != measured:
            raise ValueError("The portrait source changed. Rebind it first.")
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
    from film import artistry_fit, portrait_finish
    from film_binding import validate as validate_binding

    stage, _ = human.compose(brief, out, performance["performanceTake"])
    stage = human.style(stage, brief)
    stage.update(
        lbi=handoff, lmmi=performance["lmmi"], lmmiTakes=performance["lmmiTakes"]
    )
    if task == "adapt":
        stage["artistrySource"] = raw
        report = artistry_fit.apply(stage)
        from film.cast_correction import styling

        styling(stage)
        # An identity close-up needs both eyes visible. Preserve the side of the
        # authored turn while reducing perspective foreshortening for comparison.
        camera = stage["shots"][0]["camera3d"]
        camera["azimuth"] = max(-18, min(18, -100 * report["reference"]["turn"]))
        camera["distance"] *= 0.86
    else:
        stage["conceptSource"] = hashlib.sha256(
            json.dumps(brief, sort_keys=True).encode()
        ).hexdigest()
    stage["title"] = brief["name"] + " · 3D casting study"

    def render(candidate, folder):
        validate_binding(candidate)
        human.native_worker.render(
            candidate, folder, 432, 648, 6, "still", publish=False
        )

    folder = out / "still"
    render(stage, folder)
    if task == "adapt":
        from film.cast_correction import refine

        stage, folder = refine(stage, out, render)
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
