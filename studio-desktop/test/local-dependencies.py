#!/usr/bin/env python3
"""Download and verify the release dependencies under a temporary Studio home."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from time import monotonic, sleep
from unittest.mock import patch
import wave

if __name__ == "__main__":
    studio = Path(__file__).resolve().parents[1]
    sys.path.insert(0, str(studio))
    import local_setup as setup

    intel_runtime = Path(sys.argv[1]).resolve() if len(sys.argv) == 2 else None
    if intel_runtime:
        assert sys.platform == "darwin" and intel_runtime.is_file()
    with tempfile.TemporaryDirectory() as folder, patch.object(
        setup, "needs_intel_mac_runtime", return_value=bool(intel_runtime) or setup.needs_intel_mac_runtime()
    ), patch.object(setup, "intel_mac_runtime_archive", return_value=intel_runtime or setup.intel_mac_runtime_archive()):
        os.environ["LIGHTEK_STUDIO_TOOLS"] = folder
        os.environ.pop("LIGHTEK_RHUBARB", None)
        os.environ.pop("LIGHTEK_POCKET_MODELS", None)
        os.environ.pop("LIGHTEK_VOICE_PYTHON", None)
        initial = setup.status(None, True)
        assert not initial["rhubarb"]["ready"] and not initial["pocket"]["ready"]
        if sys.platform == "darwin":
            assert initial["firstRun"]
            setup.dismiss()
            assert not setup.status(None, True)["firstRun"]
        for tool in ("rhubarb", "pocket"):
            setup.install(tool, True)
        deadline = monotonic() + 650
        while monotonic() < deadline:
            state = setup.status(None, True)
            if any(state[tool].get("state") == "failed" for tool in ("rhubarb", "pocket")):
                raise SystemExit(str(state))
            if all(state[tool].get("state") == "complete" for tool in ("rhubarb", "pocket")):
                assert state["rhubarb"]["ready"] and state["pocket"]["ready"], state
                print("Verified clean, checksum-checked dependency setup and installed local runtimes.")
                break
            sleep(2)
        else:
            raise SystemExit("Local dependency installation exceeded its test window.")

        if intel_runtime:
            # Exercise the packaged worker against the actual model with a local stock reference.
            python, models = setup.pocket()
            reference_aiff = Path(folder) / "reference.aiff"
            reference = Path(folder) / "reference.wav"
            output = Path(folder) / "generated.wav"
            subprocess.run(["say", "-o", str(reference_aiff),
                            "This is a local test recording for the Lightek Studio dialogue setup."], check=True)
            subprocess.run(["afconvert", "-f", "WAVE", "-d", "LEI16@24000", "-c", "1",
                            str(reference_aiff), str(reference)], check=True)
            worker = studio.parent / "docker/studio-media/voice/clone.py"
            subprocess.run([python, str(worker), "--reference", str(reference), "--output", str(output)],
                           input=b"The local dialogue test is ready.", check=True, timeout=180,
                           env=dict(os.environ, LIGHTEK_POCKET_MODELS=str(models)))
            with wave.open(str(output)) as audio:
                assert audio.getnframes() > 0 and audio.getnchannels() == 1
            print("Verified the Intel compatibility runtime can generate a reference voice WAV.")
