"""Verify actual local delivery bytes against the requested film clock."""
import hashlib
import json
import math
import subprocess


def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1048576), b""):
            h.update(block)
    return h.hexdigest()


def inspect_media(path, frames, width, height, audio):
    timeout=min(1800,max(180,frames*4))
    streams = json.loads(
        subprocess.check_output(
            [
                "ffprobe",
                "-v",
                "error",
                "-count_frames",
                "-show_streams",
                "-of",
                "json",
                str(path),
            ],
            timeout=timeout,
        )
    )["streams"]
    tracks = {s["codec_type"]: s for s in streams}
    if width:
        v = tracks.get("video")
        if not v:raise ValueError("Missing picture stream")
        if (v["width"], v["height"], int(v["nb_read_frames"])) != (
            width,
            height,
            frames,
        ):
            raise ValueError("Unexpected picture format or frame count")
        if frames > 1 and v["avg_frame_rate"] != "24/1":
            raise ValueError("Wrong frame rate")
    audio_fields={}
    if audio:
        sound=tracks.get("audio")
        if not sound or int(sound.get("sample_rate",0))!=48000 or sound.get("channels")!=2:
            raise ValueError("Expected a stereo 48 kHz audio mix")
        try:
            seconds=float(sound["duration"])
        except (KeyError,ValueError,TypeError) as exc:
            raise ValueError("Cannot verify audio mix duration") from exc
        # PCM must match to one sample. Allow one frame of codec delay or
        # container rounding for compressed audio.
        tolerance=1/48000 if sound.get("codec_name","").startswith("pcm_") else 1/24
        if not math.isfinite(seconds) or abs(seconds-frames/24)>tolerance:
            raise ValueError("Encoded audio duration does not match the expected cut")
        audio_fields=dict(audioSeconds=seconds,audioChannels=sound["channels"],audioRate=48000)
    subprocess.run(
        ["ffmpeg", "-v", "error", "-xerror", "-i", str(path), "-f", "null", "-"],
        check=True,
        timeout=timeout,
    )
    return dict(
        streams=list(tracks),
        codecs={k: v["codec_name"] for k, v in tracks.items()},
        pixelFormat=tracks.get("video", {}).get("pix_fmt"),
        sha256=digest(path),
        file=path.name,
        bytes=path.stat().st_size,
        **audio_fields,
    )
