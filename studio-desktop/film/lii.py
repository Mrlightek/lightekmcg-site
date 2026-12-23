"""Local image generation. Only the installer has network operations."""

import base64
import hashlib
import json
import os
from pathlib import Path
import struct
import subprocess
import tempfile
import threading

from png_verify import verify_png

ROOT = Path.home() / ".lightek-studio" / "lii"
SIZES = {
    "256x320": (256, 320),
    "384x512": (384, 512),
    "512x512": (512, 512),
    "512x768": (512, 768),
}
LOCK = threading.Lock()
PREFIX = "data:image/png;base64,"
DEFAULT_MODEL = "6ce0161689b3853acaa03779ec93eafe75a02f4ced659bee03f50797806fa2fa"


def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def clean_png(path, size):
    if not path.is_file() or path.is_symlink() or path.stat().st_size > 4000000:
        raise ValueError("Local engine produced no usable preview.")
    verify_png(path, size)
    # Native output may include prompts and local paths in ancillary chunks.
    data = path.read_bytes()
    out = bytearray(data[:8])
    i = 8
    while i < len(data):
        end = i + 12 + struct.unpack(">I", data[i : i + 4])[0]
        if data[i + 4 : i + 8] in (b"IHDR", b"IDAT", b"IEND"):
            out.extend(data[i:end])
        i = end
    return bytes(out)


def generate(req, root=None):
    if not isinstance(req, dict) or set(req) - {
        "prompt",
        "seed",
        "steps",
        "size",
        "reference",
    }:
        raise ValueError("Invalid local generation request.")
    prompt = req.get("prompt")
    if (
        not isinstance(prompt, str)
        or not prompt.strip()
        or len(prompt) > 1200
        or any(c in prompt for c in "<>\0")
    ):
        raise ValueError("Enter plain text up to 1200 characters without model tags.")
    seed, steps, size = req.get("seed"), req.get("steps"), req.get("size")
    if (
        type(seed) != int
        or not 0 <= seed <= 2147483647
        or type(steps) != int
        or not 4 <= steps <= 40
        or not isinstance(size, str)
        or size not in SIZES
    ):
        raise ValueError("Check the seed, steps and preview dimensions.")
    ref = req.get("reference")
    if ref is not None and (
        not isinstance(ref, str) or not ref.startswith(PREFIX) or len(ref) > 3100000
    ):
        raise ValueError("Invalid local PNG reference.")
    if not LOCK.acquire(False):
        raise ValueError("An image is already rendering. Try again when it finishes.")
    try:
        runtime = (root or (ROOT / "current")).resolve()
        cli = runtime / "sd-cli"
        if not (runtime / "install.json").is_file():
            raise ValueError(
                "Local engine missing. Run bash film/install-lii.sh with a licensed model. No cloud request made."
            )
        config = json.loads((runtime / "install.json").read_text())
        model = runtime / "model.safetensors"
        if (
            not cli.is_file()
            or not model.is_file()
            or digest(cli) != config["engine"]
            or digest(model) != config["model"]
        ):
            raise ValueError(
                "Local engine or weights changed. Reinstall before generating."
            )
        w, h = SIZES[size]
        with tempfile.TemporaryDirectory(prefix="lii-") as folder:
            work = Path(folder)
            output = work / "result.png"
            (work / "brief.txt").write_text(prompt.strip(), encoding="utf8")
            args = [
                str(cli),
                "--model",
                str(model),
                "--prompt-file",
                "brief.txt",
                "--width",
                str(w),
                "--height",
                str(h),
                "--steps",
                str(steps),
                "--seed",
                str(seed),
                "--threads",
                "2",
                "--output",
                output.name,
            ]
            if ref is not None:
                source = work / "source.png"
                source.write_bytes(base64.b64decode(ref[len(PREFIX) :], validate=True))
                verify_png(source, (w, h))
                args.extend(["--init-img", source.name, "--strength", "0.55"])
            try:
                subprocess.run(
                    args,
                    cwd=work,
                    env={
                        "HOME": folder,
                        "TMPDIR": folder,
                        "PATH": "/usr/bin:/bin",
                        "OMP_NUM_THREADS": "2",
                    },
                    check=True,
                    stdin=subprocess.DEVNULL,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    timeout=1800,
                )
            except subprocess.TimeoutExpired:
                raise ValueError(
                    "Local render exceeded 30 minutes. Reduce size or steps."
                ) from None
            except (OSError, subprocess.CalledProcessError):
                raise ValueError(
                    "Native inference failed. Check model compatibility and available RAM."
                ) from None
            data = clean_png(output, (w, h))
            receipt = dict(
                schema="lii.preview/1",
                engine=config["engine"],
                model=config["model"],
                size=size,
                steps=steps,
                seed=seed,
                mode="img2img" if ref else "txt2img",
                sha256=hashlib.sha256(data).hexdigest(),
            )
            return dict(art=PREFIX + base64.b64encode(data).decode(), receipt=receipt)
    finally:
        LOCK.release()
