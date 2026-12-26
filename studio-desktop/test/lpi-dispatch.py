"""Run all independently dispatchable LPI adapters on compatible native fixtures."""

import sys
import tempfile
import time
import runpy
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import film_jobs, lom, lom_lpi
from film.engine_registry import TOOLS
from film.direction import TASKS

fixture = runpy.run_path(str(Path(__file__).with_name("film-direction.py")))["fixture"]
with tempfile.TemporaryDirectory() as tmp:
    engine = lom.Engine(Path(tmp) / "test.db")
    projects = [
        engine.action(dict(action="import", document=fixture(mesh)))["project"] for mesh in (False, True)
    ]

    def run(p, program):
        return engine.action(
            dict(action="intelligenceRun", project=p["id"], revision=p["revision"], program=program)
        )["result"]

    def complete(p, program):
        job = run(p, program)["job"]
        while job in film_jobs.RUNNING:
            time.sleep(0.25)
        result = run(p, f'Nevaeh.filmResult(job: "{job}")')
        assert result["status"] == "completed", result
        return result["receipt"]

    for op, probe in lom_lpi.OPERATIONS.items():
        c = lom_lpi.CAP["lpi.cap." + op]
        assert lom_lpi.adapter(c["id"]) == "film." + TASKS[probe][0]
        p = projects[int(probe in ("subdivision", "volume"))]
        r = complete(p, 'Nevaeh.lpi.execute(operation: "' + c["kaiso"] + '", target: "auto")')
        assert TOOLS[r["engine"]]["probe"] == probe
        print("PASS", op, r["engine"], flush=True)
    if "--uhd" in sys.argv:
        doc = fixture()
        doc["filmScene"]["renderer"] = "cycles-core"
        p = engine.action(dict(action="import", document=doc))["project"]
        r = complete(p, "Nevaeh.lpi.uhdReview()")
        assert r["frames"] == 24 and "master.mp4" in r["artifacts"] and not r["finalApproved"]
        print("PASS 24 native Cycles core UHD frames and encoded video", flush=True)
