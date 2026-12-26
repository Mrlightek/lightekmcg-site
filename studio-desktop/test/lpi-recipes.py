"""Run the registry and the actual saved-operation path. Optional full local rendering."""

import json, sys, tempfile, time, runpy, os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import film_jobs, lom, lom_lpi as lpi
from film.lpi_review import execute

fixture = runpy.run_path(str(ROOT / "test/film-direction.py"))["fixture"]


def source():
    d = json.loads((ROOT / "examples/Granny-Veranda.ltkstudio").read_text())
    d["artistrySource"] = (ROOT / "examples/Granny-Artistry.ltkcharacter").read_text()
    return d


def example(recipe, portrait):
    ops = {s["capability"][8:] for s in recipe["stages"]}
    d = fixture()
    # The integration fixture opts into the native Session API provider; normal recipes default to standalone.
    d["filmScene"]["renderer"] = "cycles-core"
    d.update(scoreNotes=[57, 62, 65, 69], bpm=92)
    d["shots"][0]["start"] = 0
    d["artistrySource"] = (ROOT / "examples/Granny-Artistry.ltkcharacter").read_text()
    d["filmScene"]["filmAssets"].append(
        dict(d["filmScene"]["filmAssets"][0], id="plate")
    )
    if "physics.cloth" in ops:
        d["stage3d"]["objects"][0]["filmCloth"] = dict(solver="pbd", part=0, pins=[2])
    if "face.dialogue_anim" in ops:
        actor = d["stage3d"]["objects"][0]
        actor["filmExpressions"] = {
            "mouth-open": [dict(time=0, value=0), dict(time=0.08, value=0.15)]
        }
        actor["rig"]["parts"][0]["morphs"] = [
            dict(name="mouth-open", deltas=[[0, 0, 0], [0, 0, 0], [0, -0.15, 0]])
        ]
    if (
        "voice.synthesize" in ops
        or ("identity.landmarks" in ops and "render.cycles_host" in ops)
        or ("render.realtime_preview" in ops and "composite.multiplane" not in ops)
    ):
        d = json.loads(portrait.read_text())
        if "interactive.branch" in ops:
            d["shots"].append(
                dict(
                    d["shots"][0],
                    id="alternate",
                    name="Second angle",
                    start=0.5,
                    camera3d=dict(d["shots"][0]["camera3d"], azimuth=5),
                )
            )
    elif {
        "edit.caption",
        "voice.restore",
        "face.dialogue_anim",
        "episode.manage",
    } & ops:
        d["lines"] = json.loads(portrait.read_text())["lines"]
        d["duration"] = json.loads(portrait.read_text())["duration"]
    return d


def check():
    assert len(lpi.REC) == 34
    for r in lpi.REC.values():
        assert lpi.delivery(r)["container"] in {
            "png",
            "tiff",
            "wav",
            "mp4",
            "mov",
            "html_bundle",
            "exr_sequence",
        }
        assert len(lpi.order(lpi.graph(r))) == len(r["stages"])
    with tempfile.TemporaryDirectory() as tmp:
        e = lom.Engine(Path(tmp) / "test.db")
        doc = source()
        p = e.action(dict(action="import", document=doc))["project"]

        def run(code):
            return e.action(
                dict(
                    action="intelligenceRun",
                    project=p["id"],
                    revision=p["revision"],
                    program=code,
                )
            )["result"]

        for invalid in ("missing", "lpi.recipe.score_spatial"):
            try:
                run(f'Nevaeh.lpi.runRecipe(recipe: "{invalid}")')
            except ValueError:
                pass
            else:
                raise AssertionError("Unbound request accepted")
        j = run('Nevaeh.lpi.runRecipe(recipe: "lpi.recipe.vector_illustration")')
        deadline = time.monotonic() + 180
        while j["job"] in film_jobs.RUNNING and time.monotonic() < deadline:
            time.sleep(0.25)
        result = run('Nevaeh.filmResult(job: "' + j["job"] + '")')
        assert result["status"] == "completed", result
        receipt = result["receipt"]["recipeReview"]
        assert receipt["finalApproved"] is False and receipt["output"]["bytes"] > 1024
        assert any(s["operation"] == "review.human" for s in receipt["pending"])
        assert e.action(dict(action="open", project=p["id"]))["document"] == doc
        chunk = e.action(
            dict(action="filmArtifact", job=j["job"], file="preview.png", offset=0)
        )
        assert chunk["total"] == receipt["output"]["bytes"]
        try:
            e.action(
                dict(action="filmArtifact", job=j["job"], file="preview.png", offset=-1)
            )
        except ValueError:
            pass
        else:
            raise AssertionError("Invalid offset")
        print(
            "PASS 34 delivery contracts, Kaiso, saved source, chunk reads and approval guards",
            flush=True,
        )


if __name__ == "__main__":
    check()
    if len(sys.argv) > 1:
        for key, r in lpi.REC.items():
            if len(sys.argv) > 2 and key[11:] not in sys.argv[2:]:
                continue
            ops = {s["capability"][8:] for s in r["stages"]}
            # These two use the dedicated lpi-production and lpi-dispatch --uhd integration tests.
            if {"resource.admit", "face.lipsync_timing"} & ops:
                continue
            d = example(r, Path(sys.argv[1]))
            with tempfile.TemporaryDirectory() as tmp:
                result = execute(
                    d,
                    Path(tmp),
                    dict(
                        registry=lpi.SHA,
                        lpiRecipe=key,
                        master=os.getenv("LPI_MASTER") == "1",
                    ),
                )["recipeReview"]
                assert result["output"]["bytes"] and len(result["stages"]) == len(
                    r["stages"]
                )
                assert result["pending"] and not result["finalApproved"]
                print(
                    "PASS",
                    key,
                    result["output"]["file"],
                    [k["operation"] for k in result["pending"]],
                    flush=True,
                )
