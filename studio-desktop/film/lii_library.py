"""Pinned CPU model catalog. Hub discovery never authorizes executable code."""

import base64, json, os, platform, shutil, subprocess, sys, tempfile, time, threading
from pathlib import Path
from film import lii, lii_setup
from film.lii_v1.lii.core import need

HERE = Path(__file__).resolve().parent
ROOT = lii.ROOT
CATALOG = {
    "fast": (
        "LCM · SD 1.5",
        "latent-consistency/lcm-lora-sdv1-5",
        "cf2fced511dbe7e26c8d1d397e728fbab875db4b",
        "pytorch_lora_weights.safetensors",
        "fast.safetensors",
        "8f90d840e075ff588a58e22c6586e2ae9a6f7922996ee6649a7f01072333afe4",
        134621556,
        "OpenRAIL++",
    ),
    "motion": (
        "RIFE 4.9",
        "edgetools/rife",
        "321b593c5f36c26f5b08fa2838dcf5eece382fa0",
        "rife49.onnx",
        "rife.onnx",
        "76e4cef9ab42fa7dd4e8f6e4aba47462051e3faa969e4bca6479784fbab0ac6f",
        21458882,
        "MIT",
    ),
}
LOCK = threading.Lock()
BUSY = set()
STATUS = {}


def memory():
    if platform.system() == "Darwin":
        return int(subprocess.check_output(["/usr/sbin/sysctl", "-n", "hw.memsize"]))
    return os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES")


def fingerprint(key):
    return [
        platform.platform(),
        lii.digest(Path(__file__)),
        lii.digest(HERE / "lii_media.py"),
        CATALOG[key][5],
        lii.digest(ROOT / "current/sd-cli") if key == "fast" else "1.19.2",
    ]


def ready(key):
    try:
        evidence = json.loads((ROOT / (key + ".json")).read_text())
        return (
            evidence["system"] == fingerprint(key)
            and 0 <= time.time() - evidence["time"] < 2592000
            and lii.digest(ROOT / CATALOG[key][4]) == CATALOG[key][5]
            and (key != "motion" or (ROOT / "depth-python/onnxruntime").is_dir())
        )
    except (OSError, KeyError, ValueError, TypeError):
        return False


def fetch(key, path):
    _, repo, rev, name, _, digest, size, _ = CATALOG[key]
    need(
        shutil.disk_usage(ROOT).free > size + 256 * 1024**2,
        "LII_RESOURCE",
        "Insufficient disk space",
    )
    subprocess.run(
        [
            "curl",
            "-q",
            "-fsSL",
            "--proto",
            "=https",
            "--proto-redir",
            "=https",
            "--max-time",
            "600",
            "--max-filesize",
            str(size),
            "--retry",
            "2",
            "-o",
            str(path),
            f"https://huggingface.co/{repo}/resolve/{rev}/{name}",
        ],
        check=True,
    )
    need(
        path.stat().st_size == size and lii.digest(path) == digest,
        "LII_INTEGRITY",
        "Model digest mismatch",
    )


def discover():
    # Public metadata only. No project identifiers, prompts or credentials.
    results = []
    for task in ("text-to-image", "image-to-video", "text-to-video"):
        try:
            raw = subprocess.check_output(
                [
                    "curl",
                    "-q",
                    "-fsS",
                    "--max-time",
                    "10",
                    "--max-filesize",
                    "1000000",
                    f"https://huggingface.co/api/models?filter={task}&sort=downloads&limit=15",
                ],
                timeout=12,
            )
            for item in json.loads(raw):
                license = next(
                    (t[8:] for t in item.get("tags", []) if t.startswith("license:")),
                    None,
                )
                if (
                    not item.get("gated")
                    and not item.get("private", True)
                    and license
                    in ("mit", "apache-2.0", "openrail++", "creativeml-openrail-m")
                ):
                    results.append(
                        dict(
                            task=task,
                            repo=item["id"][:140],
                            license=license,
                            access="unconfirmed" if "gated" not in item else "public",
                        )
                    )
        except (
            OSError,
            subprocess.SubprocessError,
            ValueError,
            TypeError,
            KeyError,
            AttributeError,
        ):
            continue
    return results


def worker(folder, mode):
    py = ROOT.parent / "film-managed/current/bin/python"
    subprocess.run(
        [
            str(py) if py.is_file() else sys.executable,
            str(HERE / "lii_media.py"),
            str(folder),
            mode,
        ],
        check=True,
        timeout=300,
        stderr=subprocess.DEVNULL,
    )


def fast(folder, prompt, seed, w, h, steps, adapter):
    need(
        lii.digest(adapter) == CATALOG["fast"][5]
        and not any(c in prompt for c in "<>\0")
        and 0 < len(prompt) <= 1200,
        "LII_INPUT",
        "Check prompt and adapter",
    )
    with lii.LOCK, tempfile.TemporaryDirectory() as tmp:
        d = Path(tmp)
        (d / "fast.safetensors").symlink_to(adapter.resolve())
        (d / "brief.txt").write_text(prompt + " <lora:fast:1.0>")
        log = subprocess.run(
            [
                str(folder / "sd-cli"),
                "--model",
                str(folder / "model.safetensors"),
                "--lora-model-dir",
                tmp,
                "--prompt-file",
                "brief.txt",
                "--width",
                str(w),
                "--height",
                str(h),
                "--threads",
                "2",
                "--steps",
                str(steps),
                "--seed",
                str(seed),
                "--sampling-method",
                "lcm",
                "--scheduler",
                "lcm",
                "--rng",
                "cpu",
                "--cfg-scale",
                "1",
                "-o",
                "out.png",
            ],
            cwd=d,
            env=dict(PATH="/usr/bin:/bin", HOME=tmp, TMPDIR=tmp),
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            timeout=1800,
            check=True,
        )
        need(
            b"834 / 834" in log.stdout,
            "LII_NO_EVIDENCE",
            "Adapter application unconfirmed",
        )
        return lii.clean_png(d / "out.png", (w, h))


def install(key):
    if ready(key) and key != "motion":
        return
    target = ROOT / CATALOG[key][4]
    with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
        d = Path(tmp)
        candidate = d / target.name
        if target.exists() and lii.digest(target) == CATALOG[key][5]:
            candidate.symlink_to(target)
        else:
            fetch(key, candidate)
        started = time.monotonic()
        if key == "motion":
            worker(d, "probe")
        else:
            fast(
                (ROOT / "current").resolve(),
                "a ceramic bowl in daylight",
                42,
                256,
                320,
                4,
                candidate,
            )
        if not candidate.is_symlink():
            os.replace(candidate, target)
        record = d / "probe.json"
        record.write_text(
            json.dumps(
                dict(
                    system=fingerprint(key),
                    time=time.time(),
                    seconds=time.monotonic() - started,
                )
            )
        )
        os.replace(record, ROOT / (key + ".json"))


def sync(project):
    from film import image_studio as studio
    from contextlib import closing

    state = {}
    STATUS[project] = state
    ROOT.mkdir(parents=True, exist_ok=True, mode=0o700)

    def check(key, func):
        state[key] = "Checking"
        try:
            func()
            state[key] = "Verified"
        except Exception as exc:
            state[key] = "Unavailable · " + getattr(exc, "code", type(exc).__name__)

    def base():
        need(memory() >= 7 * 1024**3, "LII_RESOURCE", "Low memory")
        runtime = ROOT / "current"
        if not (runtime / "install.json").exists():
            need(
                shutil.disk_usage(ROOT).free > 7 * 1024**3,
                "LII_RESOURCE",
                "Insufficient space",
            )
        else:
            studio.runtime()
        log = runtime / "probe.json"
        lii_setup.ensure(
            ROOT, strict=log.exists() and time.time() - log.stat().st_mtime >= 2592000
        )
        with closing(studio.open_project(project)) as db:
            pin = studio.current(db, project)
            if (
                pin
                and db.execute(
                    "SELECT 1 FROM lii_activation WHERE tenant=? AND state='quarantined'",
                    (project,),
                ).fetchone()
            ):
                raise ValueError("Quarantine")
            if (
                pin
                and not db.execute(
                    "SELECT 1 FROM lii_activation WHERE tenant=? AND state='active' AND set_rev=?",
                    (project, pin["revision"]),
                ).fetchone()
            ):
                raise ValueError("Respect rollback")
            studio.register(db, project)

    def depth():
        try:
            from film.lii_v1.lii.core import png_write

            image = png_write(
                96, 96, [(x * 2, y * 2, 128, 255) for y in range(96) for x in range(96)]
            )
            if not (ROOT / "depth-python/onnxruntime-1.19.2.dist-info").exists():
                raise ValueError()
            studio.pixels(image, dict(kind="depth"))
        except Exception:
            subprocess.run(
                ["bash", str(HERE / "install-depth.sh")], check=True, timeout=900
            )
            studio.pixels(image, dict(kind="depth"))

    with studio.WORK:
        check("sd15", base)
        check("depth", depth)
        if state["depth"] == "Verified":
            check("motion", lambda: install("motion"))
        else:
            state["motion"] = "Check ONNX runtime"
        if state["sd15"] == "Verified":
            check("fast", lambda: install("fast"))
        else:
            state["fast"] = "Check SD 1.5"
    state["discovery"] = "Searching public metadata"
    state["candidates"] = discover()
    state["discovery"] = (
        "Review only" if state["candidates"] else "No eligible online results"
    )


def launch(p):
    def work():
        try:
            sync(p)
        finally:
            with LOCK:
                BUSY.discard(p)

    with LOCK:
        if p not in BUSY:
            BUSY.add(p)
            threading.Thread(target=work, daemon=True).start()


def status(p):
    with LOCK:
        running = p in BUSY
        state = STATUS.get(p, {}).copy()
    if not running:
        for key in CATALOG:
            if ready(key):
                state[key] = "Verified"
            elif state.get(key) == "Verified":
                state[key] = "Recheck"
    return dict(
        running=running,
        ram=round(memory() / 1024**3, 1),
        states=state,
        cpu=platform.machine(),
    )


def media(s, b):
    from film import image_studio as studio
    from film.lii_v1.lii import store
    from uuid import uuid4

    name = b["operation"]
    db, p = s.db, s.p
    pin = b["pin"]
    s.visible(pin)
    art = s.rec(pin, "artwork")
    db.execute(
        "CREATE TABLE IF NOT EXISTS lii_color_examples(project TEXT,digest TEXT,stats TEXT,PRIMARY KEY(project,digest))"
    )
    with tempfile.TemporaryDirectory() as tmp:
        d = Path(tmp)
        (d / "a.png").write_bytes(s.blob(art["blob"]))
        if name == "library.clip":
            need(ready("motion"), "LII_NO_EVIDENCE", "Verify RIFE first")
            other = b["end"]
            s.visible(other)
            end = s.rec(other, "artwork")
            need(art["blob"] != end["blob"], "LII_INPUT", "Choose two distinct frames")
            (d / "b.png").write_bytes(s.blob(end["blob"]))
            (d / "rife.onnx").symlink_to(ROOT / "rife.onnx")
            worker(d, "clip")
            ff = shutil.which("ffmpeg") or "/usr/local/bin/ffmpeg"
            subprocess.run(
                [
                    ff,
                    "-nostdin",
                    "-v",
                    "error",
                    "-framerate",
                    "24",
                    "-i",
                    "%02d.png",
                    "-c:v",
                    "libx264",
                    "-pix_fmt",
                    "yuv420p",
                    "-movflags",
                    "+faststart",
                    "clip.mp4",
                ],
                cwd=d,
                check=True,
                timeout=90,
            )
            s.visible(pin)
            s.visible(other)
            return dict(
                video="data:video/mp4;base64,"
                + base64.b64encode((d / "clip.mp4").read_bytes()).decode()
            )
        if name in ("library.learn", "library.forget"):
            need(
                b.get("mode") == "manual"
                and b.get("confirmed") is True
                and b.get("consent") == "lightek-owned-color",
                "LII_PERMISSION",
                "Explicit Lightek approval required",
            )
            need(
                not s.references_in([pin]) and art["origin"] == "local_generation",
                "LII_PRIVATE",
                "Use an original project generation without private references",
            )
            if name == "library.learn":
                worker(d, "learn")
                db.execute(
                    "INSERT OR IGNORE INTO lii_color_examples VALUES(?,?,?)",
                    (p, art["blob"], (d / "stats.json").read_text()),
                )
            else:
                db.execute(
                    "DELETE FROM lii_color_examples WHERE project=? AND digest=?",
                    (p, art["blob"]),
                )
            return dict(
                examples=db.execute(
                    "SELECT count(*) FROM lii_color_examples WHERE project=?", (p,)
                ).fetchone()[0]
            )
        samples = [
            json.loads(x[0])
            for x in db.execute(
                "SELECT stats FROM lii_color_examples WHERE project=?", (p,)
            )
        ]
        need(samples, "LII_INPUT", "Approve a Lightek example first")
        (d / "stats.json").write_text(json.dumps(samples))
        worker(d, "grade")
        with store.tx(db):
            s.visible(pin)
            digest = store.put_blob(db, p, (d / "grade.png").read_bytes(), private=True)
            return dict(
                record=store.commit_record(
                    db,
                    p,
                    p,
                    "lii:artwork/" + uuid4().hex,
                    "artwork",
                    dict(art, blob=digest, origin="local_grade", examples=len(samples)),
                    0,
                    [("derived_from", pin)],
                    studio.now(),
                )
            )
