"""Verified derivative reuse with a real MaterialX export, corruption and a version change."""

from pathlib import Path
import runpy, tempfile, sys, time

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import film_jobs, lom, lom_lpi
from film.verify_runtime import verify

fixture = runpy.run_path(str(Path(__file__).with_name("film-direction.py")))["fixture"]
with tempfile.TemporaryDirectory() as tmp:
    engine = lom.Engine(Path(tmp) / "test.db")
    p = engine.action(dict(action="import", document=fixture()))["project"]

    def call(program):
        return engine.action(
            dict(action="intelligenceRun", project=p["id"], revision=1, program=program)
        )["result"]

    checked = verify(film_jobs.command()[0], ["MaterialX"])
    assert checked["MaterialX"]["verified"]
    with engine.connect(True) as db:
        lom_lpi.persist(db, lom_lpi.evidence(checked))

    def submit():
        r = call('Nevaeh.lpi.execute(operation: "lpiMaterialAuthor", target: "auto")')
        if not r.get("reused"):
            while r["job"] in film_jobs.RUNNING:
                time.sleep(0.2)
            r = call('Nevaeh.filmResult(job: "' + r["job"] + '")')
        assert r["status"] == "completed", r
        return r

    a = submit()
    assert submit()["reused"]
    (film_jobs.folder_for(engine, a) / "materials.mtlx").write_bytes(b"partial")
    b = submit()
    assert a["job"] != b["job"] and submit()["job"] == b["job"]
    checked["MaterialX"]["observation"]["componentVersion"] = "different-build"
    with engine.connect(True) as db:
        lom_lpi.persist(db, lom_lpi.evidence(checked))
    assert submit()["job"] != b["job"]
    print("PASS cached artifact validation, corruption recovery and version change")
