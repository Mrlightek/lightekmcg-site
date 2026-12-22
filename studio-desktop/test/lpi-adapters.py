"""Verify LPI can submit independent film tasks on a saved native scene."""

import json, sys, tempfile, time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import film_jobs, lom

with tempfile.TemporaryDirectory() as root:
    engine = lom.Engine(Path(root) / "test.db")
    scene = json.loads(Path(sys.argv[1]).read_text())
    p = engine.action(dict(action="import", document=scene))["project"]

    def run(program):
        return engine.action(
            dict(action="intelligenceRun", project=p["id"], revision=1, program=program)
        )["result"]

    for op, artifact in [("lpiMaterialAuthor", "materials.mtlx"), ("lpiEditAssemble", "timeline.otio")]:
        result = run(f'Nevaeh.lpi.execute(operation: "{op}", target: "auto")')
        while result["job"] in film_jobs.RUNNING:
            time.sleep(0.3)
        completed = run('Nevaeh.filmResult(job: "' + result["job"] + '")')
        assert completed["status"] == "completed", completed
        assert artifact in completed["receipt"]["artifacts"]
        print("PASS", op, artifact)
