"""Verified PNG assembly shared by timeline delivery and the shot worker."""

from fractions import Fraction
import os
from pathlib import Path
import shutil
import struct
from tempfile import TemporaryDirectory
import zlib

from validate_shot_pipeline import require


SIGNATURE = b"\x89PNG\r\n\x1a\n"


def verify_png(path, size=None):
    """Check a non-interlaced 8-bit RGB/RGBA PNG, including its full compressed stream."""
    def checked(condition, message):
        require(condition, path.name, message)

    dimensions = None
    decoder = zlib.decompressobj()
    row = b"", 0, 0  # remaining row data, scanline length, total decompressed bytes
    with path.open("rb") as source:
        checked(source.read(8) == SIGNATURE, "invalid PNG signature")
        while True:
            header = source.read(8)
            checked(len(header) == 8, "truncated PNG chunk")
            length, kind = struct.unpack(">I4s", header)
            checked(length <= 64 * 1024 * 1024, "PNG chunk exceeds the frame budget")
            data = source.read(length)
            crc = source.read(4)
            checked(len(data) == length and len(crc) == 4, "truncated PNG chunk")
            checked(zlib.crc32(data, zlib.crc32(kind)) == int.from_bytes(crc, "big"), "invalid PNG checksum")
            if dimensions is None:
                checked(kind == b"IHDR" and length == 13, "missing PNG header")
                width, height, bits, color, compression, filter_method, interlace = struct.unpack(">IIBBBBB", data)
                dimensions = width, height
                checked(width > 0 and height > 0 and width * height <= 32 * 1024 * 1024, "invalid PNG dimensions")
                checked(size is None or size == dimensions, "PNG dimensions do not match sequence")
                checked(bits == 8 and color in (2, 6) and compression == filter_method == interlace == 0,
                        "expected an 8-bit RGB or RGBA PNG")
                row = b"", width * (3 if color == 2 else 4) + 1, 0
            elif kind == b"IDAT":
                leftover, stride, total = row
                while data:
                    try:
                        part = decoder.decompress(data, 65536)
                    except zlib.error as exc:
                        raise ValueError(f"{path.name}: invalid PNG image data") from exc
                    data = decoder.unconsumed_tail
                    total += len(part)
                    checked(total <= stride * dimensions[1] and not decoder.unused_data, "invalid PNG scanline count")
                    scanlines = leftover + part
                    end = len(scanlines) // stride * stride
                    checked(all(value <= 4 for value in scanlines[:end:stride]), "invalid PNG scanline filter")
                    leftover = scanlines[end:]
                row = leftover, stride, total
            elif kind == b"IEND":
                checked(length == 0 and decoder.eof and row[2] == row[1] * dimensions[1] and not source.read(1),
                        "incomplete PNG image data")
                return dimensions
            else:
                checked(kind[0] & 32 or kind == b"PLTE", "unsupported critical PNG chunk")


def encoding_frames(source, output, ffmpeg, run, rate, *, audio=(), audio_offset=0, size=None):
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
        planned = folder / "video.mp4"
        run([*args, "-filter_complex_threads", "1", "-filter_complex", graph, "-map", "0:v:0", "-map", "[mix]",
             "-t", duration, "-c:v", "libx264", "-threads", "2", "-pix_fmt", "yuv420p", "-c:a", "aac",
             "-movflags", "+faststart", str(planned)])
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
