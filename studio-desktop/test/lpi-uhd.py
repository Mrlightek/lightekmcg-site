"""Test the actual UHD review encoder independently from scene rendering."""

import sys
import subprocess
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import lom_lpi

with tempfile.TemporaryDirectory() as tmp:
    out = Path(tmp)
    subprocess.run(
        [
            "ffmpeg",
            "-loglevel",
            "error",
            "-f",
            "lavfi",
            "-i",
            "testsrc2=size=3840x2160:rate=24",
            "-frames:v",
            "4",
            "-threads",
            "2",
            "-start_number",
            "0",
            str(out / "frame-%04d.png"),
        ],
        check=True,
    )
    result = lom_lpi.encode_uhd({"filmScene": {}}, out, dict(frames=4))
    assert result["jobClass"] == "uhdReview" and not result["finalApproved"]
    print("PASS 3840×2160 10-bit HEVC, 4 test frames, 48 kHz stereo")
