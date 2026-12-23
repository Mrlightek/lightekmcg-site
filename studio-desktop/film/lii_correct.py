"""Local LII evaluation.correct. Pixel measurements only, no identity verdict."""

from pathlib import Path
import json
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, sobel


def blur(a, r):
    return gaussian_filter(a, (r, r, 0) if a.ndim == 3 else r, mode="reflect")


def light(rgb):
    return rgb @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)


def correct(source, candidate):
    if source.shape != candidate.shape or source.ndim != 3 or source.shape[2] != 3:
        raise ValueError("Expected aligned RGB rasters")
    scale = min(source.shape[:2]) / 512
    lum = light(source)
    base = blur(lum, 1.0 * scale)
    bands = [base - blur(lum, s * scale) for s in (3, 11)]
    # The edge field includes eyelid contours, folds and expression lines.
    # Preserve detail wherever the model flattened or moved those structures.
    gradients = np.hypot(sobel(base, 0), sobel(base, 1)) / 8
    weights = blur(np.clip(gradients / 12, 0, 1), scale * 2) + 0.08

    # A soft portrait prior keeps the generated backdrop and avoids
    # restoring screenshot borders. It is not a face detector.
    v, u = np.ogrid[
        -1 : 1 : complex(source.shape[0]), -1 : 1 : complex(source.shape[1])
    ]
    radius = np.hypot(u / 0.94, (v - 0.03) / 1.12)
    focus = np.clip((1 - radius) / 0.39, 0, 1).astype(np.float32)
    focus = focus**2 * (3 - 2 * focus)
    region = weights * focus

    def measure(rgb):
        y = light(rgb)
        return float(
            sum(
                np.average(
                    np.abs(blur(y, scale) - blur(y, s * scale) - b), weights=region
                )
                for b, s in zip(bands, (3, 11))
            )
        )

    # Edge-aware smoothing between contours. Reduce sensor noise instead
    # of carrying the photograph's high-frequency grain into the drawing.
    mean = blur(lum, 2.5 * scale)
    variance = np.maximum(blur(lum**2, 2.5 * scale) - mean**2, 0)
    keep = variance / (variance + 160)
    smooth = blur(source, 2.5 * scale)
    paint = smooth + (blur(source, 0.48 * scale) - smooth) * keep[..., None]
    paint += (0.21 * bands[0] + 0.14 * bands[1])[..., None]
    y = light(paint)[..., None]
    paint = y + (paint - y) * 1.12
    # Only transfer broad colour and lighting where the two paintings diverge.
    tone = blur(candidate - source, scale * 13)
    tone = np.clip(tone, -30, 30)
    # Draw the dark side of an edge and glaze broad highlights separately.
    # This keeps eye openings and lip boundaries at the source coordinates.
    ridge = np.minimum(0, blur(lum, 0.62 * scale) - blur(lum, 1.85 * scale))
    highlight = np.maximum(0, base - blur(base, 6 * scale))
    anchor = paint + 0.56 * tone + (0.85 * ridge + 0.42 * highlight)[..., None]
    # Compress midtone transitions with soft, continuous bands.
    value = np.clip(light(anchor), 0, 255)
    glaze = 5 * np.sin(value * np.pi / 23)
    anchor += (glaze + 7 * np.sin(value * np.pi / 255))[..., None]
    anchor += highlight[..., None] * np.array([0.35, 0.15, 0.02], dtype=np.float32)
    disagreement = blur(np.abs(light(candidate) - lum), scale * 3)
    trust = np.exp(-disagreement / 18) * (1 - np.minimum(weights, 0.85))
    # Retain more generated detail in aligned deep shadows, including hair.
    trust = np.maximum(
        trust,
        np.clip((62 - np.maximum(mean, blur(light(candidate), 2.5 * scale))) / 42, 0, 1)
        * 0.92,
    )
    drift = measure(candidate)
    best, score = candidate, drift
    rounds = 0
    for strength in (0.42, 0.65, 0.84, 0.96):
        mix = (focus * strength * (1 - 0.92 * trust))[..., None]
        proposal = np.clip(candidate * (1 - mix) + anchor * mix, 0, 255).round()
        loss = measure(proposal)
        rounds += 1
        if loss >= score:
            break
        best, score = proposal, loss
        if score <= drift * 0.24:
            break
    return best.astype("uint8"), dict(
        operation="evaluation.correct",
        metric="central portrait luminance band error",
        before=round(drift, 3),
        after=round(score, 3),
        iterations=rounds,
        approved=False,
        review="manual",
    )


if __name__ == "__main__":
    folder = Path(sys.argv[1])

    def load(name):
        with Image.open(folder / name) as im:
            return np.asarray(im.convert("RGB"), dtype=np.float32)

    image, report = correct(load("reference.png"), load("candidate.png"))
    Image.fromarray(image).save(folder / "corrected.png")
    print(json.dumps(report))
