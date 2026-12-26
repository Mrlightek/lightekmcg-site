"""Local image generation. Only the installer has network operations."""

import base64
import errno
import hashlib
import json
import os
import platform
import re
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


def run_bounded(args, *, cwd, env, timeout, stdout, stderr, lease=None, native_guarded=False):
    """Run the existing CPU wrapper and measure *this* child's peak RSS.

    Inherit the production lock until the native process exits, even if the
    Studio parent dies. Timeout kills the process group before releasing it.
    """
    fds = () if lease is None else (lease.fileno(),)
    command = args if native_guarded else bounded_cpu_command(args)
    with subprocess.Popen(command, cwd=cwd, env=env,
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
        # Darwin reports bytes; Linux reports KiB. Never equate RSS with VAS.
        if platform.system() not in ("Darwin", "Linux"):
            raise ValueError("CPU memory accounting unavailable on this host.")
        peak = usage.ru_maxrss * (1 if platform.system() == "Darwin" else 1024)
        if not 0 < peak <= CPU_CAP_BYTES:
            raise CpuLimitError("BLOCKED_CPU_LIMIT: CPU worker RSS measurement unavailable or above the ceiling.")
        if child.returncode:
            error = subprocess.CalledProcessError(child.returncode, args)
            error.peakRSSBytes = peak
            raise error
        return dict(peakRSSBytes=peak, addressSpaceCeilingBytes=CPU_CAP_BYTES)


class CpuLimitError(ValueError):
    """A failure of the hard-cap proof, never eligible for inference retry."""
    code = "BLOCKED_CPU_LIMIT"


class NativeFailure(ValueError):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


CPU_PROFILES = ("standard", "low-memory")


def _limit_observation(reapply=False):
    # The same exec path as the provider, testing both anonymous mapping modes.
    # No pages of oversized mappings are touched. Reapplying inside a diagnostic
    # child is explanatory only: it cannot qualify a different native worker.
    code = """import mmap, resource, json, sys
if sys.argv[1] == "reapply":
    s,h=resource.getrlimit(resource.RLIMIT_AS)
    c=min([5120*1024**2]+[v for v in (s,h) if v>=0])
    resource.setrlimit(resource.RLIMIT_AS,(c,c))
soft,hard=resource.getrlimit(resource.RLIMIT_AS)
result=dict(softBytes=soft,hardBytes=hard)
for name,flags in (("shared",mmap.MAP_SHARED),("private",mmap.MAP_PRIVATE)):
    try:
        mapping=mmap.mmap(-1,5120*1024**2+4096,flags=flags|mmap.MAP_ANON,
                          prot=mmap.PROT_READ|mmap.PROT_WRITE)
    except (OSError,MemoryError,OverflowError) as exc:
        result[name+"MappingRejected"]=True
        result[name+"MappingErrno"]=getattr(exc,"errno",None)
    else:
        mapping.close()
        result[name+"MappingRejected"]=False
result["oversizedMappingRejected"]=result["sharedMappingRejected"] and result["privateMappingRejected"]
print(json.dumps(result))
"""
    # This is a fixed, non-private diagnostic; record wrapper/child errors
    # without capturing anything from an actual character request.
    try:
        output = subprocess.check_output(bounded_cpu_command(
            [sys.executable, "-I", "-c", code, "reapply" if reapply else "inherited"]),
            timeout=15, stderr=subprocess.STDOUT)
    except subprocess.CalledProcessError as exc:
        error = CpuLimitError("Bounded diagnostic child failed before reporting its limits.")
        error.observation = {"exitCode": exc.returncode,
                             "diagnosticTail": (exc.output or b"")[-2048:].decode("utf-8", "replace")}
        raise error from None
    return json.loads(output)


def _valid_limit(result):
    return (0 < result["softBytes"] <= result["hardBytes"] <= CPU_CAP_BYTES
            and result["oversizedMappingRejected"] is True
            and result["sharedMappingRejected"] is True
            and result["privateMappingRejected"] is True)


def native_guard_fingerprint():
    return digest(Path(__file__).with_name("lii_cpu_guard.h"))


def _native_limit(runtime):
    # The exact pinned executable, not a Python surrogate. The same guard
    # runs again on every inference invocation, with the same inherited cap.
    try:
        config = json.loads((runtime / "install.json").read_text())
        cli = runtime / "sd-cli"
        if config.get("cpuGuard") != native_guard_fingerprint() or digest(cli) != config["engine"]:
            raise ValueError("Native guard missing or changed")
        attempts = []
        for mode in ("default", "private"):
            env = {"PATH": "/usr/bin:/bin"}
            if mode == "private":
                env["DYLD_SHARED_REGION"] = "private"
            result = subprocess.run([str(cli), "--lightek-cpu-limit-proof"],
                                    capture_output=True, timeout=15, env=env, check=False)
            try:
                observation = json.loads(result.stdout)
            except (ValueError, TypeError):
                # Proof-only invocation, never private inference stderr.
                observation = {"diagnosticTail": result.stderr[-2048:].decode("utf-8", "replace")}
            if not isinstance(observation, dict):
                observation = {}
            if (result.returncode == 0 and observation.get("method") == "native-entry-v1"
                    and _valid_limit(observation)):
                return dict(observation, launchMode=mode)
            attempts.append(dict(mode=mode, exitCode=result.returncode, native=observation))
            # Retry only the Darwin loader-sizing failure. Private cache
            # mapping is process-local and still needs the same native proof.
            size = observation.get("virtualSizeBytes")
            if not (platform.system() == "Darwin" and result.returncode == 86
                    and observation.get("limitPhase") == "set-address-space"
                    and observation.get("limitErrno") == errno.EINVAL
                    and isinstance(size, int) and size > CPU_CAP_BYTES):
                break
        details = {"attempts": attempts}
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError) as exc:
        details = {"failureClass": type(exc).__name__}
    print("LII native CPU limit diagnostic: " + json.dumps(details, sort_keys=True), file=sys.stderr, flush=True)
    error = CpuLimitError("BLOCKED_CPU_LIMIT: native sd-cli did not demonstrate the 5120 MiB hard cap. No inference was started.")
    error.observation = details
    raise error


def verify_cpu_limit(runtime=None):
    """Prove the inherited hard limit. Diagnostics never substitute for it."""
    if runtime is not None and platform.system() == "Darwin":
        return _native_limit(runtime)
    try:
        result = _limit_observation()
        if _valid_limit(result):
            return result
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError) as exc:
        details = getattr(exc, "observation", {"failureClass": type(exc).__name__})
        print("LII CPU limit diagnostic: " + json.dumps(details, sort_keys=True), file=sys.stderr, flush=True)
        error = CpuLimitError("BLOCKED_CPU_LIMIT: the bounded exec child could not report its limits. No inference was started.")
        error.observation = details
        raise error from None
    details = {"inherited": result}
    try:
        details["reappliedInDiagnosticChild"] = _limit_observation(reapply=True)
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError):
        details["reappliedInDiagnosticChild"] = "unavailable"
    print("LII CPU limit diagnostic: " + json.dumps(details, sort_keys=True), file=sys.stderr, flush=True)
    error = CpuLimitError("BLOCKED_CPU_LIMIT: this host has not demonstrated the 5120 MiB address-space limit. "
                          "The inherited hard limit must reject both oversized mappings. No inference was started.")
    error.observation = details
    raise error


def _synthetic_failure(path, offset):
    """Classify bounded synthetic stderr only, not a private render log."""
    if path is None:
        return "LII_WORKER_EXIT"
    try:
        with Path(path).open("rb") as stream:
            stream.seek(max(offset, os.fstat(stream.fileno()).st_size - 65536))
            tail = stream.read().decode("utf-8", "replace")
    except OSError:
        return "LII_WORKER_EXIT"
    # Explicit allocation failures, never an ordinary memory statistics line.
    if re.search(r"out of memory|cannot allocate memory|failed to allocate|allocation failed|std::bad_alloc|not enough memory|\bENOMEM\b", tail, re.I):
        return "LII_MEMORY_ALLOCATION_FAILED"
    return "LII_WORKER_EXIT"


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


def generate(req, root=None, *, recipe=False, _cinematic_probe=False, _diagnostics=None, _measurement=None, _production_lease=None, _cpu_profile="standard"):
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
    if _cpu_profile not in CPU_PROFILES or (_cpu_profile != "standard" and (provider != "sd15" or recipe)):
        raise ValueError("Unsupported local CPU execution profile.")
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
        if _cpu_profile == "low-memory":
            threads = 1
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
            if _cpu_profile == "low-memory":
                # Same canvas and diffusion steps; tile VAE decode, not the output.
                args.append("--vae-tiling")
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
            limit = verify_cpu_limit(runtime if provider == "sd15" else None)
            native_guarded = provider == "sd15" and limit.get("method") == "native-entry-v1"
            offset = Path(_diagnostics).stat().st_size if _diagnostics is not None and Path(_diagnostics).exists() else 0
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
                            **({"DYLD_SHARED_REGION": "private"} if native_guarded and limit.get("launchMode") == "private" else {}),
                        },
                        lease=lease if lease is not None else _production_lease,
                        native_guarded=native_guarded,
                        stdout=log,
                        stderr=log,
                        timeout=timeout,
                    )
            except subprocess.TimeoutExpired:
                raise NativeFailure("LII_TIMEOUT",
                    f"Local render exceeded {timeout // 60} minutes. No output was accepted."
                ) from None
            except subprocess.CalledProcessError as error:
                if provider == "sd15" and error.returncode == 86:
                    raise CpuLimitError("BLOCKED_CPU_LIMIT: native inference guard rejected the hard cap.") from None
                code = _synthetic_failure(_diagnostics, offset)
                if _diagnostics is not None:
                    print(f"LII synthetic worker: {code}; exit={error.returncode}; peakRSSBytes={getattr(error, 'peakRSSBytes', 'unavailable')}", flush=True)
                raise NativeFailure(code,
                    "Native inference failed. Check the local synthetic probe log."
                ) from None
            except OSError:
                raise NativeFailure("LII_WORKER_EXIT", "Native inference could not start.") from None
            data = clean_png(output, (w, h))
            if _measurement is not None:
                _measurement.update(measurement)
                _measurement["cpuProfile"] = _cpu_profile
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
