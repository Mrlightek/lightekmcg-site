"""Local HTTP bridge for Lightek Studio. All working media stays on this machine."""
import argparse
import base64
import binascii
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import sys
import subprocess
import tempfile
from threading import Lock
from urllib.parse import parse_qs, urlsplit
import webbrowser
from zipfile import ZIP_DEFLATED, ZipFile

import nevaeh_director

ROOT = Path(__file__).resolve().parent
TOKEN = secrets.token_urlsafe(24)
JOBS = None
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


def custom_worker():
    worker = dependency("docker/studio-media/voice/clone.py")
    model = os.environ.get("LIGHTEK_POCKET_MODELS")
    return worker if worker.is_file() and model and Path(model).is_dir() else None


def executable(name):
    return shutil.which(name) or next(
        (str(p) for p in (Path("/opt/homebrew/bin") / name, Path("/usr/local/bin") / name)
         if p.is_file()), None)


def rhubarb_executable():
    configured = os.environ.get("LIGHTEK_RHUBARB")
    if configured and Path(configured).is_file() and os.access(configured, os.X_OK):
        return str(Path(configured).resolve())
    return executable("rhubarb")


def run(args, timeout=90):
    result = subprocess.run(args, capture_output=True, timeout=timeout)
    if result.returncode:
        detail = (result.stderr or result.stdout).decode(errors="replace").strip().splitlines()
        raise ValueError(detail[-1] if detail else "The local tool failed.")
    return result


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
            self.send_error(403)
            return
        path = urlsplit(self.path).path
        if path == "/studio-music-core.js":
            core = dependency("public/lightek/studio-music-core.js")
            if core.is_file():
                self.send_data(core.read_bytes(), "text/javascript")
            else:
                self.send_error(404, "Studio Music source is missing. Keep the app with its repository.")
        elif path == "/api/status":
            self.send_json({"token": TOKEN, "ffmpeg": bool(executable("ffmpeg")),
                            "blender": bool(self.blender()), "rhubarb": bool(rhubarb_executable()),
                            "customVoice": custom_worker() is not None,
                            "nevaehModel": nevaeh_director.model_name()})
        else:
            super().do_GET()

    @staticmethod
    def blender():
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
            if path == ["", "api", "voice"]:
                self.voice()
            elif path == ["", "api", "lip-sync"]:
                self.lip_sync()
            elif path == ["", "api", "nevaeh"]:
                self.send_json(nevaeh_director.interpret(json.loads(self.body(96_000))))
            elif path == ["", "api", "import"]:
                self.import_blend()
            elif path[:3] == ["", "api", "render-queue"]:
                self.render_queue(path[3:])
            elif path == ["", "api", "render"]:
                self.send_json({"job": Path(tempfile.mkdtemp(dir=JOBS)).name})
            elif len(path) == 5 and path[1:3] == ["api", "render"]:
                job = Path(JOBS) / path[3]
                if not path[3].isalnum() and not path[3].replace("_", "").isalnum():
                    raise ValueError("Invalid render job.")
                if not job.is_dir():
                    raise ValueError("Render job expired.")
                self.render(job, path[4])
            else:
                self.send_json({"error": "Unknown Studio operation."}, 404)
        except (ValueError, OSError, subprocess.TimeoutExpired) as error:
            self.send_json({"error": str(error)}, 400)
        except (KeyError, TypeError):
            self.send_json({"error": "Invalid Studio request."}, 400)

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
        ffmpeg = executable("ffmpeg")
        if not ffmpeg:
            raise ValueError("Install FFmpeg to generate dialogue.")
        data = json.loads(self.body(18_000_000))
        line = str(data["text"]).strip()
        if not line or len(line) > 450:
            raise ValueError("Enter a line of up to 450 characters.")
        style = data.get("voice")
        with tempfile.TemporaryDirectory() as directory:
            folder = Path(directory)
            output = folder / "take.wav"
            script = folder / "line.txt"
            script.write_text(line, encoding="utf-8")
            if data.get("reference"):
                self.custom_voice(ffmpeg, folder, data["reference"], line, output)
                self.send_data(output.read_bytes(), "audio/wav")
                return
            if Path("/usr/bin/say").is_file():
                source = folder / "take.aiff"
                run(["/usr/bin/say", "-v", "Samantha" if style == "warm" else "Alex",
                     "-f", str(script), "-o", str(source)])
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
            self.send_data(output.read_bytes(), "audio/wav")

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
            raise ValueError("Set LIGHTEK_POCKET_MODELS to enable the existing Pocket TTS worker.")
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
        python = os.environ.get("LIGHTEK_VOICE_PYTHON", sys.executable)
        result = subprocess.run([python, str(worker), "--reference", str(normalized),
                                 "--output", str(output)], input=line.encode("utf-8"),
                                capture_output=True, timeout=180)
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
        if action == "frames":
            data = self.body(10_000_000)
            file = job / "frames.mjpeg"
            with file.open("ab") as frames:
                frames.write(data)
            self.send_json({"bytes": len(data)})
            return
        if action != "finish":
            raise ValueError("Invalid render operation.")
        ffmpeg = executable("ffmpeg")
        if not ffmpeg:
            raise ValueError("Install FFmpeg to export MP4.")
        sound = job / "sound.wav"
        sound.write_bytes(self.body(25_000_000))
        out = job / "cut.mp4"
        run([ffmpeg, "-nostdin", "-y", "-v", "error", "-threads", "2", "-r", "24", "-f",
             "mjpeg", "-i", str(job / "frames.mjpeg"), "-i", str(sound), "-c:v", "libx264",
             "-threads", "2", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart",
             "-shortest", str(out)], timeout=300)
        self.send_data(out.read_bytes(), "video/mp4", filename="Lightek-Studio-Cut.mp4")
        shutil.rmtree(job)

    def append_exr(self, job):
        archive = job / "frames.zip"
        if archive.exists() and archive.stat().st_size > 160_000_000:
            raise ValueError("The EXR archive exceeds the local save limit. Queue a shorter range.")
        number = parse_qs(urlsplit(self.path).query).get("frame", [""])[0]
        if not re.fullmatch(r"[0-9]{1,6}", number):
            raise ValueError("Invalid EXR frame number.")
        data = self.body(80_000_000)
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
    global JOBS
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", default=0, type=int)
    parser.add_argument("--no-browser", action="store_true")
    options = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="lightek-studio-") as JOBS:
        with ThreadingHTTPServer(("127.0.0.1", options.port), StudioHandler) as server:
            url = f"http://127.0.0.1:{server.server_port}/"
            print(url, flush=True)
            if not options.no_browser:
                webbrowser.open(url)
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass


if __name__ == "__main__":
    main()
