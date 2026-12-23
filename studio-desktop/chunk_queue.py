"""Persistent, serial Storyboard render jobs for the local Studio worker."""
import base64
import hashlib
import json
import math
import os
from pathlib import Path
import queue
import re
import shutil
from threading import Event, RLock, Thread
import time
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from uuid import uuid4

from blender_bridge_detector import PACKAGE, Readiness, detect, runtime_environment
from chunk_physics import physics_in_chunk, valid_physics
from chunk_quality import QUALITIES, output_size
from worker_process import Cancelled, RenderProcessError, run_process, stop_process

BACKENDS = ("headless_blender", "pluggable_ai_video")
ID = re.compile(r"[a-zA-Z0-9-]{1,64}\Z")
ASSET = re.compile(r"[a-zA-Z0-9_./-]{1,240}\Z")
MAX_VIDEO = 100_000_000


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


class VideoRenderBackend:
    def render_chunk(self, job, files, output, on_progress, cancelled):
        raise NotImplementedError

    def cancel_chunk(self, job_id):
        pass


def check_id(value):
    if not isinstance(value, str) or not ID.fullmatch(value):
        raise ValueError("Invalid project or chunk identifier.")
    return value


def checked_quality(value):
    if not isinstance(value, str) or value not in QUALITIES:
        raise ValueError("Choose Draft Preview or Final Render.")
    return value


def checked_path(value):
    if not isinstance(value, str) or not ASSET.fullmatch(value) or any(
        part in ("", ".", "..") for part in value.split("/")
    ):
        raise ValueError("Invalid render reference path.")
    return value


FX = {
    "shake_light", "shake_heavy", "bloom_dramatic", "particles_sparks", "particles_dust",
    "dof_focus", "speed_lines", "flash_hit", "grade_warm", "grade_cool"
}
OVERLAYS = {"speed_lines", "flash_hit", "grade_warm", "grade_cool"}
BEAT_FIELDS = {"x", "depth", "lift", "scale", "squash", "rotate", "zoom", "pan", "tilt"}


def valid_tween(job):
    def events(items, overlay_only=False):
        return isinstance(items, list) and len(items) <= 48 and all(
            isinstance(fx, dict) and fx.get("name") in (OVERLAYS if overlay_only else FX)
            and (overlay_only or fx.get("layer") == ("overlay" if fx["name"] in OVERLAYS else "blender"))
            and type(fx.get("at")) is int and (-1440 if overlay_only else 0) <= fx["at"] <= 1440
            and type(fx.get("frames")) is int and 1 <= fx["frames"] <= 1440 for fx in items)

    def beats(keys):
        return isinstance(keys, list) and len(keys) <= 200 and all(
            isinstance(beat, dict) and type(beat.get("frame")) is int and -1440 <= beat["frame"] <= 1440
            and beat.get("interpolation") in ("BEZIER", "LINEAR")
            and isinstance(beat.get("properties"), dict)
            and all(k in BEAT_FIELDS and type(v) in (int, float) and math.isfinite(v) and abs(v) <= 120
                    for k, v in beat["properties"].items()) for beat in keys)

    offset = job.get("startOffset", 0)
    if (type(offset) not in (int, float) or not 0 <= offset < 60
        or not events(job.get("effects", [])) or not events(job.get("overlays", []), True)):
        return False
    motion = job.get("motion")
    return motion is None or (
        isinstance(motion, dict) and type(motion.get("total")) is int and 1 <= motion["total"] <= 1440
        and isinstance(motion.get("cast"), list) and len(motion["cast"]) <= 24
        and all(isinstance(item, dict) and beats(item.get("keys")) for item in motion["cast"])
        and beats(motion.get("camera")))


class BlenderBackend(VideoRenderBackend):
    def __init__(self, binary, ffmpeg, physics_cache=None, physics_status=None, workflow=None, managed_addon=None):
        self.binary, self.ffmpeg = binary, ffmpeg
        self.physics_cache, self.physics_status = physics_cache, physics_status
        self.managed_addon = managed_addon
        self.render_threads = (workflow or {}).get("render_threads", 2)
        self.png_compression = (workflow or {}).get("png_compression", 3)

    def render_chunk(self, job, files, output, on_progress, cancelled):
        if not self.binary:
            raise ValueError("Set the Blender executable in the chunk queue.")
        folder = output.parent
        config = folder / "blender-job.json"

        script = Path(__file__).with_name("chunk_blender.py")

        def progress(line):
            if self.physics_status and line.startswith("LTK_PHYSICS "):
                fields = line.split()
                if len(fields) >= 2:
                    self.physics_status(fields[1], fields[2] if len(fields) > 2 else None)
            if line.startswith("LTK_PROGRESS "):
                try:
                    on_progress(float(line.split()[1]))
                except (ValueError, IndexError):
                    pass

        def render(engine):
            config.write_text(json.dumps({**job, "files": str(files), "frames": str(folder / "frame-"),
                                          "engine": engine, "renderThreads": self.render_threads,
                                          "pngCompression": self.png_compression, "physicsCache": str(self.physics_cache) if self.physics_cache else None}))
            command = [self.binary, "--background", "--factory-startup", "--threads", str(self.render_threads)]
            env = None
            if self.managed_addon:
                command.extend(["--disable-autoexec", "--addons", PACKAGE])
                env = runtime_environment()
                env.update(BLENDER_USER_SCRIPTS=str(self.managed_addon.parent.parent),
                           BLENDER_USER_CONFIG=str(folder / "blender-config"))
            command.extend(["--python-exit-code", "2", "--python", str(script), "--", str(config)])
            run_process(command, folder, cancelled, progress, timeout=900, env=env)

        engine = "cycles" if self.managed_addon or os.environ.get("LIGHTEK_BLENDER_ENGINE") == "cycles" else "eevee"
        try:
            render(engine)
        except RenderProcessError as error:
            graphics = ("egl", "gpu", "opengl", "graphics context", "vulkan", "blender_eevee", "failed to create a context")
            if engine != "eevee" or (error.status == 2 and not any(hint in str(error).lower() for hint in graphics)):
                raise
            for frame in folder.glob("frame-*.png"):
                frame.unlink()
            engine = "cycles"
            try:
                render(engine)
            except ValueError as fallback:
                raise ValueError("EEVEE graphics initialization failed. CPU fallback: " + str(fallback)) from fallback
        first = round(job.get("startOffset", 0)*24)+1
        run_process([self.ffmpeg, "-nostdin", "-loglevel", "error", "-y", "-framerate", "24",
                     "-start_number", str(first), "-i", str(folder / "frame-%04d.png"),
                     "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", str(output)],
                    folder, cancelled, timeout=180)
        return engine



class PluggableBackend(VideoRenderBackend):
    def __init__(self):
        self.command = os.environ.get("LIGHTEK_VIDEO_COMMAND", "")
        self.endpoint = os.environ.get("LIGHTEK_VIDEO_ENDPOINT", "")
        self.token = os.environ.get("LIGHTEK_VIDEO_TOKEN", "")

    def render_chunk(self, job, files, output, on_progress, cancelled):
        if self.command:
            binary = Path(self.command).expanduser().resolve()
            if not binary.is_file() or not os.access(binary, os.X_OK):
                raise ValueError("LIGHTEK_VIDEO_COMMAND must name an executable file.")
            args = json.loads(os.environ.get("LIGHTEK_VIDEO_ARGS", "[]"))
            if not isinstance(args, list) or not all(isinstance(value, str) for value in args):
                raise ValueError("LIGHTEK_VIDEO_ARGS must be a JSON string array.")
            spec = output.parent / "worker-job.json"
            spec.write_text(json.dumps({**job, "referenceDirectory": str(files)}))
            env = {key: value for key, value in os.environ.items() if key not in ("LIGHTEK_VIDEO_TOKEN", "LIGHTEK_VIDEO_ENDPOINT")}

            def progress(line):
                try:
                    item = json.loads(line)
                    if isinstance(item, dict) and "progress" in item:
                        on_progress(item["progress"])
                except ValueError:
                    pass

            run_process([str(binary), *args, str(spec), str(output)], output.parent, cancelled, progress, env=env)
            return
        if not self.endpoint:
            raise ValueError("Configure LIGHTEK_VIDEO_COMMAND or LIGHTEK_VIDEO_ENDPOINT before running AI video jobs.")
        payload = {**job, "assets": {name: base64.b64encode((files / name).read_bytes()).decode("ascii")
                                    for name in job["referencePaths"]}}
        if job.get("audio"):
            payload["audioBase64"] = base64.b64encode((files / job["audio"]).read_bytes()).decode("ascii")
        headers = self.headers(job["id"])
        headers["Content-Type"] = "application/json"
        headers["Accept"] = "video/mp4, application/x-ndjson"
        deadline = time.monotonic() + 3600
        try:
            with self.open_request(self.endpoint, headers, json.dumps(payload).encode()) as response:
                media = response.headers.get_content_type()
                if media in ("video/mp4", "application/octet-stream"):
                    size = 0
                    with output.open("wb") as file:
                        while True:
                            if cancelled.is_set():
                                raise Cancelled()
                            if time.monotonic() >= deadline:
                                raise ValueError("The remote worker exceeded its time limit.")
                            block = response.read(65536)
                            if not block:
                                break
                            size += len(block)
                            if size > MAX_VIDEO:
                                raise ValueError("The remote chunk exceeds the 100 MB limit.")
                            file.write(block)
                elif media in ("application/x-ndjson", "application/json"):
                    limit = MAX_VIDEO * 4 // 3 + 8192
                    records = (response.read(limit),) if media == "application/json" else iter(lambda: response.readline(limit), b"")
                    for line in records:
                        if len(line) >= limit:
                            raise ValueError("The remote response exceeds the chunk limit.")
                        if cancelled.is_set():
                            raise Cancelled()
                        if time.monotonic() >= deadline:
                            raise ValueError("The remote worker exceeded its time limit.")
                        item = json.loads(line)
                        if "progress" in item:
                            on_progress(item["progress"])
                        if "video" in item:
                            data = base64.b64decode(item["video"], validate=True)
                            if len(data) > MAX_VIDEO:
                                raise ValueError("The remote chunk exceeds the 100 MB limit.")
                            output.write_bytes(data)
                            break
                        if "error" in item:
                            raise ValueError("The remote worker reported a render error.")
                else:
                    raise ValueError("The remote worker must respond with MP4 or newline-delimited JSON.")
        except HTTPError as error:
            raise ValueError("Remote worker returned HTTP " + str(error.code) + ".") from None
        except OSError:
            raise ValueError("The configured remote worker did not respond.") from None

    def headers(self, job_id):
        headers = {"X-Lightek-Job": job_id}
        if self.token:
            headers["Authorization"] = "Bearer " + self.token
        return headers

    @staticmethod
    def open_request(endpoint, headers, data=None, method="POST"):
        parsed = urlsplit(endpoint)
        if parsed.scheme not in ("http", "https") or not parsed.hostname or parsed.username or parsed.password:
            raise ValueError("Use an HTTP or HTTPS endpoint without embedded credentials.")
        if parsed.scheme == "http" and "Authorization" in headers and parsed.hostname not in ("localhost", "127.0.0.1", "::1"):
            raise ValueError("Use HTTPS for a remote worker that requires a bearer token.")
        timeout = 10 if method == "DELETE" else 30
        return build_opener(NoRedirect()).open(Request(endpoint, data=data, headers=headers, method=method), timeout=timeout)

    def cancel_chunk(self, job_id):
        if self.endpoint and not self.command:
            try:
                with self.open_request(self.endpoint, self.headers(job_id), method="DELETE"):
                    pass
            except (OSError, ValueError):
                pass


class ChunkQueue:
    def __init__(self, root, atomic, executable, blender, workflow=None, blender_setup=None):
        self.root, self.atomic, self.executable, self.discover_blender = Path(root), atomic, executable, blender
        self.blender_setup = blender_setup
        self.workflow = workflow
        self.lock = RLock()
        self.jobs, self.active = {}, {}
        self.pending = queue.Queue()
        self.stopping = Event()
        self.root.mkdir(parents=True, exist_ok=True, mode=0o700)
        for path in self.root.glob("*/*/job.json"):
            try:
                job = json.loads(path.read_bytes())
                if job["status"] == "running":
                    job.update(status="queued", progress=0, errorLog="Interrupted by a worker restart.", physicsStatus=None)
                    self.save(job)
                self.jobs[(job["episodeId"], job["id"])] = job
            except (OSError, ValueError, KeyError):
                continue
        self.thread = Thread(target=self.worker, daemon=True, name="studio-chunk-renderer")
        self.thread.start()

    def shutdown(self):
        self.stopping.set()
        with self.lock:
            for key, (event, backend) in self.active.items():
                event.set()
                if backend:
                    Thread(target=backend.cancel_chunk, args=(key[1],), daemon=True).start()
            self.pending.put(None)
        self.thread.join(timeout=4)

    def folder(self, episode, job_id):
        return self.root / check_id(episode) / check_id(job_id)

    def save(self, job):
        self.atomic(self.folder(job["episodeId"], job["id"]) / "job.json", json.dumps(job).encode())

    def blender(self):
        return self.blender_setup.binary(self.legacy_blender) if self.blender_setup else self.legacy_blender()

    def legacy_blender(self):
        settings = self.root / "settings.json"
        path = json.loads(settings.read_bytes()).get("blender", "") if settings.is_file() else ""
        path = path or os.environ.get("LIGHTEK_BLENDER", "")
        if path:
            target = Path(path).expanduser()
            return str(target.resolve()) if target.is_file() and os.access(target, os.X_OK) else None
        return self.discover_blender()

    def settings(self):
        ai = PluggableBackend()
        blender = self.blender()
        try:
            def discover():
                return detect(Path(__file__).resolve().parent, blender=blender).public()
            bridge = self.blender_setup.bridge_status(discover) if self.blender_setup else discover()
        except (OSError, ValueError, RuntimeError):
            bridge = Readiness("incompatible_version").public()
        guided = self.blender_setup is not None and self.blender_setup.system == "darwin"
        return {"blender": (bool(blender) if guided else blender or ""), "guidedBlenderSetup": guided, "worker": "Local command" if ai.command else "HTTP endpoint" if ai.endpoint else "",
                "ffmpeg": bool(self.executable("ffmpeg")), "parallelism": 1, "bridge": bridge}

    def dispatch(self, command, data):
        if command == "busy":
            with self.lock:
                return {"busy": bool(self.active)}
        if command == "settings":
            if "blender" in data:
                value = data["blender"]
                if not isinstance(value, str) or len(value) > 1024:
                    raise ValueError("Choose a valid Blender executable path.")
                path = Path(value).expanduser()
                if value and (not path.is_absolute() or not path.is_file() or not os.access(path, os.X_OK)
                              or path.name.lower() not in ("blender", "blender.exe")):
                    raise ValueError("Choose the Blender executable, for example Blender.app/Contents/MacOS/Blender.")
                self.atomic(self.root / "settings.json", json.dumps({"blender": str(path) if value else ""}).encode())
            return self.settings()
        episode = check_id(data["episodeId"])
        with self.lock:
            jobs = [job for (project, _), job in self.jobs.items() if project == episode]
            if command == "list":
                fields = ("id", "episodeId", "sceneTitle", "camera", "chunkIndex", "startFrame", "endFrame",
                          "blockId", "blockStamp", "profileId", "profileStamp", "startOffset", "backend", "status",
                          "progress", "archived", "errorLog", "outputClipPath", "generatedAudio", "renderer", "overlays",
                          "physicsStatus", "physicsCacheKey", "physicsEnabled", "promotionOf")
                promoted = {job.get("promotionOf") for job in jobs}
                return {"jobs": [{**{name: job.get(name) for name in fields},
                                  "quality": job.get("quality", "final"), "resolution": output_size(job),
                                  "scheduled": (episode, job["id"]) in self.active, "promoted": job["id"] in promoted}
                                 for job in jobs]}
            if command == "clear-physics":
                if any(project == episode for project, _ in self.active):
                    raise ValueError("Wait until this episode’s active renders have stopped.")
                cache = self.root / episode / ".physics-cache"
                if cache.is_dir():
                    shutil.rmtree(cache)
                return {"ok": True}
            if command == "add":
                return self.add(episode, data)
            if command == "queued-quality":
                quality = checked_quality(data.get("quality"))
                changed = 0
                for job in jobs:
                    if job["status"] != "queued" or job.get("promotionOf") or (episode, job["id"]) in self.active:
                        continue
                    self.set_quality(job, quality)
                    changed += 1
                return {"changed": changed}
            if command == "check":
                return self.prepare_queue(jobs)
            if command in ("run", "clear"):
                if command == "run":
                    self.require_queue(jobs)
                for job in jobs:
                    if command == "run" and job["status"] == "queued":
                        self.schedule(job)
                    elif command == "clear" and job["status"] == "completed":
                        job["archived"] = True
                        self.save(job)
                return {"ok": True}
            key = (episode, check_id(data["id"]))
            if key not in self.jobs:
                raise ValueError("The chunk job no longer exists.")
            job = self.jobs[key]
            if command == "promote":
                return self.promote(job, jobs)
            if command == "cancel":
                if job["status"] in ("queued", "running"):
                    pending = self.active.get(key)
                    if pending:
                        pending[0].set()
                        if pending[1] and job["status"] == "running":
                            Thread(target=pending[1].cancel_chunk, args=(job["id"],), daemon=True).start()
                    job.update(status="cancelled", errorLog="", physicsStatus=None)
                    self.save(job)
            elif command == "backend":
                if key in self.active or job["status"] not in ("queued", "failed", "cancelled"):
                    raise ValueError("Change the backend before running the chunk.")
                if data["backend"] not in BACKENDS:
                    raise ValueError("Unknown video backend.")
                job["backend"] = data["backend"]
                self.save(job)
            elif command == "quality":
                if key in self.active or job["status"] not in ("queued", "failed", "cancelled") or job.get("promotionOf"):
                    raise ValueError("Choose render quality before starting the chunk.")
                self.set_quality(job, checked_quality(data.get("quality")))
            elif command == "start":
                if job["status"] != "queued":
                    raise ValueError("Only queued chunks can be started.")
                if data.get("backend") and data["backend"] != job["backend"]:
                    raise ValueError("The selected backend changed. Refresh the queue.")
                self.schedule(job)
            elif command == "retry":
                if key in self.active or job["status"] not in ("failed", "cancelled"):
                    raise ValueError("Wait until the previous attempt stops before retrying.")
                self.check_inputs(job)
                job.update(status="queued", progress=0, errorLog="")
                self.save(job)
                self.schedule(job)
            else:
                raise ValueError("Unknown chunk queue action.")
            return {"ok": True}

    def set_quality(self, job, quality):
        if job.get("quality", "final") == quality:
            return
        updated = {**job, "quality": quality, "physicsStatus": None, "physicsCacheKey": None}
        self.save(updated)
        job.update(updated)

    def promote(self, draft, jobs):
        if draft["status"] != "completed" or draft.get("quality", "final") != "draft":
            raise ValueError("Finish the Draft Preview before promoting it.")
        existing = next((job for job in jobs if job.get("promotionOf") == draft["id"]), None)
        if existing:
            return {"id": existing["id"]}
        if sum(not job.get("archived") for job in jobs) >= 240:
            raise ValueError("Archive completed render jobs to make room for a Final Render.")
        self.check_inputs(draft)
        episode, identifier = draft["episodeId"], uuid4().hex
        job = {**draft, "id": identifier, "promotionOf": draft["id"], "quality": "final",
               "status": "queued", "progress": 0, "errorLog": "", "archived": False, "renderer": None,
               "outputClipPath": None, "generatedAudio": False, "physicsStatus": None, "physicsCacheKey": None}
        folder = self.folder(episode, identifier)
        folder.mkdir(mode=0o700)
        try:
            self.save(job)
        except OSError:
            shutil.rmtree(folder, ignore_errors=True)
            raise
        self.jobs[(episode, identifier)] = job
        self.schedule(job)
        return {"id": identifier}

    def add(self, episode, data):
        specs, assets = data["jobs"], data["assets"]
        count = sum(key[0] == episode and not job.get("archived") for key, job in self.jobs.items())
        if not isinstance(specs, list) or not 1 <= len(specs) <= 240 or count + len(specs) > 240:
            raise ValueError("This project supports up to 240 active chunk jobs.")
        if not isinstance(assets, dict) or len(assets) > 500:
            raise ValueError("Too many chunk assets.")
        batch = check_id(data["batchId"])
        folder = self.root / episode / ("inputs-" + batch)
        if folder.exists():
            raise ValueError("This batch was already submitted.")
        files = {}
        for name, encoded in assets.items():
            checked_path(name)
            raw = base64.b64decode(encoded, validate=True)
            if not 0 < len(raw) <= 10_000_000:
                raise ValueError("A chunk asset must contain bytes and be at most 10 MB.")
            files[name] = raw
        prepared, ids = [], set()
        for job in specs:
            job_id = check_id(job["id"])
            refs = job["referencePaths"]
            if job_id in ids or (episode, job_id) in self.jobs or job["backend"] not in BACKENDS:
                raise ValueError("Duplicate chunk or unknown backend.")
            check_id(job["blockId"])
            start, end, index = (job[k] for k in ("startFrame", "endFrame", "chunkIndex"))
            width, height = job["width"], job["height"]
            if (not all(type(n) is int for n in (start, end, index, width, height)) or not 0 <= start < end <= 1440
                or end - start > 144 or not 0 <= index < 240 or not (64 <= width <= 1920 and 64 <= height <= 1920)
                or width % 2 or height % 2 or not isinstance(job["prompt"], str) or len(job["prompt"]) > 32_000
                or not isinstance(refs, list) or len(refs) > 96
                or any(checked_path(path) not in files for path in refs)
                or job.get("audio") and checked_path(job["audio"]) not in files
                or not isinstance(job["cast"], list) or len(job["cast"]) > 24
                or any(not isinstance(item, dict) or (item.get("image") and item["image"] not in refs)
                       or not isinstance(item.get("views", {}), dict)
                       or any(path not in refs for path in item.get("views", {}).values()) for item in job["cast"])
                or not valid_tween(job)):
                raise ValueError("A storyboard chunk has an invalid range, resolution, prompt, or references.")
            if not valid_physics(job):
                raise ValueError("A storyboard chunk has invalid physics cues.")
            quality = checked_quality(job.get("quality", "final"))
            ids.add(job_id)
            required=set(refs)
            if job.get("audio"):
                required.add(job["audio"])
            digests={name:hashlib.sha256(files[name]).hexdigest() for name in sorted(required)}
            prepared.append({**job, "id": job_id, "quality": quality, "promotionOf": None, "episodeId": episode, "batchId": batch, "inputDigests":digests,
                             "duration": (end - start) / 24, "status": "queued", "progress": 0,
                             "outputClipPath": None, "errorLog": "", "archived": False, "generatedAudio": False,
                             "physicsStatus": None, "physicsCacheKey": None,
                             "physicsEnabled": physics_in_chunk(job)})
        written = []
        try:
            folder.mkdir(parents=True, mode=0o700)
            for name, raw in files.items():
                target = folder / name
                target.parent.mkdir(parents=True, exist_ok=True)
                self.atomic(target, raw)
            for job in prepared:
                directory = self.folder(episode, job["id"])
                directory.mkdir(mode=0o700)
                written.append(directory)
                self.save(job)
        except (OSError, ValueError):
            for directory in written:
                shutil.rmtree(directory, ignore_errors=True)
            shutil.rmtree(folder, ignore_errors=True)
            raise
        self.jobs.update({(episode, job["id"]): job for job in prepared})
        return {"jobs": prepared}

    def check_inputs(self, job):
        if not self.executable("ffmpeg"):
            raise ValueError("Install FFmpeg before rendering video chunks.")
        if job["backend"] == BACKENDS[0]:
            if not self.blender():
                raise ValueError("Set the Blender executable in the chunk queue.")
        elif job["backend"] == BACKENDS[1]:
            backend=PluggableBackend()
            if backend.command:
                binary=Path(backend.command).expanduser()
                if not binary.is_file() or not os.access(binary,os.X_OK):
                    raise ValueError("Configure an executable local video worker.")
                args=json.loads(os.environ.get("LIGHTEK_VIDEO_ARGS","[]"))
                if not isinstance(args,list) or not all(isinstance(x,str) for x in args):
                    raise ValueError("LIGHTEK_VIDEO_ARGS must be a JSON string array.")
            elif not backend.endpoint:
                raise ValueError("Configure the video worker before starting this chunk.")
        folder=(self.root/check_id(job["episodeId"])/("inputs-"+check_id(job["batchId"]))).resolve()
        required=set(job["referencePaths"])
        if job.get("audio"):
            required.add(job["audio"])
        for name in sorted(required):
            target=folder/checked_path(name)
            if not target.resolve().is_relative_to(folder) or not target.is_file() or not 0<target.stat().st_size<=10_000_000:
                raise ValueError("Restore chunk input "+name)
            expected=job.get("inputDigests",{}).get(name)
            if expected and hashlib.sha256(target.read_bytes()).hexdigest()!=expected:
                raise ValueError("Chunk input changed: "+name)

    def prepare_queue(self, jobs):
        items=[]
        for job in jobs:
            if job["status"]!="queued" or (job["episodeId"],job["id"]) in self.active:
                continue
            try:
                self.check_inputs(job)
            except (OSError,ValueError) as error:
                items.append(dict(id=job["id"],ready=False,reason=str(error)))
            else:
                items.append(dict(id=job["id"],ready=True))
        return dict(ready=all(x["ready"] for x in items),jobs=items)

    def require_queue(self, jobs):
        report=self.prepare_queue(jobs)
        if not report["ready"]:
            raise ValueError(" · ".join(x["reason"] for x in report["jobs"] if not x["ready"]))

    def schedule(self, job):
        key = (job["episodeId"], job["id"])
        if key not in self.active:
            self.check_inputs(job)
            self.active[key] = [Event(), None]
            self.pending.put(key)

    def worker(self):
        while True:
            key = self.pending.get()
            try:
                if key is None:
                    return
                self.execute(key)
            except OSError:
                with self.lock:
                    self.active.pop(key, None)
                    self.jobs[key].update(status="failed", errorLog="Could not write local chunk data.")
            finally:
                self.pending.task_done()

    def execute(self, key):
        with self.lock:
            job = self.jobs[key]
            pending = self.active[key]
            cancelled = pending[0]
            if cancelled.is_set():
                self.active.pop(key)
                return
            job.update(status="running", progress=.01, errorLog="", physicsStatus=None, physicsCacheKey=None)
            self.save(job)

        def progress(value):
            if type(value) not in (int, float) or not 0 <= value <= 1:
                return
            with self.lock:
                newer = min(.9, .02 + value * .87)
                if job["status"] == "running" and newer >= job["progress"] + .01:
                    job["progress"] = newer
                    self.save(job)

        def physics_status(phase, cache_key):
            if phase not in ("preparing", "baking", "baked", "reused"):
                return
            if phase in ("baked", "reused") and not (cache_key and re.fullmatch("[a-f0-9]{64}", cache_key)):
                return
            with self.lock:
                if job["status"] == "running":
                    job.update(physicsStatus=phase, physicsCacheKey=cache_key)
                    self.save(job)

        directory = self.folder(*key)
        inputs = self.root / key[0] / ("inputs-" + job["batchId"])
        workspace = directory / "working"
        try:
            self.check_inputs(job)
            ffmpeg = self.executable("ffmpeg")
            if not ffmpeg:
                raise ValueError("Install FFmpeg before rendering video chunks.")
            if job["backend"] == BACKENDS[0]:
                workflow = self.workflow() if self.workflow else None
                addon = self.blender_setup.managed_addon() if self.blender_setup else None
                backend = BlenderBackend(self.blender(), ffmpeg, inputs.parent / ".physics-cache", physics_status, workflow,
                                         managed_addon=addon)
            else:
                backend = PluggableBackend()
            with self.lock:
                pending[1] = backend
            shutil.rmtree(workspace, ignore_errors=True)
            workspace.mkdir(mode=0o700)
            raw = workspace / "source.mp4"
            spec = {k: v for k, v in job.items() if k not in
                    ("status", "progress", "outputClipPath", "errorLog", "archived", "promotionOf",
                     "physicsStatus", "physicsCacheKey", "physicsEnabled", "inputDigests")}
            spec["quality"] = job.get("quality", "final")
            if job["backend"] == BACKENDS[1]:
                spec["width"], spec["height"] = output_size(job)
            renderer = backend.render_chunk(spec, inputs, raw, progress, cancelled)
            if cancelled.is_set():
                raise Cancelled()
            if not raw.is_file() or not 0 < raw.stat().st_size <= MAX_VIDEO:
                raise ValueError("The worker did not return an MP4 under 100 MB.")
            generated_audio = self.finish(ffmpeg, job, raw, inputs, cancelled)
            with self.lock:
                if cancelled.is_set():
                    raise Cancelled()
                (workspace / "clip.mp4").replace(directory / "clip.mp4")
                if generated_audio:
                    (workspace / "clip.wav").replace(directory / "clip.wav")
                job.update(status="completed", progress=1, generatedAudio=generated_audio, renderer=renderer,
                           outputClipPath=key[0] + "/" + key[1] + "/clip.mp4")
                self.save(job)
        except Cancelled:
            with self.lock:
                if self.stopping.is_set():
                    job.update(status="queued", progress=0, errorLog="Interrupted by a worker restart.", physicsStatus=None)
                else:
                    job.update(status="cancelled", errorLog="", physicsStatus=None)
                self.save(job)
        except Exception as error:
            with self.lock:
                message = str(error)
                for value in (os.environ.get("LIGHTEK_VIDEO_TOKEN"), os.environ.get("LIGHTEK_VIDEO_ENDPOINT")):
                    if value:
                        message = message.replace(value, "[redacted]")
                if job.get("physicsStatus") in ("preparing", "baking"):
                    job["physicsStatus"] = None if cancelled.is_set() else "failed"
                job.update(status="cancelled" if cancelled.is_set() else "failed",
                           errorLog="" if cancelled.is_set() else message[-3500:])
                self.save(job)
        finally:
            shutil.rmtree(workspace, ignore_errors=True)
            with self.lock:
                self.active.pop(key, None)

    def finish(self, ffmpeg, job, raw, inputs, cancelled):
        folder = raw.parent
        base = [ffmpeg, "-nostdin", "-loglevel", "error", "-y", "-threads", "2", "-i", str(raw)]
        seconds = str(job["duration"])
        audio = job.get("audio")
        generated = False
        if not audio and job["backend"] == BACKENDS[1]:
            try:
                run_process(base + ["-map", "0:a:0", "-af", "apad", "-t", seconds, "-ar", "48000",
                                    "-ac", "1", str(folder / "clip.wav")], folder, cancelled, timeout=120)
                generated = True
            except ValueError:
                pass
        if audio or generated:
            base += ["-i", str(inputs / audio if audio else folder / "clip.wav")]
        else:
            base += ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono"]
        w, h = output_size(job)
        filters = (f"fps=24,scale={w}:{h}:force_original_aspect_ratio=decrease,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2,"
                   "setsar=1,tpad=stop_mode=clone:stop_duration=" + seconds)
        run_process(base + ["-map", "0:v:0", "-map", "1:a:0", "-vf", filters, "-af", "apad", "-t", seconds,
                            "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-threads", "2",
                            "-c:a", "aac", "-ar", "48000", "-movflags", "+faststart", str(folder / "clip.mp4")],
                    folder, cancelled, timeout=180)
        return generated
