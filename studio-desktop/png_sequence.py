"""Verified PNG assembly shared by timeline delivery and the shot worker."""

from fractions import Fraction
import os
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory

from png_verify import SIGNATURE, verify_png
from validate_shot_pipeline import require


def encoding_frames(source, output, ffmpeg, run, rate, *, audio=(), audio_offset=0, size=None, delivery=None):
    """Verify and stage the complete ordered sequence before starting H.264/AAC."""
    output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output.parent, prefix=".png-mux-") as name:
        folder = Path(name)
        count = 0
        for path in source:
            target = folder / f"frame-{count:06d}.png"
            try:
                os.link(path, target)
            except OSError:
                shutil.copyfile(path, target)
            size = verify_png(target, size)
            count += 1
        require(count > 0, "PNG assembly", "no frames to encode")
        duration = f"{float(Fraction(count) / Fraction(rate)):.12f}"
        args = [ffmpeg, "-nostdin", "-v", "error", "-xerror", "-framerate", str(rate), "-threads", "2",
                "-i", str(folder / "frame-%06d.png"),
                "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"]
        for track in audio:
            args.extend(track)
        tracks = [f"[1:a]atrim=duration={duration}[silence]"]
        for index in range(len(audio)):
            tracks.append(f"[{index+2}:a]atrim=start={float(audio_offset):.12f},asetpts=PTS-STARTPTS[a{index}]")
        mixes = "[silence]" + "".join(f"[a{index}]" for index in range(len(audio)))
        graph = ";".join([*tracks, f"{mixes}amix=inputs={1+len(audio)}:duration=first:normalize=0[mix]"])
        options=["-c:v","libx264","-threads","2","-pix_fmt","yuv420p","-c:a","aac","-movflags","+faststart"]
        if delivery:
            from film.lmmi_delivery import encoding
            ext,options=encoding(**delivery)
            require(output.suffix=="."+ext,"PNG assembly","Container mismatch")
        planned = folder / ("video"+output.suffix)
        run([*args, "-filter_complex_threads", "1", "-filter_complex", graph, "-map", "0:v:0", "-map", "[mix]",
             "-t", duration, *options, str(planned)])
        planned.replace(output)
    return count


def store_frame_batch(job, start, data):
    """Store a browser delivery batch with a big-endian byte count before each PNG."""
    view = memoryview(data)
    frames = []
    offset = 0
    while offset < len(view):
        require(offset + 4 <= len(view) and len(frames) < 16, "PNG delivery", "invalid frame batch")
        length = int.from_bytes(view[offset:offset + 4], "big")
        offset += 4
        require(length >= 45 and offset + length <= len(view) and view[offset:offset + 8] == SIGNATURE,
                "PNG delivery", "invalid PNG frame payload")
        frames.append(view[offset:offset + length])
        offset += length
    require(frames and 0 <= start <= 1_000_000 - len(frames), "PNG delivery", "invalid frame batch range")
    written = []
    try:
        for index, frame in enumerate(frames, start):
            target = job / f"frame-{index:06d}.png"
            with target.open("xb") as handle:
                written.append(target)
                handle.write(frame)
    except OSError:
        for target in written:
            target.unlink(missing_ok=True)
        raise
