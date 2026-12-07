#!/usr/bin/env python3
"""Download and verify the release dependencies under a temporary Studio home."""
import os
from pathlib import Path
import runpy
import sys
import tempfile
from time import monotonic, sleep

if __name__ == "__main__":
    studio = Path(__file__).resolve().parents[1]
    sys.path.insert(0, str(studio))
    setup = runpy.run_path(str(studio / "local_setup.py"))
    with tempfile.TemporaryDirectory() as folder:
        os.environ["LIGHTEK_STUDIO_TOOLS"] = folder
        os.environ.pop("LIGHTEK_RHUBARB", None)
        os.environ.pop("LIGHTEK_POCKET_MODELS", None)
        os.environ.pop("LIGHTEK_VOICE_PYTHON", None)
        initial = setup["status"](None, True)
        assert not initial["rhubarb"]["ready"] and not initial["pocket"]["ready"]
        if sys.platform == "darwin":
            assert initial["firstRun"]
            setup["dismiss"]()
            assert not setup["status"](None, True)["firstRun"]
        for tool in ("rhubarb", "pocket"):
            setup["install"](tool, True)
        deadline = monotonic() + 650
        while monotonic() < deadline:
            state = setup["status"](None, True)
            if any(state[tool].get("state") == "failed" for tool in ("rhubarb", "pocket")):
                raise SystemExit(str(state))
            if all(state[tool].get("state") == "complete" for tool in ("rhubarb", "pocket")):
                assert state["rhubarb"]["ready"] and state["pocket"]["ready"], state
                print("Verified clean, checksum-checked dependency setup and installed local runtimes.")
                break
            sleep(2)
        else:
            raise SystemExit("Local dependency installation exceeded its test window.")
