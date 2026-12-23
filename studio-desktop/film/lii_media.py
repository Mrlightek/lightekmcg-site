"""CPU frame synthesis and project-local color statistics. No network."""

from pathlib import Path
import json, sys
import numpy as np
from PIL import Image, ImageOps


def session(path):
    sys.path.insert(0, str(Path.home() / ".lightek-studio/lii/depth-python"))
    import onnxruntime as ort

    if ort.__version__ != "1.19.2":
        raise ValueError("Install Studio ONNX runtime")
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 2
    return ort.InferenceSession(str(path), opts, providers=["CPUExecutionProvider"])


def tensor(im):
    return np.asarray(im.convert("RGB"), dtype="float32").transpose(2, 0, 1)[None] / 255


def between(s, a, b, t):
    frame = s.run(None, dict(img0=a, img1=b, timestep=np.array([t], dtype="float32")))[
        0
    ]
    if frame.shape != a.shape or not np.isfinite(frame).all():
        raise ValueError("Invalid video frame")
    return frame.clip(0, 1)


def run(d, mode):
    if mode == "probe":
        s = session(d / "rife.onnx")
        a = np.zeros((1, 3, 96, 128), dtype=np.float32)
        a[:, :, 24:72, 24:72] = 1
        b = np.roll(a, 12, axis=3)
        m = between(s, a, b, 0.5)
        if m.std() < 0.1 or min(np.mean(abs(m - x)) for x in (a, b)) < 0.001:
            raise ValueError("No motion")
        return
    im = Image.open(d / "a.png").convert("RGB")
    if mode == "clip":
        s = session(d / "rife.onnx")
        w, h = im.size
        size = tuple(max(64, 32 * round(12 * x / max(w, h))) for x in (w, h))
        a, b = [
            tensor(ImageOps.pad(x, size))
            for x in (im, Image.open(d / "b.png").convert("RGB"))
        ]
        for i in range(13):
            frame = a if i == 0 else b if i == 12 else between(s, a, b, i / 12)
            Image.fromarray(
                (frame[0].transpose(1, 2, 0) * 255 + 0.5).astype("uint8")
            ).save(d / f"{i:02}.png")
        return
    # Empirical conditional RGB means in luminance bins, trained from approved frames.
    rgb = np.asarray(im, dtype="float32")
    bins = (rgb @ np.array([0.2126, 0.7152, 0.0722], dtype="float32") / 16).clip(0, 15)
    if mode == "learn":
        idx = bins.astype(int).ravel()
        counts = np.bincount(idx, minlength=16)
        sums = [
            np.bincount(idx, weights=x.ravel(), minlength=16)
            for x in rgb.transpose(2, 0, 1)
        ]
        (d / "stats.json").write_text(json.dumps(np.array([counts, *sums]).tolist()))
    elif mode == "grade":
        counts, *sums = np.sum(json.loads((d / "stats.json").read_text()), axis=0)
        valid = counts > 0
        means = np.array(sums)[:, valid] / counts[valid]
        tint = means - means.mean(axis=0)
        target = np.stack(
            [np.interp(bins, np.arange(16)[valid] + 0.5, c) for c in tint], axis=-1
        )
        result = rgb + 0.35 * (target - (rgb - rgb.mean(axis=2, keepdims=True)))
        Image.fromarray(result.clip(0, 255).astype("uint8")).save(d / "grade.png")
    else:
        raise ValueError("Unknown operation")


if __name__ == "__main__":
    run(Path(sys.argv[1]), sys.argv[2])
