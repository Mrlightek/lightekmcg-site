"""Local speech providers and WAV utilities. This module does not depend on Blender."""

from dataclasses import dataclass
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import wave


MODEL_FILES = {
    "lm_flow": "lm_flow.int8.onnx",
    "lm_main": "lm_main.int8.onnx",
    "encoder": "encoder.onnx",
    "decoder": "decoder.int8.onnx",
    "text_conditioner": "text_conditioner.onnx",
    "vocab_json": "vocab.json",
    "token_scores_json": "token_scores.json",
}


@dataclass(frozen=True)
class Speech:
    speaker: str
    text: str
    provider: str
    system_voice: str
    pace: int
    reference: str = ""


def run(args, *, cwd=None, timeout=180):
    try:
        result = subprocess.run([str(arg) for arg in args], cwd=cwd, capture_output=True,
                                text=True, encoding="utf-8", errors="replace", timeout=timeout,
                                check=False)
    except subprocess.TimeoutExpired as error:
        raise ValueError(f"{Path(str(args[0])).name} exceeded its {timeout}-second processing time.") from error
    except OSError as error:
        raise ValueError(f"Could not start {Path(str(args[0])).name}: {error}") from error
    if result.returncode:
        details = (result.stderr or result.stdout).strip().splitlines()
        reason = details[-1][:400] if details else "No diagnostic was returned."
        raise ValueError(f"{Path(str(args[0])).name} failed: {reason}")
    return result.stdout


def audio_details(path):
    try:
        with wave.open(str(path), "rb") as wav:
            frames, rate = wav.getnframes(), wav.getframerate()
            if not frames or not rate or not wav.getnchannels() or not wav.readframes(min(frames, 10)):
                raise ValueError(f"{Path(path).name} has no usable WAV audio.")
            return {
                "duration_seconds": frames / rate,
                "sample_rate": rate,
                "channels": wav.getnchannels(),
                "sample_bytes": wav.getsampwidth(),
            }
    except (wave.Error, EOFError) as error:
        raise ValueError(f"{Path(path).name} is not a supported PCM WAV.") from error


def discover_system():
    if sys.platform == "darwin":
        say = Path("/usr/bin/say")
        afconvert = Path("/usr/bin/afconvert")
        if say.is_file() and afconvert.is_file():
            text = run([say, "-v", "?"], timeout=15)
            names = []
            for line in text.splitlines():
                match = re.match(r"^(.+?)\s+([a-z]{2,3}[_-][A-Z]{2})\s+#", line)
                if match:
                    names.append((match[1].strip(), match[2]))
            return "macOS say", str(say), names
    elif sys.platform.startswith("linux"):
        espeak = shutil.which("espeak-ng") or shutil.which("espeak")
        if espeak:
            return "eSpeak", espeak, [("en-us+m3", "en_US"), ("en-us+f3", "en_US")]
        ffmpeg = find_executable("ffmpeg")
        if ffmpeg and re.search(r"\bflite\b", run([ffmpeg, "-hide_banner", "-filters"], timeout=15)):
            return "FFmpeg Flite", ffmpeg, [(voice, "en_US") for voice in ("awb", "slt", "kal", "kal16", "rms")]
    raise ValueError("System voices require macOS say, Linux eSpeak, or Linux FFmpeg with Flite.")


def pick_system_voice(backend, available, requested):
    if requested not in {"lower", "higher"}:
        if backend != "eSpeak" and requested not in {voice for voice, _ in available}:
            raise ValueError(f'System voice "{requested}" is unavailable. Use List System Voices.')
        return requested
    lower = requested == "lower"
    if backend == "eSpeak":
        return "en-us+m3" if lower else "en-us+f3"
    if backend == "FFmpeg Flite":
        return "awb" if lower else "slt"

    preferences = ("Alex", "Daniel", "Tom", "Fred") if lower else ("Samantha", "Victoria", "Karen", "Moira")
    installed = {voice for voice, _ in available}
    for voice in preferences:
        if voice in installed:
            return voice
    english = [voice for voice, locale in available if locale.startswith("en")]
    if not english:
        raise ValueError("Install an English system voice in macOS, or select another available voice.")
    return english[0 if lower or len(english) == 1 else 1]


def speak_system(system, line, transcript, audio):
    backend, executable, available = system
    choice = pick_system_voice(backend, available, line.system_voice.strip() or "lower")
    if backend == "macOS say":
        aiff = audio.with_suffix(".aiff")
        try:
            run([executable, "-v", choice, "-r", str(line.pace), "-o", aiff, "-f", transcript])
            run(["/usr/bin/afconvert", "-f", "WAVE", "-d", "LEI16", aiff, audio])
        finally:
            aiff.unlink(missing_ok=True)
    elif backend == "eSpeak":
        run([executable, "-v", choice, "-s", str(line.pace), "-w", audio, "-f", transcript])
    else:
        # Use a fixed input filename for the filter expression. Dialogue stays in the file.
        local_dir = transcript.parent
        engine_input = local_dir / "flite-input.txt"
        engine_input.write_text(line.text, encoding="utf-8")
        try:
            run([executable, "-v", "error", "-nostdin", "-f", "lavfi", "-i",
                 f"flite=textfile={engine_input.name}:voice={choice}", "-af", f"atempo={line.pace/165:.5f}",
                 "-ac", "1", "-ar", "22050", "-c:a", "pcm_s16le", audio], cwd=local_dir)
        finally:
            engine_input.unlink(missing_ok=True)
    return backend, choice


def reference_pcm(source, temp):
    source = Path(source)
    if not source.is_file():
        raise ValueError("Choose an existing reference recording for the custom voice.")
    try:
        details = audio_details(source)
        if details["sample_bytes"] == 2:
            return source
    except ValueError:
        pass
    if sys.platform == "darwin" and Path("/usr/bin/afconvert").is_file():
        run(["/usr/bin/afconvert", "-f", "WAVE", "-d", "LEI16", source, temp])
    elif ffmpeg := find_executable("ffmpeg"):
        run([ffmpeg, "-v", "error", "-nostdin", "-i", source, "-ac", "1", "-ar", "24000",
             "-c:a", "pcm_s16le", temp])
    else:
        raise ValueError("Use a 16-bit PCM WAV reference, or install FFmpeg to convert other audio formats.")
    audio_details(temp)
    return temp


def python_executable(value):
    path = Path(value)
    if not path.is_absolute() or not path.is_file():
        raise ValueError("Choose the Python executable in the environment where sherpa-onnx is installed.")
    # Preserve a venv's python symlink path. Resolving it can bypass the venv.
    return path


def pocket_assets(folder):
    directory = Path(folder)
    if not directory.is_absolute() or not directory.is_dir():
        raise ValueError("Choose the extracted Sherpa-ONNX PocketTTS model folder.")
    missing = [file for file in MODEL_FILES.values() if not (directory / file).is_file()]
    if missing:
        raise ValueError("PocketTTS model folder is missing " + ", ".join(missing))
    return directory


def speak_pocket(python_path, folder, threads, jobs, temp):
    worker = Path(__file__).with_name("voice_pocket_worker.py")
    request = temp / "pocket-request.json"
    request.write_text(json.dumps({"directory": str(folder), "threads": threads, "jobs": jobs},
                                  ensure_ascii=False), encoding="utf-8")
    # A single model load serves all queued lines, including lines using different references.
    run([python_path, worker, request], timeout=180 + 40 * len(jobs))


def check_pocket(python_path):
    worker = Path(__file__).with_name("voice_pocket_worker.py")
    return run([python_path, worker, "--check"], timeout=20).strip()


def rhubarb_executable(value):
    if value:
        path = Path(value)
        if not path.is_absolute() or not path.is_file():
            raise ValueError("Choose the Rhubarb executable.")
        return str(path)
    executable = find_executable("rhubarb")
    if not executable:
        raise ValueError("Choose the Rhubarb executable or turn off mouth cue generation.")
    return executable


def mouth_cues(executable, transcript, audio, destination):
    run([executable, "-f", "json", "--extendedShapes", "GHX", "-d", transcript,
         "-o", destination, audio])


def find_executable(name):
    path = shutil.which(name)
    if path:
        return path
    if sys.platform == "darwin":
        for prefix in ("/usr/local/bin", "/opt/homebrew/bin", "/opt/local/bin"):
            candidate = Path(prefix) / name
            if candidate.is_file():
                return str(candidate)
    return None
