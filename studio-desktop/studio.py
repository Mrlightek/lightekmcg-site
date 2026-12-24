"""Local HTTP bridge for Lightek Studio. All working media stays on this machine."""
import argparse
from contextlib import nullcontext
import sqlite3
import base64
import binascii
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import hashlib
import os
from pathlib import Path
import re
import secrets
import shutil
import signal
import sys
import subprocess
import tempfile
from threading import Lock
from urllib.parse import parse_qs, urlsplit
import webbrowser
from zipfile import BadZipFile, ZIP_DEFLATED, ZipFile

import venture_incubator
import local_setup
from blender_bridge_detector import detect as detect_blender_bridge
from character_tools import author as author_character
import chibirig_bridge
import music_label_library
from blender_setup import BlenderSetup, SetupError
from chunk_queue import ChunkQueue
from intelligence_service import IntelligenceService
from lightek_intelligence.store import default_workflow_path
from lightek_intelligence.university.studio import action as university_action
from png_sequence import encoding_frames, store_frame_batch
import nevaeh_director
import studio_asset_library
import lom
import production_shelf
import threading
import lom_resource_library
import lom_illustrated_parts
import lom_music_label
from portrait_trace import fit_portrait
from dialogue import utterance, performance_render

ROOT = Path(__file__).resolve().parent
REVIEW = os.environ.get("LIGHTEK_GRANNY_REVIEW") if sys.platform == "darwin" else None
TOKEN = secrets.token_urlsafe(24)
JOBS = None
CHUNKS = None
BLENDER_SETUP = None
INTELLIGENCE = None
QUEUE_LOCK = Lock()
QUEUE_JOB_CAP = 12
QUEUE_BYTES_CAP = 192_000_000
REPOSITORY = Path(os.environ.get("LIGHTEK_STUDIO_REPO", ROOT.parent))


def queue_directory():
    if os.environ.get("LIGHTEK_RENDER_QUEUE"):
        return Path(os.environ["LIGHTEK_RENDER_QUEUE"])
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / "Lightek Studio" / "Render Queue"
    base = os.environ.get("LOCALAPPDATA") if os.name == "nt" else os.environ.get("XDG_DATA_HOME")
    return (Path(base) if base else Path.home() / ".local" / "share") / "lightek-studio" / "renders"


def atomic_bytes(target, data):
    with tempfile.NamedTemporaryFile(dir=target.parent, prefix=".render-", delete=False) as handle:
        pending = Path(handle.name)
        try:
            handle.write(data)
            handle.close()
            pending.replace(target)
        finally:
            pending.unlink(missing_ok=True)


def dependency(relative):
    packaged = ROOT / "dependencies" / Path(relative).name
    return packaged if packaged.is_file() else REPOSITORY / relative


def custom_worker_file():
    return dependency("docker/studio-media/voice/clone.py")


def custom_worker():
    worker = custom_worker_file()
    return worker if worker.is_file() and local_setup.pocket() else None


def executable(name):
    return shutil.which(name) or next(
        (str(p) for p in (Path("/opt/homebrew/bin") / name, Path("/usr/local/bin") / name)
         if p.is_file()), None)


def rhubarb_executable():
    return local_setup.rhubarb(executable("rhubarb"))


def usdz_reader():
    if sys.platform != "darwin":
        return None
    path = ROOT.parent / "MacOS" / "LightekStudio"
    return str(path) if path.is_file() and os.access(path, os.X_OK) else None


def run(args, timeout=90):
    result = subprocess.run(args, capture_output=True, timeout=timeout)
    if result.returncode:
        detail = (result.stderr or result.stdout).decode(errors="replace").strip().splitlines()
        raise ValueError(detail[-1] if detail else "The local tool failed.")
    return result


# Use the platform voices already available to Studio as Pocket TTS references.
# The fuller preset lowers the reference by two semitones and softens its top end.
POCKET_VOICE_PRESETS = {
    "warm": ("warm", "anull"),
    "clear": ("deep", "anull"),
    "full": ("deep", "asetrate=42763,aresample=48000,bass=g=3:f=180,treble=g=-2:f=3500"),
}
PRESET_SCRIPT = ("I left the window open this morning. When the rain started, "
                 "I heard it falling softly across the garden.")


class StudioHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT / "web"), **kwargs)

    def send_data(self, data, mime, status=200, filename=None):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        if filename:
            self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
        self.end_headers()
        self.wfile.write(data)

    def send_json(self, obj, status=200):
        self.send_data(json.dumps(obj).encode(), "application/json", status)

    def do_GET(self):
        if self.headers.get("Host") != f"127.0.0.1:{self.server.server_port}":
            self.send_json({"error": "Open this tool from Lightek Studio."}, 403)
            return
        path = urlsplit(self.path).path
        if path == "/studio-music-core.js":
            core = dependency("public/lightek/studio-music-core.js")
            if core.is_file():
                self.send_data(core.read_bytes(), "text/javascript")
            else:
                self.send_error(404, "Studio Music source is missing. Keep the app with its repository.")
        elif path.startswith("/api/chunk-media/"):
            parts = path.split("/")
            if (len(parts) != 6 or parts[-1] not in ("clip.mp4", "clip.wav")
                    or not secrets.compare_digest(self.headers.get("X-Studio-Token", ""), TOKEN)):
                self.send_error(403)
                return
            try:
                target = CHUNKS.folder(parts[3], parts[4]) / parts[-1]
                with CHUNKS.lock:
                    job = CHUNKS.jobs.get((parts[3], parts[4]))
                    if not job or job["status"] != "completed" or not target.is_file():
                        self.send_error(404)
                        return
                with target.open("rb") as media:
                    self.send_response(200)
                    self.send_header("Content-Type", "video/mp4" if target.suffix == ".mp4" else "audio/wav")
                    self.send_header("Content-Length", str(target.stat().st_size))
                    self.send_header("Cache-Control", "no-store")
                    self.end_headers()
                    shutil.copyfileobj(media, self.wfile)
            except ValueError:
                self.send_error(404)
            except (BrokenPipeError, ConnectionResetError):
                pass
        elif path == "/api/setup":
            self.send_json(local_setup.status(executable("rhubarb"), custom_worker_file().is_file()))
        elif path == "/api/status":
            from film.lii import generation_timeout
            self.send_json({"grannyReview": bool(REVIEW), "token": TOKEN, "lom": True, "lomProcedures": True, "ffmpeg": bool(executable("ffmpeg")),
                            "blender": bool(self.blender()), "rhubarb": bool(rhubarb_executable()),
                            "customVoice": custom_worker() is not None,
                            "nativeUSDZ": bool(usdz_reader()),
                            "poseCapture": sys.platform == "darwin" and bool(executable("osascript")) and bool(executable("ffprobe")),
                            "nevaehModel": nevaeh_director.model_name(),
                            "liiTimeoutSeconds": generation_timeout()})
        elif path.startswith("/api/"):
            self.send_json({"error": "Unknown Studio GET operation."}, 404)
        else:
            super().do_GET()

    @staticmethod
    def blender():
        return BLENDER_SETUP.binary(StudioHandler.discover_blender) if BLENDER_SETUP else StudioHandler.discover_blender()

    @staticmethod
    def discover_blender():
        mac = Path("/Applications/Blender.app/Contents/MacOS/Blender")
        return executable("blender") or (str(mac) if mac.is_file() else None)

    def body(self, limit):
        size = int(self.headers.get("Content-Length", "0"))
        if not 0 <= size <= limit:
            raise ValueError("The file exceeds this build’s upload limit.")
        return self.rfile.read(size)

    def do_POST(self):
        expected = f"http://127.0.0.1:{self.server.server_port}"
        if (self.headers.get("Host") != expected.removeprefix("http://")
                or self.headers.get("Origin") != expected
                or not secrets.compare_digest(self.headers.get("X-Studio-Token", ""), TOKEN)):
            self.send_json({"error": "Open this tool from Lightek Studio."}, 403)
            return
        path = urlsplit(self.path).path.split("/")
        try:
            if REVIEW and path[:3] == ["", "api", "granny-review"] and len(path)==4 and path[3] in ("before","edit","render"):
                if path[3]=="render":
                    frame=self.body(12_000_000)
                    if not frame.startswith(b"\x89PNG\r\n\x1a\n"):
                        raise ValueError("Expected Studio PNG.")
                    (Path(REVIEW)/"Granny-1080p.png").write_bytes(frame)
                (Path(REVIEW) / (path[3]+".ready")).touch()
                self.send_json({"ready": True})
            elif path == ["", "api", "voice"]:
                self.voice()
            elif path == ["", "api", "voice", "native-phoneme"]:
                from dialogue.native_phoneme import native_dialogue_take
                request = json.loads(self.body(4096))
                self.send_json(native_dialogue_take(request.get("text"), request.get("frames")))
            elif path == ["", "api", "setup"]:
                request = json.loads(self.body(2048))
                if request.get("dismiss") is True:
                    local_setup.dismiss()
                else:
                    local_setup.install(request["tool"], custom_worker_file().is_file())
                self.send_json({"started": True}, 202)
            elif path == ["", "api", "blender-setup"] and BLENDER_SETUP:
                try:
                    self.send_json(BLENDER_SETUP.start(json.loads(self.body(16384))))
                except SetupError as error:
                    self.send_json({"error": str(error)}, 400)
                except (ValueError, OSError):
                    self.send_json({"error": "setup_failed"}, 400)
            elif path == ["", "api", "character", "chibirig"]:
                request = json.loads(self.body(12_100_000))
                if not isinstance(request, dict): raise ValueError("Invalid character request.")
                with INTELLIGENCE.production() if INTELLIGENCE else nullcontext():
                    self.send_json(chibirig_bridge.setup() if request.get("action") == "setup" else chibirig_bridge.build(request))
            elif path == ["", "api", "character", "chibi-source"]:
                import lom_character_library
                request=json.loads(self.body(16_100_000))
                self.send_json(lom_character_library.import_original(lom.Engine(),request))
            elif path == ["", "api", "character", "author"]:
                binary = self.blender()
                if not binary:
                    raise ValueError("Link Blender in Blender & Add-on Setup before baking a 3D character.")
                addon = BLENDER_SETUP.paths()[1] if BLENDER_SETUP else None
                ready = detect_blender_bridge(ROOT, binary, str(addon) if addon else None)
                with INTELLIGENCE.production() if INTELLIGENCE else nullcontext():
                    self.send_json(author_character(json.loads(self.body(74_000_000)), ready))
            elif path == ["", "api", "runtime"]:
                from film.runtime_bridge import act
                self.send_json(act(json.loads(self.body(16384))))
            elif path == ["", "api", "lii", "operations"]:
                from film.image_studio import act
                self.send_json(act(json.loads(self.body(8_000_000))))
            elif path == ["", "api", "lii", "correct"]:
                from film.lii import correct_portrait
                self.send_json(correct_portrait(json.loads(self.body(6_210_000))))
            elif path == ["", "api", "lii", "matte"]:
                from film.cinematic_matte import act
                self.send_json(act(json.loads(self.body(5600000))))
            elif path == ["", "api", "lii", "cinematic"]:
                from film.cinematic_pack import act
                self.send_json(act(json.loads(self.body(16384))))
            elif path == ["", "api", "lii", "generate"]:
                from film.image_studio import manual_preview
                from film.lii_v1.lii.core import LIIError
                try:
                    self.send_json(manual_preview(json.loads(self.body(3_200_000))))
                except LIIError as error:
                    self.send_json({"error": str(error), "code": error.code}, 409)
                except (ValueError, OSError, subprocess.SubprocessError):
                    # Do not leak provider stderr, local paths or private inputs.
                    self.send_json({"error": "Local CPU preview failed or was not admitted. Check the installed model, available RAM and local probe.",
                                    "code": "LII_RENDER_BLOCKED"}, 409)
            elif path == ["", "api", "portrait", "illustrate"]:
                from film.illustration import illustrate
                self.send_json(illustrate(json.loads(self.body(13_100_000))))
            elif path == ["", "api", "portrait", "trace"]:
                self.send_json({"trace": fit_portrait(json.loads(self.body(205_000)))})
            elif path == ["", "api", "asset", "usdz"]:
                self.import_usdz()
            elif path[:3] == ["", "api", "utterance"] and len(path) == 4:
                self.utterance_graph(path[3])
            elif path[:3] == ["", "api", "take-recovery"] and len(path) == 4:
                self.take_recovery(path[3])
            elif path == ["", "api", "pose-capture"]:
                self.pose_capture()
            elif path == ["", "api", "lip-sync"]:
                self.lip_sync()
            elif path == ["", "api", "lom"]:
                self.send_json(lom.act(json.loads(self.body(100_000_000))))
            elif path == ["", "api", "music-label"]:
                self.send_json(lom_music_label.act(json.loads(self.body(35_000_000))))
            elif path == ["", "api", "library", "illustrated-parts"]:
                request=json.loads(self.body(38_000_000))
                if isinstance(request,dict) and request.get("action")=="list":
                    result=lom_illustrated_parts.act(request)
                    if not any(b["family"]==lom_illustrated_parts.BUNDLED_FAMILY for b in result["baselines"]):
                        lom_illustrated_parts.install_bundled_baseline()
                        result=lom_illustrated_parts.act(request)
                    self.send_json(result)
                else:
                    self.send_json(lom_illustrated_parts.act(request))
            elif path == ["", "api", "library"]:
                self.send_json(lom_resource_library.act(json.loads(self.body(2_100_000))))
            elif path == ["", "api", "nevaeh"]:
                body = self.body(2_100_000)
                request = json.loads(body)
                if isinstance(request, dict) and "lom" in request:
                    operation = request["lom"]
                    if not isinstance(operation, dict) or operation.get("action") not in ("intelligenceCatalog", "intelligenceRun", "intelligenceHistory", "list", "studioOriginals", "kaisoHelp", "lciSchema", "lciValidate", "verandaPrograms", "productionStyles", "readProductionStyle", "planProductionStyle", "planCharacterStyle", "characterStyles", "realismSchema", "reusableObjects", "query", "inspect", "history", "previewPatch", "planProduction", "previewProgram", "previewGraph", "readGraph", "previewRebase"):
                        raise ValueError("Review object mutations using the Studio object transaction service.")
                    self.send_json(lom.act(operation))
                elif isinstance(request, dict) and "library" in request:
                    self.send_json(lom_resource_library.act(request["library"]))
                elif len(body) <= 96_000:
                    self.send_json(nevaeh_director.interpret(request))
                else:
                    raise ValueError("The file exceeds this build’s upload limit.")
            elif path == ["", "api", "import"]:
                self.import_blend()
            elif path[:3] == ["", "api", "incubator"] and len(path) == 4:
                self.send_json(venture_incubator.action(path[3], json.loads(self.body(16384))))
            elif path[:3] == ["", "api", "university"] and len(path) == 4:
                self.send_json(university_action(path[3], json.loads(self.body(32768))))
            elif path[:3] == ["", "api", "intelligence"] and len(path) == 4 and INTELLIGENCE:
                data = json.loads(self.body(4096))
                if path[3] == "activity":
                    if type(data) is not dict or data.keys() != {"id", "busy"}:
                        raise ValueError("Invalid editor activity.")
                    INTELLIGENCE.activity(data["id"], data["busy"])
                    self.send_json({})
                else:
                    self.send_json(INTELLIGENCE.action(path[3], data))
            elif path[:3] == ["", "api", "chunks"] and len(path) == 4:
                limit = 100_000_000 if path[3] == "add" else 8192
                data = json.loads(self.body(limit))
                production = path[3] in ("run", "promote", "start", "retry")
                with INTELLIGENCE.production() if production and INTELLIGENCE else nullcontext():
                    self.send_json(CHUNKS.dispatch(path[3], data))
            elif path[:3] == ["", "api", "render-queue"]:
                self.render_queue(path[3:])
            elif path == ["", "api", "render"]:
                with INTELLIGENCE.production() if INTELLIGENCE else nullcontext():
                    self.send_json({"job": Path(tempfile.mkdtemp(dir=JOBS)).name})
            elif len(path) == 5 and path[1:3] == ["api", "render"]:
                job = Path(JOBS) / path[3]
                if not path[3].isalnum() and not path[3].replace("_", "").isalnum():
                    raise ValueError("Invalid render job.")
                if not job.is_dir():
                    raise ValueError("Render job expired.")
                with INTELLIGENCE.production() if INTELLIGENCE else nullcontext():
                    self.render(job, path[4])
            else:
                self.send_json({"error": "Unknown Studio operation."}, 404)
        except (BrokenPipeError, ConnectionResetError):
            pass
        except (ValueError, OSError, BadZipFile, subprocess.TimeoutExpired) as error:
            self.send_json({"error": str(error)}, 400)
        except sqlite3.Error:
            self.send_json({"error": "Local workflow storage is unavailable."}, 400)
        except (KeyError, TypeError):
            self.send_json({"error": "Invalid Studio request."}, 400)
        except Exception as error:
            # Do not echo private prompt, file paths, or traceback in API errors.
            self.log_error("Studio API failed: %s", type(error).__name__)
            self.send_json({"error": "Local Studio operation failed. Check the server log."}, 500)

    def render_queue(self, parts):
        directory = queue_directory()
        if parts == ["list"]:
            with QUEUE_LOCK:
                entries = [json.loads(file.read_bytes()) for file in directory.glob("*.job.json")]
            self.send_json({"jobs": entries})
            return
        if len(parts) != 2 or not re.fullmatch(r"[a-zA-Z0-9-]{1,80}", parts[1]):
            raise ValueError("Invalid queue operation.")
        action, identifier = parts
        snapshot = directory / (identifier + ".source.json")
        metadata = directory / (identifier + ".job.json")
        if action == "get":
            with QUEUE_LOCK:
                if not metadata.is_file() or not snapshot.is_file():
                    raise ValueError("The render snapshot no longer exists.")
                source = snapshot.read_bytes()
            self.send_data(source, "application/json")
            return
        if action == "remove":
            with QUEUE_LOCK:
                metadata.unlink(missing_ok=True)
                snapshot.unlink(missing_ok=True)
            self.send_json({"removed": True})
            return
        if action != "add" and action != "state":
            raise ValueError("Invalid queue operation.")
        item = json.loads(self.body(96_010_000 if action == "add" else 4096))
        if not isinstance(item, dict):
            raise ValueError("Invalid queue job.")
        with QUEUE_LOCK:
            directory.mkdir(mode=0o700, parents=True, exist_ok=True)
            if action == "add":
                info, source = item.get("meta"), item.get("source")
                if not isinstance(info, dict) or info.get("id") != identifier or not isinstance(source, dict):
                    raise ValueError("A render job requires metadata and a source snapshot.")
                if metadata.exists() or sum(1 for _ in directory.glob("*.job.json")) >= QUEUE_JOB_CAP:
                    raise ValueError("The render queue already contains this job or has 12 jobs.")
                data = json.dumps(source, ensure_ascii=False, separators=(",", ":")).encode()
                total = sum(file.stat().st_size for file in directory.glob("*.source.json"))
                if len(data)>96_000_000 or total+len(data)>QUEUE_BYTES_CAP:
                    raise ValueError("Render snapshots exceed local queue storage. Remove a completed job.")
                serialized = json.dumps(info).encode()
                if len(serialized)>4096:
                    raise ValueError("Invalid queue metadata.")
                atomic_bytes(snapshot, data)
                try:
                    atomic_bytes(metadata, serialized)
                except OSError:
                    snapshot.unlink(missing_ok=True)
                    raise
            else:
                if item.get("state") not in ("queued", "rendering", "done", "failed"):
                    raise ValueError("Invalid queue state.")
                info = json.loads(metadata.read_bytes())
                info.update(state=item["state"], message=str(item["message"])[:600] if item.get("message") else None)
                atomic_bytes(metadata, json.dumps(info).encode())
        self.send_json({"saved": True})

    def voice(self):
        data = json.loads(self.body(18_000_000))
        line = str(data["text"]).strip()
        if not line or len(line) > 450:
            raise ValueError("Enter a line of up to 450 characters.")
        ffmpeg = executable("ffmpeg")
        if not ffmpeg:
            raise ValueError("Install FFmpeg to generate dialogue.")
        with tempfile.TemporaryDirectory() as directory:
            folder = Path(directory)
            reference = self.voice_reference(ffmpeg, folder, data)
            output = self.render_voice(ffmpeg, folder, line, data.get("voice"), reference)
            self.send_data(output.read_bytes(), "audio/wav")

    def voice_reference(self, ffmpeg, folder, data):
        reference = data.get("reference")
        if reference is not None:
            if not isinstance(reference, str):
                raise ValueError("Choose a local audio reference recording.")
            if reference:
                return reference
        preset = data.get("preset")
        if preset is None:
            return None
        if not isinstance(preset, str) or preset not in POCKET_VOICE_PRESETS:
            raise ValueError("Choose a built-in Pocket TTS voice.")
        if custom_worker() is None:
            raise ValueError("Open Local Dependency Setup to enable Pocket TTS voices.")
        style, filters = POCKET_VOICE_PRESETS[preset]
        seed_folder = folder / "preset"
        seed_folder.mkdir()
        source = self.render_voice(ffmpeg, seed_folder, PRESET_SCRIPT, style, pace=150)
        normalized = seed_folder / "reference.wav"
        run([ffmpeg, "-nostdin", "-v", "error", "-i", str(source), "-af", filters,
             "-ar", "24000", "-ac", "1", "-c:a", "pcm_s16le", str(normalized)])
        return normalized

    def render_voice(self, ffmpeg, folder, line, style, reference=None, pace=None):
        output = folder / "take.wav"
        script = folder / "line.txt"
        script.write_text(line, encoding="utf-8")
        if reference:
            self.custom_voice(ffmpeg, folder, reference, line, output)
            return output
        if Path("/usr/bin/say").is_file():
            source = folder / "take.aiff"
            args = ["/usr/bin/say", "-v", "Samantha" if style == "warm" else "Alex"]
            if pace is not None:
                args.extend(["-r", str(pace)])
            run([*args, "-f", str(script), "-o", str(source)])
            args = ["-i", str(source)]
        elif sys.platform == "win32":
            source = folder / "system-voice.wav"
            self.windows_voice(script, source, style)
            args = ["-i", str(source)]
        else:
            voice = "slt" if style == "warm" else "awb"
            args = ["-f", "lavfi", "-i", f"flite=textfile=line.txt:voice={voice}"]
        result = subprocess.run([ffmpeg, "-nostdin", "-v", "error", *args, "-ar", "48000",
                                 "-ac", "1", str(output)], cwd=folder, capture_output=True, timeout=60)
        if result.returncode:
            if args[0] != "-f":
                raise ValueError("FFmpeg could not convert the generated speech.")
            raise ValueError("Install a build of FFmpeg with libflite for Linux stock voices.")
        return output

    def take_recovery(self, action):
        explicit = os.environ.get("LIGHTEK_VOICE_RECOVERY")
        folder = Path(explicit) if explicit else queue_directory().parent / "Voice Recovery"
        target = folder / "last-pinned-take.json"
        if action == "read":
            with QUEUE_LOCK:
                if not target.is_file():
                    raise ValueError("There is no recent pinned take to recover.")
                data = target.read_bytes()
            self.send_data(data, "application/json")
            return
        if action != "save":
            raise ValueError("Unknown take recovery operation.")
        data = self.body(30_000_000)
        manifest = json.loads(data)
        try:
            if manifest["format"] != "lightek.desktop.take-manifest" or manifest["version"] != 1:
                raise ValueError("Invalid take recovery manifest.")
            take = manifest["take"]
            prefix, encoded = take["audio"].split(",", 1)
            if not prefix.startswith("data:audio/") or not prefix.endswith(";base64"):
                raise ValueError("Invalid recovery audio.")
            audio = base64.b64decode(encoded, validate=True)
            if hashlib.sha256(audio).hexdigest() != take["pin"]["sha256"]:
                raise ValueError("The recovery audio does not match its pin.")
        except (TypeError, KeyError, AttributeError, binascii.Error) as error:
            raise ValueError("Invalid take recovery manifest.") from error
        with QUEUE_LOCK:
            folder.mkdir(mode=0o700, parents=True, exist_ok=True)
            atomic_bytes(target, data)
        self.send_json({"saved": True})

    def pose_capture(self):
        if sys.platform != "darwin":
            raise ValueError("Local video capture uses Apple Vision on macOS.")
        ffmpeg, ffprobe = executable("ffmpeg"), executable("ffprobe")
        if not ffmpeg or not ffprobe:
            raise ValueError("Install FFmpeg and FFprobe before tracking video.")
        payload = self.body(100_000_000)
        if len(payload)<12 or payload[4:8] not in {b"ftyp", b"wide", b"moov", b"mdat"}:
            raise ValueError("Choose a local MP4 or MOV clip.")
        with tempfile.TemporaryDirectory(prefix="lightek-pose-") as directory:
            folder = Path(directory)
            video = folder / "source.mov"
            video.write_bytes(payload)
            run([ffmpeg,"-nostdin","-v","error","-protocol_whitelist","file,pipe","-i",str(video),
                 "-vf","fps=8,scale=960:960:force_original_aspect_ratio=decrease","-frames:v","96",
                 str(folder/"frame-%03d.jpg")], timeout=90)
            images = sorted(folder.glob("frame-*.jpg"))
            if len(images)<3:
                raise ValueError("Choose a front-facing clip with at least three frames.")
            data = run([ffprobe,"-v","error","-select_streams","v:0","-show_entries","stream=width,height",
                        "-of","json",str(images[0])], timeout=20)
            dimensions = json.loads(data.stdout)["streams"][0]
            manifest = {"aspect":dimensions["width"]/dimensions["height"],
                        "frames":[{"file":file.name,"time":i/8} for i,file in enumerate(images)]}
            (folder/"frames.json").write_text(json.dumps(manifest),encoding="utf-8")
            capture = run(["/usr/bin/osascript","-l","JavaScript",str(ROOT/"dialogue"/"pose_vision.js"),
                           str(folder)], timeout=240)
            self.send_json(json.loads(capture.stdout))

    def utterance_graph(self, action):
        data = json.loads(self.body(18_000_000 if action == "render" else 1_000_000))
        try:
            if action == "compile":
                transcript = data["text"]
                if not isinstance(transcript, str) or not 0 < len(transcript.strip()) <= 450:
                    raise ValueError("Enter a line of up to 450 characters.")
                base = {"rate":4.3, "pitch":0., "gain":0., "valence":0., "arousal":0.,
                        "timbre":utterance.spec("neutral", [0, 0, 0])}
                graph = utterance.validate(utterance.conversation(transcript, base, utterance.Clock(120), drift=False))
            else:
                graph = utterance.decode(data["graph"])
            if len(graph.segments) > 64 or graph.segments[-1].end > 120_000:
                raise ValueError("A standalone dialogue graph supports 64 segments and up to two minutes.")
            transcript = " ".join(event.text for event in graph.segments if event.kind == "speech")
            if len(transcript) > 450:
                raise ValueError("Spoken dialogue must fit in 450 characters.")
            if action in ("compile", "validate"):
                self.send_json({"graph": graph.data(), "transcript": transcript})
                return
            if action != "render":
                raise ValueError("Unknown utterance operation.")
            ffmpeg = executable("ffmpeg")
            if not ffmpeg:
                raise ValueError("Install FFmpeg to render a directed take.")
            with tempfile.TemporaryDirectory(prefix="lightek-utterance-") as directory:
                folder = Path(directory)
                reference = self.voice_reference(ffmpeg, folder, data)
                pieces = []
                for index, event in enumerate(graph.segments):
                    if event.kind != "speech":
                        continue
                    piece = folder / str(index)
                    piece.mkdir()
                    pieces.append(self.render_voice(ffmpeg, piece, event.text, data.get("voice"),
                                                   reference, performance_render.native_pace(event)))
                take = folder / "directed.wav"
                timing = performance_render.compile_wave(graph, pieces, take, ffmpeg, False)
                if graph.mastering:
                    performance_render.normalize_take(ffmpeg, take, graph.mastering)
                payload = take.read_bytes()
                self.send_json({"audio":base64.b64encode(payload).decode("ascii"), "timing":timing,
                                "sha256":hashlib.sha256(payload).hexdigest()})
        except (AttributeError, IndexError, KeyError, TypeError) as error:
            raise ValueError("The utterance graph contains malformed fields.") from error

    @staticmethod
    def windows_voice(script, output, style):
        powershell = executable("powershell.exe")
        if not powershell:
            raise ValueError("Windows PowerShell is required for Windows stock voices.")
        # Pass user text as a UTF-8 file, never as PowerShell source.
        code = r'''
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$speaker = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
    $gender = [System.Speech.Synthesis.VoiceGender]$env:LIGHTEK_VOICE_GENDER
    $voice = $speaker.GetInstalledVoices() | Where-Object {
        $_.Enabled -and $_.VoiceInfo.Gender -eq $gender
    } | Select-Object -First 1
    if ($voice) { $speaker.SelectVoice($voice.VoiceInfo.Name) }
    $speaker.SetOutputToWaveFile($env:LIGHTEK_VOICE_OUTPUT)
    $speaker.Speak([IO.File]::ReadAllText($env:LIGHTEK_VOICE_SCRIPT))
} finally { $speaker.Dispose() }
'''
        env = dict(os.environ, LIGHTEK_VOICE_SCRIPT=str(script), LIGHTEK_VOICE_OUTPUT=str(output),
                   LIGHTEK_VOICE_GENDER="Female" if style == "warm" else "Male")
        result = subprocess.run([powershell, "-NoProfile", "-NonInteractive", "-Command", code],
                                env=env, capture_output=True, timeout=60)
        if result.returncode or not output.is_file():
            raise ValueError("Windows could not generate this take. Check your installed Windows speech voices.")

    @staticmethod
    def custom_voice(ffmpeg, folder, reference, line, output):
        worker = custom_worker()
        if worker is None:
            raise ValueError("Open Local Dependency Setup to enable reference voices.")
        if isinstance(reference, Path):
            normalized = reference
        else:
            header, separator, encoded = reference.partition(",")
            if not separator or not header.startswith("data:audio/") or not header.endswith(";base64"):
                raise ValueError("Choose a local audio reference recording.")
            try:
                audio = base64.b64decode(encoded, validate=True)
            except binascii.Error as error:
                raise ValueError("The voice reference cannot be decoded.") from error
            source = folder / "source"
            source.write_bytes(audio)
            normalized = folder / "reference.wav"
            run([ffmpeg, "-nostdin", "-v", "error", "-i", str(source), "-t", "15.1", "-ar", "24000",
                 "-ac", "1", "-c:a", "pcm_s16le", str(normalized)])
        python, models = local_setup.pocket()
        result = subprocess.run([python, str(worker), "--reference", str(normalized),
                                 "--output", str(output)], input=line.encode("utf-8"),
                                capture_output=True, timeout=180, env=dict(os.environ, LIGHTEK_POCKET_MODELS=str(models)))
        if result.returncode:
            lines = result.stderr.decode(errors="replace").strip().splitlines()
            raise ValueError(lines[-1] if lines else "Pocket TTS could not create the take.")

    def lip_sync(self):
        rhubarb = rhubarb_executable()
        if not rhubarb:
            raise ValueError("Rhubarb is unavailable. Studio can use audio-driven mouth movement.")
        with tempfile.TemporaryDirectory() as directory:
            audio = Path(directory) / "take.wav"
            audio.write_bytes(self.body(30_000_000))
            transcript = parse_qs(urlsplit(self.path).query).get("transcript", [""])[0].strip()
            if len(transcript) > 450:
                raise ValueError("Keep the dialogue transcript within 450 characters.")
            args = [rhubarb, "-q", "--threads", "2", "-f", "json"]
            if transcript:
                script = audio.with_suffix(".txt")
                script.write_text(transcript, encoding="utf-8")
                args += ["--dialogFile", str(script)]
            result = run([*args, str(audio)])
            self.send_json(json.loads(result.stdout))

    def import_usdz(self):
        reader = usdz_reader()
        if not reader:
            raise ValueError("Open the native Mac app to import USDZ with Apple Model I/O.")
        with tempfile.TemporaryDirectory(prefix="studio-usdz-") as folder:
            asset = Path(folder) / "asset.usdz"
            asset.write_bytes(self.body(24_000_000))
            with ZipFile(asset) as archive:
                entries = archive.infolist()
                if (len(entries) > 128 or sum(item.file_size for item in entries) > 40_000_000
                        or any(Path(item.filename).is_absolute() or ".." in Path(item.filename).parts for item in entries)):
                    raise ValueError("The USDZ contains unsupported package contents.")
            result = run([reader, "--read-usdz", str(asset)], timeout=30)
            self.send_data(result.stdout, "application/json")

    def import_blend(self):
        blender = self.blender()
        if not blender:
            raise ValueError("Install Blender to import legacy .blend files.")
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / "source.blend"
            file.write_bytes(self.body(100_000_000))
            output = file.with_suffix(".json")
            run([blender, "-b", "--disable-autoexec", str(file), "--python-exit-code", "1",
                 "--python", str(ROOT / "blend_import.py"), "--", str(output)], timeout=120)
            self.send_data(output.read_bytes(), "application/json")

    def render(self, job, action):
        if action == "cancel":
            shutil.rmtree(job)
            self.send_json({"canceled": True})
            return
        if action == "exr":
            self.append_exr(job)
            return
        if action == "finish-exr":
            self.finish_exr(job)
            return
        if action == "audio":
            channels = parse_qs(urlsplit(self.path).query).get("channels", ["1"])[0]
            if channels not in {"1", "2"}:
                raise ValueError("The episode audio channel count is invalid.")
            marker = job / "sound.channels"
            if marker.is_file() and marker.read_text() != channels:
                raise ValueError("The episode audio channel count changed.")
            chunk = self.body(6_000_000)
            if not chunk or len(chunk) % (2 * int(channels)):
                raise ValueError("The episode audio chunk is invalid.")
            marker.write_text(channels)
            with (job / "sound.pcm").open("ab") as sound:
                sound.write(chunk)
            self.send_json({"bytes": len(chunk)})
            return
        if action == "print-source":
            pin=json.loads(self.body(4000000))
            if not isinstance(pin,dict) or set(pin)!={'project','revision','commit','metrics'}:
                raise ValueError("Invalid source pin.")
            (job/'print-source.json').write_text(json.dumps(pin,allow_nan=False))
            self.send_json({"pinned":True})
            return
        if action == "png-frames":
            query = parse_qs(urlsplit(self.path).query)
            start = query.get("start", [""])[0]
            if not re.fullmatch(r"[0-9]{1,6}", start):
                raise ValueError("Invalid PNG batch start frame.")
            store_frame_batch(job, int(start), self.body(32_000_000))
            self.send_json({"stored": True})
            return
        if action == "frames":
            data = self.body(10_000_000)
            file = job / "frames.mjpeg"
            with file.open("ab") as frames:
                frames.write(data)
            self.send_json({"bytes": len(data)})
            return
        if action not in ("finish", "finish-png"):
            raise ValueError("Invalid render operation.")
        ffmpeg = executable("ffmpeg")
        if not ffmpeg:
            raise ValueError("Install FFmpeg to export MP4.")
        rate = parse_qs(urlsplit(self.path).query).get("fps", ["24"])[0]
        if rate not in {"24000/1001", "24", "25", "30000/1001", "30", "50", "60000/1001", "60"}:
            raise ValueError("Unsupported delivery frame rate.")
        pcm = job / "sound.pcm"
        if pcm.is_file():
            marker = job / "sound.channels"
            channels = marker.read_text() if marker.is_file() else "1"
            if channels not in {"1", "2"}:
                raise ValueError("Invalid episode audio channel count.")
            audio = ["-f", "s16le", "-ar", "48000", "-ac", channels, "-i", str(pcm)]
        else:
            sound = job / "sound.wav"
            sound.write_bytes(self.body(25_000_000))
            audio = ["-i", str(sound)]
        out = job / "cut.mp4"
        query = parse_qs(urlsplit(self.path).query)
        if action == "finish-png":
            count = query.get("count", [""])[0]
            if not re.fullmatch(r"[0-9]{1,6}", count) or int(count) <= 0:
                raise ValueError("Invalid PNG frame count.")
            frames = sorted(job.glob("frame-*.png"))
            if len(frames) != int(count) or any(path.name != f"frame-{i:06d}.png" for i, path in enumerate(frames)):
                raise ValueError("PNG sequence has missing or unexpected frames.")
            settings=None
            mime="video/mp4"
            if "delivery" in query:
                from film.lmmi_delivery import encoding,MIME
                settings=json.loads(query["delivery"][0])
                if (type(settings)!=dict or set(settings)!={"master","threads"}
                    or type(settings["master"])!=dict):
                    raise ValueError("Invalid delivery.")
                ext,_=encoding(**settings)
                out=job/("cut."+ext)
                mime=MIME[ext]
            encoding_frames(frames, out, ffmpeg, lambda cmd: run(cmd, timeout=1800), rate, audio=[audio],delivery=settings)
            source=job/'print-source.json'
            if source.is_file():
                import lom_delivery
                lom_delivery.desktop(lom.Engine(),out,json.loads(source.read_text()),int(count),ffmpeg)
            self.send_file(out, mime)
            shutil.rmtree(job)
            return
        run([ffmpeg, "-nostdin", "-y", "-v", "error", "-threads", "2", "-r", rate, "-f",
             "mjpeg", "-i", str(job / "frames.mjpeg"), *audio, "-c:v", "libx264",
             "-threads", "2", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart",
             "-shortest", str(out)], timeout=1800 if pcm.is_file() else 300)
        self.send_file(out, "video/mp4")
        shutil.rmtree(job)

    def send_file(self, path, mime):
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(path.stat().st_size))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        with path.open("rb") as source:
            shutil.copyfileobj(source, self.wfile)

    def append_exr(self, job):
        archive = job / "frames.zip"
        if archive.exists() and archive.stat().st_size > 160_000_000:
            raise ValueError("The EXR archive exceeds the local save limit. Queue a shorter range.")
        number = parse_qs(urlsplit(self.path).query).get("frame", [""])[0]
        if not re.fullmatch(r"[0-9]{1,6}", number):
            raise ValueError("Invalid EXR frame number.")
        data = self.body(155_000_000)
        if not data.startswith(b"\x76\x2f\x31\x01") or len(data) < 250:
            raise ValueError("Studio could not encode the EXR frame.")
        with ZipFile(archive, "a", compression=ZIP_DEFLATED, compresslevel=1) as frames:
            name = f"frame-{int(number):06}.exr"
            if name in frames.namelist() or len(frames.namelist()) >= 120:
                raise ValueError("Duplicate frame or EXR range limit reached.")
            frames.writestr(name, data)
        self.send_json({"frame": int(number)})

    def finish_exr(self, job):
        archive = job / "frames.zip"
        if not archive.is_file() or archive.stat().st_size > 160_000_000:
            raise ValueError("The EXR archive is empty or exceeds the local save limit.")
        description = json.loads(self.body(8192))
        if not isinstance(description, dict):
            raise ValueError("Invalid EXR manifest.")
        with ZipFile(archive, "a", compression=ZIP_DEFLATED) as frames:
            frames.writestr("manifest.json", json.dumps(description, indent=2))
        try:
            self.send_response(200)
            self.send_header("Content-Type", "application/zip")
            self.send_header("Content-Length", str(archive.stat().st_size))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            with archive.open("rb") as source:
                shutil.copyfileobj(source, self.wfile)
        finally:
            shutil.rmtree(job)


def main():
    global JOBS, CHUNKS, INTELLIGENCE, BLENDER_SETUP
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", default=0, type=int)
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--workflow-store", type=Path)
    options = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="lightek-studio-") as JOBS:
        with ThreadingHTTPServer(("127.0.0.1", options.port), StudioHandler) as server:
            chunks = os.environ.get("LIGHTEK_CHUNK_DIR") or (queue_directory().parent / "Rendered Chunks")
            BLENDER_SETUP = BlenderSetup(queue_directory().parent / "Tools" / "Blender")
            workflow = options.workflow_store or default_workflow_path()
            INTELLIGENCE = IntelligenceService(workflow, lambda: CHUNKS.dispatch("busy", {})["busy"], lambda: CHUNKS.blender())
            CHUNKS = ChunkQueue(chunks, atomic_bytes, executable, StudioHandler.discover_blender,
                                workflow=INTELLIGENCE.render_config, blender_setup=BLENDER_SETUP)
            try:
                INTELLIGENCE.start()
            except (ValueError, OSError, sqlite3.Error):
                # A local optimizer store issue must not prevent editing.
                pass
            # Install the approved source-derived parts before opening the editor.
            # Repeated launches reuse the same manifest and never reset variants.
            try:
                lom_illustrated_parts.install_bundled_baseline()
            except (ValueError, OSError, sqlite3.Error) as exc:
                # Other workspaces remain available; Character Creator retries and
                # surfaces a real integrity/install error rather than a generic face.
                print(f"Bundled character baseline: {exc}",file=sys.stderr,flush=True)
            url = f"http://127.0.0.1:{server.server_port}/"
            print(url, flush=True)
            if not options.no_browser:
                webbrowser.open(url)
            def terminate(_signum, _frame):
                raise SystemExit(0)

            signal.signal(signal.SIGTERM, terminate)
            stop_shelf = threading.Event()
            shelf = threading.Thread(target=production_shelf.populate,
                                     args=(lom.Engine(),stop_shelf),daemon=True)
            shelf.start()
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass
            finally:
                stop_shelf.set()
                INTELLIGENCE.close()
                BLENDER_SETUP.shutdown()
                CHUNKS.shutdown()


if __name__ == "__main__":
    main()

