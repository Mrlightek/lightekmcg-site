"""Pinned local cinematic image provider. Installation is separate from inference.

A model card, a file on disk, or a successful download never implies readiness.
Only two real PNG probes on the selected CPU runtime make the pack active.
"""
import argparse
import fcntl
import hashlib
import json
import os
import platform
import shutil
import threading
import time
import urllib.request
from pathlib import Path

from film import lii, lii_setup

ROOT = lii.ROOT.parent / "cinematic-v1"
ID = "dreamshaper8-fp16"
REPO = "Lykon/dreamshaper-8"
REVISION = "a7e52b98680b1ba8ff7bce97c7f9f2e2e5337917"
LICENSE = "https://huggingface.co/Lykon/dreamshaper-8/blob/" + REVISION + "/README.md"
# Official publisher's FP16 Diffusers components. Local file names follow
# the pinned sd.cpp Diffusers directory loader (not the Hub's variant names).
FILES = (
    ("unet/diffusion_pytorch_model.fp16.safetensors", "unet/diffusion_pytorch_model.safetensors", 1719125304, "ac0a7f112b9485d3e0c492fad89891ba82c60d7b09653bf5083b5a2b592828f3"),
    ("text_encoder/model.fp16.safetensors", "text_encoder/model.safetensors", 246144152, "fda1f312e49f667179f53878e6ac717d8f37d6119cc5adb76fba88895b94d0a7"),
    ("vae/diffusion_pytorch_model.fp16.safetensors", "vae/diffusion_pytorch_model.safetensors", 167335342, "ff38c7ec66a4ae76f466a3ade876522bff4fea8add1981cc433f518666cea33d"),
)
MODEL = hashlib.sha256(json.dumps(FILES, separators=(",", ":")).encode()).hexdigest()
ASSETS = (
    {"id": "female-benchmark-v1", "path": "illustrated-female-v1/manifest.json", "kind": "illustrated parts", "workflow": "Character Creator"},
    {"id": "stylized_chibi_v1", "path": "wardrobe-body-v1/manifest.json", "kind": "rigged 3D wardrobe fitting form", "workflow": "3D Wardrobe Studio"},
    {"id": "photo-template-preset", "path": "photo-template-preset.json", "kind": "material swatches and morph preset", "workflow": "Photo to Template"},
)
# These are explicitly candidates, not selectable providers. Each requires a
# pinned license/weights, loader, functional probe and artistic review.
CANDIDATES = ("IP-Adapter Plus Face", "ControlNet pose", "quantized SDXL", "segmentation", "super-resolution", "licensed PBR and authored 3D assets")
MUTEX = threading.Lock()
STATE = {"phase": "idle", "message": ""}


def _verified(path, size, digest):
    return path.is_file() and not path.is_symlink() and path.stat().st_size == size and lii.digest(path) == digest


def _read(path):
    return json.loads(path.read_text())


def _write(path, data):
    temp = path.with_name(path.name + ".new")
    temp.write_text(json.dumps(data, indent=2) + "\n")
    os.replace(temp, path)


def adapter_digest():
    return hashlib.sha256((Path(__file__).read_bytes() + Path(lii.__file__).read_bytes())).hexdigest()


def _configuration(folder, *, probe=False, full=True):
    folder = Path(folder)
    try:
        cfg = _read(folder / "install.json")
        cli = folder / "sd-cli"
        if (cfg["model"] != MODEL or cfg["revision"] != lii_setup.REVISION
                or cfg["hubRevision"] != REVISION or not cli.is_file()
                or not os.access(cli, os.X_OK) or (full and lii.digest(cli) != cfg["engine"])):
            raise ValueError("Invalid cinematic runtime")
        libraries = cfg.get("libraries", {})
        if not isinstance(libraries, dict) or any(
            Path(name).name != name or not (".so" in name or name.endswith(".dylib"))
            or not (folder / name).is_file()
            or (full and lii.digest(folder / name) != sha)
            for name, sha in libraries.items()
        ):
            raise ValueError("Cinematic runtime library changed")
        for _, rel, size, sha in FILES:
            target = folder / "model" / rel
            if not target.is_file() or target.stat().st_size != size or (full and not _verified(target, size, sha)):
                raise ValueError("Cinematic model component changed: " + rel)
        if not probe:
            rec = _read(folder / "probe.json")
            a, b = rec["receipts"]
            if (rec["adapter"] != adapter_digest() or rec["platform"] != platform.platform()
                    or a["mode"] != "txt2img" or b["mode"] != "img2img" or a["sha256"] == b["sha256"]
                    or any(r["engine"] != cfg["engine"] or r["model"] != MODEL or r["provider"] != ID for r in (a, b))):
                raise ValueError("Cinematic inference evidence is stale")
        return cfg, cli, ["--model", str(folder / "model"), "--backend", "cpu", "--type", "q8_0", "--mmap"]
    except (OSError, KeyError, TypeError, ValueError) as exc:
        raise ValueError("Cinematic pack not verified. Install/reverify locally; no fallback. " + str(exc)) from None


def runtime(folder=None, *, probe=False):
    return _configuration(Path(folder or ROOT / "current").resolve(), probe=probe)


def assets_status(root=None):
    root = Path(root or Path(__file__).resolve().parents[1] / "web/assets/production")
    return [dict(a, present=(root / a["path"]).is_file()) for a in ASSETS]


def status(root=None):
    root = Path(root or ROOT)
    try:
        cfg, _, _ = _configuration((root / "current").resolve(), full=False)
        active = True
        engine = cfg["engine"]
    except ValueError:
        active, engine = False, None
    return dict(id=ID, repository=REPO, revision=REVISION, license=LICENSE,
                licenseName="CreativeML OpenRAIL-M", downloadBytes=sum(x[2] for x in FILES),
                ready=active, engine=engine, assets=assets_status(), candidates=list(CANDIDATES),
                state=STATE.copy())


def _set(phase, message):
    STATE.update(phase=phase, message=message)


def _download(url, target, size, sha):
    target.parent.mkdir(parents=True, exist_ok=True)
    if _verified(target, size, sha):
        return
    if target.exists():
        target.unlink()
    partial = target.with_suffix(".part")
    # Deliberately restart a damaged/incomplete transfer, never activate it.
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Lightek-Studio-cinematic/1"})
        with urllib.request.urlopen(req, timeout=90) as response, partial.open("wb") as out:
            n = 0
            while True:
                data = response.read(1024 * 1024)
                if not data:
                    break
                n += len(data)
                if n > size:
                    raise ValueError("Download exceeded pinned size")
                out.write(data)
                _set("downloading", f"{target.name}: {n // 1048576}/{size // 1048576} MiB")
        if not _verified(partial, size, sha):
            raise ValueError("Model SHA-256 or length mismatch: " + target.name)
        os.replace(partial, target)
    finally:
        partial.unlink(missing_ok=True)


def _engine():
    folder = (lii.ROOT / "current").resolve()
    try:
        cfg = _read(folder / "install.json")
        cli = folder / "sd-cli"
        if cfg["revision"] == lii_setup.REVISION and os.access(cli, os.X_OK) and lii.digest(cli) == cfg["engine"]:
            return cli
    except (OSError, KeyError, ValueError):
        pass
    _set("prerequisite", "Installing verified local LII CPU engine")
    lii_setup.ensure(lii.ROOT, strict=True)
    return _engine()


def install(*, root=None, engine=None, cache=None, accepted=False, diagnostics=None):
    """Synchronous installer. engine/cache overrides are CLI developer-only;
    all normal UI installs reuse the pinned LII runtime and Hub source."""
    if accepted is not True:
        raise ValueError("Review and accept DreamShaper's model terms before downloading")
    root = Path(root or ROOT).resolve()
    root.mkdir(parents=True, exist_ok=True, mode=0o700)
    weight_root = Path(cache or root / "weights").resolve()
    weight_root.mkdir(parents=True, exist_ok=True, mode=0o700)
    with (root / "install.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        try:
            original = Path(engine).resolve() if engine else _engine()
            engine_sha = lii.digest(original)
            candidate = root / ("runtime-" + engine_sha[:16] + "-" + adapter_digest()[:12])
            candidate.mkdir(mode=0o700, exist_ok=True)
            if not (candidate / "sd-cli").exists():
                shutil.copy2(original, candidate / "sd-cli")
            if lii.digest(candidate / "sd-cli") != engine_sha:
                raise ValueError("Engine bytes changed")
            libraries = {}
            # Upstream Linux release binaries have rpath-relative shared
            # libraries. The normal Mac source build is statically linked.
            if engine:
                for lib in sorted(original.parent.iterdir()):
                    if lib.is_file() and (".so" in lib.name or lib.name.endswith(".dylib")):
                        sha = lii.digest(lib)
                        dst = candidate / lib.name
                        if not dst.is_file() or lii.digest(dst) != sha:
                            shutil.copy2(lib, dst)
                        libraries[lib.name] = sha
            missing = sum(size for _, rel, size, sha in FILES if not _verified(weight_root / rel, size, sha))
            if shutil.disk_usage(weight_root).free < missing + 512 * 1024**2:
                raise ValueError("Insufficient disk space for cinematic model and working files")
            for remote, rel, size, sha in FILES:
                src = weight_root / rel
                _download(f"https://huggingface.co/{REPO}/resolve/{REVISION}/{remote}", src, size, sha)
                dst = candidate / "model" / rel
                dst.parent.mkdir(parents=True, exist_ok=True)
                if not _verified(dst, size, sha):
                    dst.unlink(missing_ok=True)
                    try:
                        os.link(src, dst)
                    except OSError:
                        shutil.copy2(src, dst)
            _write(candidate / "install.json", dict(engine=engine_sha, model=MODEL, revision=lii_setup.REVISION, hubRevision=REVISION, libraries=libraries))
            _set("probing", "Rendering text and reference previews on CPU")
            req = dict(provider=ID, prompt="a blue ceramic bowl on a plain gray table", size="256x320", steps=4, seed=42)
            a = lii.generate(req, candidate, _cinematic_probe=True, _diagnostics=diagnostics)
            b = lii.generate(dict(req, reference=a["art"], redraw=60), candidate, _cinematic_probe=True, _diagnostics=diagnostics)
            receipts = [a["receipt"], b["receipt"]]
            if receipts[0]["sha256"] == receipts[1]["sha256"]:
                raise ValueError("Cinematic probe returned the same image twice")
            _write(candidate / "probe.json", dict(adapter=adapter_digest(), platform=platform.platform(), receipts=receipts, verifiedAt=int(time.time())))
            _configuration(candidate)
            link = root / "current.new"
            link.unlink(missing_ok=True)
            link.symlink_to(candidate)
            os.replace(link, root / "current")
            _set("ready", "DreamShaper text and reference image probes passed; visual quality requires review")
            return status(root)
        except Exception as exc:
            _set("failed", str(exc)[:350])
            raise


def _worker():
    try:
        install(accepted=True)
    except Exception:
        pass
    finally:
        MUTEX.release()


def act(request):
    if not isinstance(request, dict):
        raise ValueError("Invalid cinematic pack request")
    if request == {"action": "status"}:
        return status()
    if request == {"action": "install", "acceptLicense": True}:
        if MUTEX.acquire(False):
            _set("starting", "Preparing pinned local model")
            threading.Thread(target=_worker, daemon=True).start()
        return status()
    raise ValueError("Choose pack status or explicitly accept model terms for installation")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--install", action="store_true")
    p.add_argument("--accept-license", action="store_true")
    p.add_argument("--engine", type=Path, help="Developer-provided pinned sd-cli binary")
    p.add_argument("--cache", type=Path, help="Verified local model cache")
    p.add_argument("--diagnostics", type=Path, help="Private native log for developer probes")
    args = p.parse_args()
    print(json.dumps(install(engine=args.engine, cache=args.cache, accepted=args.accept_license, diagnostics=args.diagnostics) if args.install else status(), indent=2))
