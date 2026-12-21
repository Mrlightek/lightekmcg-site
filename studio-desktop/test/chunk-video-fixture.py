#!/usr/bin/env python3
"""Small predictable renderer for the local CLI and browser integration tests."""
import json
from pathlib import Path
import subprocess
import sys
import time

job = json.loads(Path(sys.argv[-2]).read_text())
print('{"progress":0.4}', flush=True)
if job["prompt"] == "cancel-example":
    time.sleep(20)
subprocess.run([
    "ffmpeg", "-nostdin", "-v", "error", "-y",
    "-f", "lavfi", "-i", "color=c=blue:s=96x96:r=24",
    "-f", "lavfi", "-i", "sine=frequency=490:sample_rate=48000",
    "-t", str(job["duration"]), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", sys.argv[-1]
], check=True)
