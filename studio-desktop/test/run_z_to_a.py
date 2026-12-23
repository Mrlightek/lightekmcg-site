"""Repeatable outcome and input contract acceptance suite."""
from pathlib import Path
import shutil
import subprocess
import sys

ROOT=Path(__file__).resolve().parents[1]
PYTHON_TESTS=("outcome_planning.py","production_assets.py","runtime_assets.py",
              "kaiso-outcome.py","native-outcomes.py","chunk-outcome.py","library-outcome.py")
JS_TESTS=("output-inputs.mjs","rig-outcome.mjs","cutout-outcome.mjs","timeline-outcome.mjs")


def main():
    node=shutil.which("node")
    if not node:
        raise SystemExit("Install Node.js to execute the JavaScript Studio acceptance tests.")
    for interpreter,names in ((sys.executable,PYTHON_TESTS),(node,JS_TESTS)):
        for name in names:
            print("Z→A · "+name,flush=True)
            subprocess.run([interpreter,str(ROOT/"test"/name)],cwd=ROOT,check=True)
    sys.path.insert(0,str(ROOT))
    import film_jobs
    print("Z→A · native-preview-outcome.py (film runtime)",flush=True)
    subprocess.run([film_jobs.command()[0],str(ROOT/"test"/"native-preview-outcome.py")],cwd=ROOT,check=True)
    print("All Z→A acceptance suites passed.")


if __name__=="__main__":
    main()
