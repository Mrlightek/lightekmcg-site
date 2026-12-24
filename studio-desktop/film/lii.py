"""Local image generation. Only the installer has network operations."""

import base64
import hashlib
import json
import os
import platform
import signal
import time
from contextlib import nullcontext
from pathlib import Path
import struct
import subprocess
import sys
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
CPU_CAP_BYTES = 5120 * 1024**2
DEFAULT_MODEL = "6ce0161689b3853acaa03779ec93eafe75a02f4ced659bee03f50797806fa2fa"


def generation_timeout():
    """Server-owned deadline; reject malformed settings by retaining the default."""
    try:
        return max(1800, min(7200, int(os.environ.get("LIGHTEK_LII_TIMEOUT_SECONDS", "3600"))))
    except ValueError:
        return 3600


def bounded_cpu_command(args):
    # Separate exec worker rather than preexec_fn (the HTTP server is threaded).
    # Preserve any tighter inherited bound, fail closed if setrlimit fails.
    limit = "import os,resource,sys; " \
        "s,h=resource.getrlimit(resource.RLIMIT_AS); " \
        "c=min([5120*1024**2]+[v for v in (s,h) if v>=0]); " \
        "resource.setrlimit(resource.RLIMIT_AS,(c,c)); os.execv(sys.argv[1],sys.argv[1:])"
    return [sys.executable, "-c", limit, *args]


def run_bounded(args, *, cwd, env, timeout, stdout, stderr, lease=None):
    """Run the existing CPU wrapper and measure *this* child's peak RSS.

    Inherit the production lock until the native process exits, even if the
    Studio parent dies. Timeout kills the process group before releasing it.
    """
    fds = () if lease is None else (lease.fileno(),)
    with subprocess.Popen(bounded_cpu_command(args), cwd=cwd, env=env,
                          stdin=subprocess.DEVNULL, stdout=stdout, stderr=stderr,
                          start_new_session=True, pass_fds=fds) as child:
        deadline = time.monotonic() + timeout
        try:
            while True:
                pid, status, usage = os.wait4(child.pid, os.WNOHANG)
                if pid:
                    child.returncode = os.waitstatus_to_exitcode(status)
                    break
                if time.monotonic() >= deadline:
                    raise subprocess.TimeoutExpired(args, timeout)
                time.sleep(0.1)
        except BaseException:
            try:
                os.killpg(child.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            child.wait()
            raise
        if child.returncode:
            raise subprocess.CalledProcessError(child.returncode, args)
        # Darwin reports bytes; Linux reports KiB. Never equate RSS with VAS.
        if platform.system() not in ("Darwin", "Linux"):
            raise ValueError("CPU memory accounting unavailable on this host.")
        peak = usage.ru_maxrss * (1 if platform.system() == "Darwin" else 1024)
        if not 0 < peak <= CPU_CAP_BYTES:
            raise ValueError("CPU worker peak RSS exceeded the admission ceiling.")
        return dict(peakRSSBytes=peak, addressSpaceCeilingBytes=CPU_CAP_BYTES)


def verify_cpu_limit():
    """Check actual inherited limits and reject an oversized virtual mapping.

    No pages of the oversized mapping are touched. Big Sur must pass this
    check itself; a Linux observation cannot establish Mac enforcement.
    """
    code = """import mmap, resource, json
soft, hard = resource.getrlimit(resource.RLIMIT_AS)
blocked = False
try:
    mapping = mmap.mmap(-1, 5120 * 1024**2 + 4096)
except (OSError, MemoryError, OverflowError):
    blocked = True
else:
    mapping.close()
print(json.dumps(dict(softBytes=soft, hardBytes=hard, oversizedMappingRejected=blocked)))
"""
    output = subprocess.check_output(bounded_cpu_command([sys.executable, "-I", "-c", code]),
                                     timeout=15, stderr=subprocess.DEVNULL)
    result = json.loads(output)
    if not (0 < result["softBytes"] <= result["hardBytes"] <= CPU_CAP_BYTES
            and result["oversizedMappingRejected"] is True):
        raise ValueError("This host has not demonstrated the 5120 MiB address-space limit.")
    return result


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


def generate(req, root=None, *, recipe=False, _cinematic_probe=False, _diagnostics=None, _measurement=None, _production_lease=None):
    if not isinstance(req, dict) or set(req) - {
        "prompt",
        "seed",
        "steps",
        "size",
        "reference",
        "finish",
        "redraw",
        "provider",
    }:
        raise ValueError("Invalid local generation request.")
    provider = req.get("provider", "sd15")
    if provider not in ("sd15", "dreamshaper8-fp16") or (recipe and provider != "sd15"):
        raise ValueError("Unsupported local image provider.")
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
    finish = req.get("finish", "plain")
    if finish not in ("plain", "shelly", "wdd-full", "wdd-detail") or (finish != "plain" and not ref):
        raise ValueError("The illustrated portrait needs a reference image.")
    if (finish == "wdd-full" and size != "512x768") or (finish == "wdd-detail" and size != "512x512"):
        raise ValueError("Use the full-body or detail canvas assigned to this production pass.")
    redraw = req.get("redraw", 46 if finish == "shelly" else 55)
    if type(redraw) != int or not 25 <= redraw <= 75 or ("redraw" in req and not ref):
        raise ValueError("Reference redraw must be between 25 and 75 percent.")
    if finish == "wdd-detail" and redraw > 40:
        raise ValueError("Detail refinement must retain at least 60 percent of the draft.")
    if finish == "shelly":
        prompt = (
            "polished stylized 3D animated movie character portrait, "
            + prompt.strip()[:240]
            + ", expressive luminous eyes, sculpted glossy hair, softly shaded skin, "
            "rounded stylized proportions, rich warm color, gold rim lighting, detailed illustration"
        )
    elif finish == "wdd-full":
        prompt = (
            "one polished full-length stylized cinematic character, head to shoes in frame, "
            "upright front three-quarter view, arms separated from waist, hands and feet visible, "
            "plain solid contrasting background, "
            + prompt.strip()[:550]
            + ", specific source identity and complexion, expressive eyes with catchlights, dimensional skin, "
            "sculpted strand-group hair, richly detailed textiles, refined jewelry, natural hands, "
            "proportional stylized anatomy, warm key light and golden rim, high-end dimensional illustration"
        )
    elif finish == "wdd-detail":
        prompt = (
            "retain composition, framing, silhouette and identity of this illustrated detail, "
            + prompt.strip()[:550]
            + ", improve coherent fine texture, realistic material response, clean stylized edges, no new objects"
        )
    if not LOCK.acquire(False):
        raise ValueError("An image is already rendering. Try again when it finishes.")
    lease = None
    try:
        # The existing image_studio recipe drain already owns the same lease.
        if not recipe and _production_lease is None:
            from film.managed import acquire_production
            lease = acquire_production()
        if provider == "dreamshaper8-fp16":
            from film import cinematic_pack
            config, cli, model_args = cinematic_pack.runtime(root, probe=_cinematic_probe)
        else:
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
            model_args = ["--model", str(model)]
        w, h = SIZES[size]
        threads = min(4 if platform.system() == "Darwin" else 8, os.cpu_count() or 2) if provider == "dreamshaper8-fp16" else 2
        with tempfile.TemporaryDirectory(prefix="lii-") as folder:
            work = Path(folder)
            output = work / "result.png"
            (work / "brief.txt").write_text(prompt.strip(), encoding="utf8")
            args = [
                str(cli),
                *model_args,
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
                str(threads),
                "--output",
                output.name,
            ]
            if provider == "dreamshaper8-fp16":
                if max(w,h)>512:
                    args.append("--vae-tiling")
                args.extend(["--sampling-method","euler_a","--scheduler","discrete","--rng","cpu","--cfg-scale","7"])
            if recipe:
                args.extend(["--sampling-method","euler_a","--scheduler","discrete","--rng","cpu","--cfg-scale","7"])
            if ref is not None:
                source = work / "source.png"
                source.write_bytes(base64.b64decode(ref[len(PREFIX) :], validate=True))
                verify_png(source, (w, h))
                args.extend(
                    [
                        "--init-img",
                        source.name,
                        "--strength",
                        str(redraw / 100),
                    ]
                )
                if finish in ("shelly","wdd-full","wdd-detail"):
                    args.extend(
                        [
                            "--negative-prompt",
                            "clay, plastic, blurry, text, watermark, distorted eyes, extra fingers, extra limbs, duplicate person, cropped head, cropped feet"
                            + (", headshot, closeup, portrait crop, poster, magazine cover, title, lettering, collage, held objects" if finish == "wdd-full" else ""),
                        ]
                    )
            if provider == "dreamshaper8-fp16" and not ref:
                args.extend(["--negative-prompt", "blurry, text, watermark, distorted eyes, extra fingers, extra limbs, duplicate person, cropped head, cropped feet, collage"])
            # Recipe leases use the existing 2400-second TTL; do not outlive it.
            timeout = 1800 if recipe else generation_timeout()
            # Fail closed on hosts that do not demonstrate an enforceable cap.
            verify_cpu_limit()
            try:
                with (Path(_diagnostics).open("ab") if _diagnostics else nullcontext(subprocess.DEVNULL)) as log:
                    measurement = run_bounded(
                        args,
                        cwd=work,
                        env={
                            "HOME": folder,
                            "TMPDIR": folder,
                            "PATH": "/usr/bin:/bin",
                            "OMP_NUM_THREADS": str(threads),
                        },
                        lease=lease if lease is not None else _production_lease,
                        stdout=log,
                        stderr=log,
                        timeout=timeout,
                    )
            except subprocess.TimeoutExpired:
                raise ValueError(
                    f"Local render exceeded {timeout // 60} minutes. Reduce size or steps."
                ) from None
            except (OSError, subprocess.CalledProcessError):
                raise ValueError(
                    "Native inference failed. Check model compatibility and available RAM."
                ) from None
            data = clean_png(output, (w, h))
            if _measurement is not None:
                _measurement.update(measurement)
            receipt = dict(
                schema="lii.preview/1",
                engine=config["engine"],
                model=config["model"],
                size=size,
                steps=steps,
                seed=seed,
                finish=finish,
                redraw=redraw if ref else None,
                mode="img2img" if ref else "txt2img",
                sha256=hashlib.sha256(data).hexdigest(),
                referenceSHA256=hashlib.sha256(source.read_bytes()).hexdigest() if ref else None,
            )
            if provider != "sd15":
                receipt["provider"] = provider
                receipt["weightType"] = "q8_0"
                receipt["threads"] = threads
                receipt["hubRevision"] = config["hubRevision"]
            return dict(art=PREFIX + base64.b64encode(data).decode(), receipt=receipt)
    finally:
        if lease is not None:
            lease.close()
        LOCK.release()


def correct_portrait(request):
    """Measure aligned source and render inside Studio. No client scores or LOM writes."""
    import sys

    if (
        not isinstance(request, dict)
        or set(request) != {"reference", "candidate", "consent"}
        or request["consent"] != "local-review-once"
    ):
        raise ValueError("Local portrait review requires a reference and a preview.")
    with tempfile.TemporaryDirectory(prefix="lii-review-") as directory:
        work = Path(directory)
        for key in ("reference", "candidate"):
            value = request[key]
            if (
                not isinstance(value, str)
                or not value.startswith(PREFIX)
                or len(value) > 3100000
            ):
                raise ValueError("Expected local PNG previews.")
            path = work / (key + ".png")
            path.write_bytes(base64.b64decode(value[len(PREFIX) :], validate=True))
            if key == "reference":
                size = verify_png(path)
                if size not in SIZES.values():
                    raise ValueError("Unsupported review dimensions.")
            else:
                verify_png(path, size)
        worker = Path(__file__).with_name("lii_correct.py").resolve()
        managed = ROOT.parent / "film-managed/current/bin/python"
        for python in dict.fromkeys([sys.executable, str(managed)]):
            try:
                result = subprocess.run(
                    [python, str(worker), str(work)],
                    cwd=work,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.DEVNULL,
                    timeout=60,
                    check=True,
                )
                break
            except (subprocess.SubprocessError, OSError):
                continue
        else:
            raise ValueError(
                "Portrait review needs the verified film Python with NumPy, Pillow and SciPy."
            )
        data = clean_png(work / "corrected.png", size)
        return dict(
            art=PREFIX + base64.b64encode(data).decode(),
            evaluation=json.loads(result.stdout),
            sha256=hashlib.sha256(data).hexdigest(),
        )
