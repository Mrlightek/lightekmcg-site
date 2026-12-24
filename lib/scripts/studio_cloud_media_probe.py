#!/usr/bin/env python3
"""Create and independently decode a synthetic silent video; no private inputs."""
import argparse
import hashlib
import json
import re
from pathlib import Path
import subprocess
import uuid


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("--docker-image")
    args = parser.parse_args()
    if args.docker_image and not re.fullmatch(r"sha256:[a-f0-9]{64}", args.docker_image):
        parser.error("Use an inspected local image ID, not a tag")
    root = args.directory.resolve()
    root.mkdir(parents=True, exist_ok=True)
    sample = root / "probe.mp4"
    path = "/work/probe.mp4" if args.docker_image else str(sample)

    def run(command):
        if args.docker_image:
            import os
            name = "studio-probe-" + uuid.uuid4().hex
            command = ["docker", "run", "--rm", "--name", name, "--pull", "never",
                       "--network", "none", "--read-only", "--cap-drop", "ALL",
                       "--security-opt", "no-new-privileges", "--pids-limit", "128",
                       "--memory", "2g", "--memory-swap", "2g", "--cpus", "1",
                       "--user", f"{os.getuid()}:{os.getgid()}", "--tmpfs", "/tmp:rw,nosuid,size=64m",
                       "-v", f"{root}:/work:rw", args.docker_image, *command]
            try:
                return subprocess.check_output(command, timeout=25, text=True)
            finally:
                subprocess.run(["docker", "rm", "-f", name], capture_output=True, timeout=5)
        return subprocess.check_output(command, timeout=25, text=True)

    bounds = json.loads(run(["--receipt"])) if args.docker_image else None
    if bounds is not None and not (0 < bounds["memory_bytes"] <= 2147483648 and bounds["swap_bytes"] == 0
            and 0 < bounds["cpu_quota"] <= bounds["cpu_period"] and 0 < bounds["pids"] <= 128):
        raise RuntimeError("WORKER_BOUNDS_UNVERIFIED")
    run(["ffmpeg", "-v", "error", "-y", "-filter_threads", "1", "-f", "lavfi",
         "-i", "testsrc2=size=128x160:rate=24", "-frames:v", "12", "-an",
         "-c:v", "mpeg4", "-threads", "1", path])
    probe = json.loads(run(["ffprobe", "-v", "error", "-count_frames", "-select_streams", "v:0",
                            "-show_entries", "stream=width,height,nb_read_frames", "-of", "json", path]))
    stream = probe["streams"][0]
    if (stream["width"], stream["height"], int(stream["nb_read_frames"])) != (128, 160, 12):
        raise RuntimeError("Unexpected decoded frame count or canvas")
    run(["ffmpeg", "-v", "error", "-xerror", "-threads", "1", "-i", path, "-f", "null", "-"])
    receipt = {"provider": "ffmpeg", "container_image": args.docker_image, "bounds": bounds,
               "width": 128, "height": 160, "frames": 12, "bytes": sample.stat().st_size,
               "sha256": hashlib.sha256(sample.read_bytes()).hexdigest()}
    (root / "receipt.json").write_text(json.dumps(receipt, sort_keys=True) + "\n")
    print(json.dumps(receipt, sort_keys=True))


if __name__ == "__main__":
    main()
