"""Repeatable outcome and input contract acceptance suite."""
from pathlib import Path
import argparse
import shutil
import subprocess
import sys
import tempfile

ROOT=Path(__file__).resolve().parents[1]
PYTHON_TESTS=("outcome_planning.py","production_assets.py","runtime_assets.py",
              "kaiso-outcome.py","native-outcomes.py","chunk-outcome.py","library-outcome.py",
              "lpi-input-outcome.py","lpi-delivery-outcome.py","production-wish.py")
JS_TESTS=(
          "character-generation-workflow.mjs","output-inputs.mjs","rig-outcome.mjs","cutout-outcome.mjs","timeline-outcome.mjs",
          "chibi-authoring-outcome.mjs","mesh-authoring-outcome.mjs","caribbean-production.mjs","chibi-ik.mjs",
          "chibi-rig.mjs","cinematic-plates.mjs","creative-actions.mjs","creative-canvas.mjs",
          "creator.mjs","desktop-stage.mjs","documentary-production.mjs","guardian-ident.mjs",
          "guardian-opening-master.mjs","guardian-source-edit.mjs","kaiso-help.mjs","launcher-identity.mjs",
          "lmmi.mjs","mesh-configurations.mjs","mesh-head.mjs","mesh-nose.mjs",
          "mesh-organic.mjs","mesh-primitives.mjs","mesh-structure.mjs","mesh-topology.mjs",
          "mesh-trace-automation.mjs","mesh-trace-construction.mjs","mesh-trace-surface.mjs","mesh-tracing.mjs",
          "mesh-workplanes.mjs","model-camera-detail.mjs","motion-graphics.mjs","music-extraction.mjs",
          "music-performance.mjs","music-session.mjs","production-starter.mjs","raster-state.mjs",
          "reusable-motion-effects.mjs","rhythm-pattern.mjs","rhythm-remix.mjs","shot-frame.mjs",
          "stage-camera-attachment.mjs","stage-eye-state.mjs","stage-third-eye-lenses.mjs","stage-third-eye.mjs",
          "university-shot.mjs","visual-handoff.mjs",
)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser",action="store_true",help="Exercise actual local Web Audio, canvas outcomes and portrait planning using Playwright")
    parser.add_argument("--recipes",action="store_true",help="Render 17 local review recipes and exercise production encoders using the configured film runtime")
    args=parser.parse_args()
    node=shutil.which("node")
    if not node:
        raise SystemExit("Install Node.js to execute the JavaScript Studio acceptance tests.")
    for interpreter,names in ((sys.executable,PYTHON_TESTS),(node,JS_TESTS)):
        for name in names:
            print("Z→A · "+name,flush=True)
            subprocess.run([interpreter,str(ROOT/"test"/name)],cwd=ROOT,check=True)
    with tempfile.TemporaryDirectory() as folder:
        print("Z→A · intelligence-registry.py (portrait HTTP input contract)",flush=True)
        subprocess.run([sys.executable,str(ROOT/"test"/"intelligence-registry.py"),str(Path(folder)/"test.db"),"--portrait-only"],cwd=ROOT,check=True)
    sys.path.insert(0,str(ROOT))
    import film_jobs
    print("Z→A · native-preview-outcome.py (film runtime)",flush=True)
    subprocess.run([film_jobs.command()[0],str(ROOT/"test"/"native-preview-outcome.py")],cwd=ROOT,check=True)
    if args.browser:
        print("Z→A · media-authoring-outcome.py (browser)",flush=True)
        subprocess.run([sys.executable,str(ROOT/"test"/"media-authoring-outcome.py")],cwd=ROOT,check=True)
        print("Z→A · lpi-ui.py (browser)",flush=True)
        subprocess.run([sys.executable,str(ROOT/"test"/"lpi-ui.py")],cwd=ROOT,check=True)
    if args.recipes:
        for test in ("lpi-encoders.py","lpi-review-outcome.py"):
            print("Z→A · "+test+" (film runtime)",flush=True)
            subprocess.run([film_jobs.command()[0],str(ROOT/"test"/test)],cwd=ROOT,check=True)
    print("All requested Z→A acceptance suites passed.")


if __name__=="__main__":
    main()

