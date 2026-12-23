"""Isolated CPU image operators used with Studio's managed film Python."""

import json
import sys
from pathlib import Path
from PIL import Image, ImageFilter, ImageOps
import numpy as np
from scipy import ndimage as nd


def apply(root, spec):
    with Image.open(root / "image.png") as im:
        im.load()
        im = im.convert("RGBA")
    kind = spec["kind"]
    if kind == "denoise":
        return im.filter(ImageFilter.MedianFilter(3))
    if kind == "restore":
        return im.filter(ImageFilter.UnsharpMask(1.6, 135, 4))
    if kind == "upscale":
        size = tuple(spec["tiles"]["output"])
        if max(size) > 1024 or min(size) < 1:
            raise ValueError("preview dimensions")
        return im.resize(size, Image.Resampling.LANCZOS)
    if kind == "outpaint":
        w, h = spec["expand"]
        if max(w, h) > 1024:
            raise ValueError("preview dimensions")
        y, x = h - im.height, w - im.width
        return Image.fromarray(
            np.pad(
                np.asarray(im),
                ((y // 2, y - y // 2), (x // 2, x - x // 2), (0, 0)),
                mode="reflect",
            )
        )
    if kind == "inpaint":
        mask = np.array(spec["values"], dtype=np.uint8).reshape(im.height, im.width)
        if mask.min() > 0:
            raise ValueError("no unmasked pixels")
        ids = nd.distance_transform_edt(
            mask > 0, return_distances=False, return_indices=True
        )
        fill = Image.fromarray(np.asarray(im)[tuple(ids)]).filter(
            ImageFilter.GaussianBlur(2)
        )
        return Image.composite(fill, im, Image.fromarray(mask))
    if kind == "matte":
        data = np.asarray(im, dtype="float32")
        region = np.linalg.norm(data[:, :, :3] - data[0, 0, :3], axis=2) < 42
        seed = np.zeros_like(region)
        seed[0, 0] = True
        bg = nd.binary_propagation(seed, mask=region)
        if bg.mean() < 0.01 or bg.mean() > 0.98:
            raise ValueError("need a contrasting backdrop")
        im.putalpha(Image.fromarray(np.where(bg, 0, data[:, :, 3]).astype("uint8")))
        return im
    if kind == "relight":
        direction = spec["lighting"]
        x = np.linspace(-1, 1, im.width)[None, :]
        y = np.linspace(-1, 1, im.height)[:, None]
        gain = {"left": -x, "right": x, "top": -y, "bottom": y}[direction]
        a = np.asarray(im, dtype="float32")
        a[:, :, :3] *= 1 + 0.38 * gain[:, :, None]
        return Image.fromarray(np.clip(a, 0, 255).astype("uint8"))
    if kind == "depth":
        sys.path.insert(0, str(Path.home() / ".lightek-studio/lii/depth-python"))
        import onnxruntime as ort

        options = ort.SessionOptions()
        options.intra_op_num_threads = 2
        session = ort.InferenceSession(
            str(root / "depth.onnx"), options, providers=["CPUExecutionProvider"]
        )
        w, h = [max(56, 14 * round(28 * d / max(im.size))) for d in im.size]
        rgb = (
            np.asarray(
                im.convert("RGB").resize((w, h), Image.Resampling.BICUBIC),
                dtype="float32",
            )
            / 255
        )
        tensor = (
            ((rgb - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225])
            .astype("float32")
            .transpose(2, 0, 1)[None]
        )
        a = session.run(None, {"pixel_values": tensor})[0][0]
        if not np.isfinite(a).all() or np.ptp(a) < 1e-5:
            raise ValueError("invalid relative depth")
        return (
            Image.fromarray(((a - a.min()) * 255 / np.ptp(a)).astype("uint8"))
            .resize(im.size)
            .convert("RGB")
        )
    if kind == "fit":
        return ImageOps.pad(im.convert("RGB"), tuple(spec["size"]), color="#eeeeee")
    raise ValueError("unsupported operator")


if __name__ == "__main__":
    root = Path(sys.argv[1])
    apply(root, json.loads((root / "spec.json").read_text())).save(root / "result.png")
