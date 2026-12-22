"""Format-specific *local* delivery candidates. No service credentials or upload path."""

import html
import subprocess
import zipfile
import json
import numpy as np
import cv2


def movie_args(profile):
    codec = profile["videoCodec"]
    if codec == "h264":
        return ["-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p"]
    if codec == "hevc":
        return [
            "-c:v",
            "libx265",
            "-x265-params",
            "pools=2:frame-threads=1",
            "-tag:v",
            "hvc1",
            "-crf",
            "17",
            "-pix_fmt",
            "yuv420p10le",
        ]
    if codec in ("prores_4444", "prores_422hq"):
        alpha = codec == "prores_4444"
        return [
            "-c:v",
            "prores_ks",
            "-profile:v",
            "4" if alpha else "3",
            "-pix_fmt",
            "yuva444p10le" if alpha else "yuv422p10le",
        ]
    raise ValueError("Unsupported review encoder")


def package(out, profile, frames, board):
    kind = profile["container"]
    if kind == "wav":
        dest = out / "master.wav"
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-v",
                "error",
                "-i",
                str(out / "mix.wav"),
                "-c:a",
                profile["audioCodec"],
                str(dest),
            ],
            check=True,
            timeout=120,
        )
        return dest
    if kind == "tiff":
        path = out / "master.tiff"
        img = cv2.imread(str(out / "preview.png"), cv2.IMREAD_UNCHANGED)
        if not cv2.imwrite(str(path), img.astype(np.uint16) * 257):
            raise IOError("TIFF encoding failed")
        return path
    if kind not in ("html_bundle", "exr_sequence"):
        raise ValueError("Unsupported package type")
    path = out / "master.zip"
    with zipfile.ZipFile(path, "w", allowZip64=True) as z:
        if kind == "html_bundle":
            if len(board) < 2:
                raise ValueError("Author two or more shots to create branch choices")
            buttons = "".join(
                '<button data-frame="%d">%s</button>'
                % (s["first"], html.escape(s["name"]))
                for s in board
            )
            z.writestr(
                "index.html",
                """<!doctype html><meta charset="utf-8"><title>Lightek Studio</title>
            <style>body{background:#09151f;color:white;max-width:900px;margin:6vh auto;font:18px system-ui}
            video{width:100%}button{font:inherit;padding:12px 18px;border-radius:6px;margin:8px}</style>
            <video controls playsinline src="master.mp4"></video><nav>"""
                + buttons
                + """</nav>
            <script>const v=document.querySelector("video");for(const b of document.querySelectorAll("button"))
            b.onclick=()=>{v.currentTime=Number(b.dataset.frame)/24;v.play()};</script>""",
            )
            z.write(out / "master.mp4", "master.mp4")
            z.writestr("choices.json", json.dumps(board))
        else:
            import OpenImageIO as oiio

            for i in range(frames):
                src = cv2.imread(
                    str(out / ("review-%04d.png" % i)), cv2.IMREAD_UNCHANGED
                )
                rgb = src[:, :, :3][:, :, ::-1].astype(np.float32) / 255
                linear = np.where(
                    rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4
                )
                alpha = (
                    src[:, :, 3].astype(np.float32) / 255
                    if src.shape[2] == 4
                    else np.ones(src.shape[:2], np.float32)
                )
                pixels = np.dstack((linear * alpha[:, :, None], alpha))
                image = oiio.ImageBuf(
                    oiio.ImageSpec(src.shape[1], src.shape[0], 4, oiio.HALF)
                )
                image.set_pixels(
                    oiio.ROI(0, src.shape[1], 0, src.shape[0], 0, 1, 0, 4), pixels
                )
                tmp = out / ("review-%04d.exr" % i)
                if not image.write(str(tmp)):
                    raise IOError(image.geterror())
                restored = oiio.ImageBuf(str(tmp)).get_pixels(oiio.FLOAT)
                if not np.allclose(pixels, restored, atol=0.001):
                    raise ValueError("EXR verification failed")
                z.write(tmp, tmp.name)
                tmp.unlink()
    with zipfile.ZipFile(path) as z:
        if z.testzip() is not None:
            raise ValueError("Corrupted delivery package")
    return path
