"""Local single-view portrait analysis. No network, training or reference library."""

from PIL import Image, ImageFilter
import numpy as np


def analyse(image):
    im = image.convert("RGB")
    im.thumbnail((320, 320))
    w, h = im.size
    rgb = np.asarray(im, dtype=float)
    r, g, b = rgb.transpose(2, 0, 1)
    skin = (r > 1.08 * g) & (g > b * 0.99) & (r - b > 14) & (g > 19)
    light = 0.25 * r + 0.6 * g + 0.15 * b

    def blur(a, size):
        return np.asarray(
            Image.fromarray(np.uint8(a)).filter(ImageFilter.GaussianBlur(float(size))),
            float,
        )

    warm = blur(skin * 255, w * 0.041) / 255
    # Bright sclera against a darker iris, surrounded by warm facial tissue.
    radius = max(2, int(0.022 * w))
    lo = np.asarray(
        Image.fromarray(np.uint8(light)).filter(ImageFilter.MinFilter(radius * 2 + 1)),
        float,
    )
    score = (
        (b - blur(b, w * 0.021)).clip(0)
        * warm
        * np.clip((light - lo - 40) / 100, 0, 1)
        * np.clip((g - 100) / 65, 0, 1)
        * np.clip((b / r.clip(1) - 0.52) * 4, 0, 1)
    )
    score *= (
        np.roll(warm, -radius * 2, 0)
        * np.roll(warm, radius * 2, 1)
        * np.roll(warm, -radius * 2, 1)
    )
    score[: int(0.12 * h)] = score[int(0.78 * h) :] = 0
    score[:, : int(0.1 * w)] = score[:, int(0.9 * w) :] = 0
    hits = []
    for _ in range(50):
        y, x = map(int, np.unravel_index(score.argmax(), score.shape))
        if score[y, x] < 3:
            break
        hits.append((x, y, float(score[y, x])))
        d = max(2, int(w * 0.039))
        score[max(0, y - d) : y + d, max(0, x - d) : x + d] = 0
    pairs = [
        (np.sqrt(a * b), x, y, u, v)
        for x, y, a in hits
        for u, v, b in hits
        if 0.09 * w < u - x < 0.42 * w and abs(y - v) < 0.42 * (u - x)
    ]
    if not pairs or max(pairs)[0] < 9:
        raise ValueError(
            "No reliable eye pair. Use Adjust points or a clearer portrait."
        )
    _, x, y, u, v = max(pairs)
    span = u - x
    Y, X = np.indices((h, w))

    def pupil(x, y):
        mask = ((X - x) ** 2 + 2 * (Y - y) ** 2) < (0.16 * span) ** 2
        weight = mask * (np.percentile(light[mask], 50) - light).clip(0) ** 2
        if weight.sum() < 1:
            return x, y
        return tuple(np.average(a, weights=weight) for a in (X, Y))

    left, right = pupil(x, y), pupil(u, v)
    cx, cy = np.mean([left, right], axis=0)
    gap = np.linalg.norm(np.subtract(right, left))
    tilt = (right[1] - left[1]) / gap
    if gap < 0.07 * w or cy + gap * 1.12 >= h:
        raise ValueError("Include the entire chin in the portrait.")
    # Trace contiguous bands of skin and hair with a limited change per scanline.
    mask = blur(((light < 86) | (r > g * 1.065) & (r > b + 11)) * 255, 1) > 105

    def edges(row, c):
        on = np.where(mask[int(row)])[0]
        runs = np.split(on, np.where(np.diff(on) > max(2, 0.095 * gap))[0] + 1)
        return next(
            ((a[0], a[-1]) for a in runs if len(a) > 1 and a[0] <= c <= a[-1]), None
        )

    a, b = edges(cy, cx) or (cx - gap * 1.1, cx + gap * 1.1)
    head = []
    step = max(1, gap * 0.067)
    for row in np.arange(cy, max(0, cy - gap * 2.65), -step):
        edge = edges(row, (a + b) / 2)
        if edge is None or edge[1] - edge[0] < gap * 0.6:
            break
        a, b = np.clip(edge, [a - step, b - 2 * step], [a + 2 * step, b + step])
        head.append([row, a + gap * 0.045, b - gap * 0.045])
    if len(head) < 6:
        raise ValueError("Include hair and forehead in the portrait.")
    head.reverse()
    a, b = head[0][1:]
    head.insert(
        0,
        [max(0, head[0][0] - step), (a + b) / 2 - gap * 0.13, (a + b) / 2 + gap * 0.13],
    )
    # Suppress dark background runs connected to hair near the crown.
    crown = np.asarray(head)
    center = np.median(crown[len(head) // 3 :, :][:, 1:].mean(1))
    radius = np.median(crown[:, 2] - crown[:, 1]) * 0.51
    top = head[0][0] + step
    height = cy - top
    bounded = []
    for row, a, b in head[2:]:
        t = (row - top) / height
        limit = radius * np.sqrt(1 - max(0, 1 - t * 1.65) ** 2)
        if t < 0.62:
            a = max(a, center - limit)
            b = min(b, center + limit)
        if b - a > step:
            bounded.append([row, a, b])
    if len(bounded) < 4:
        raise ValueError("Uncertain crown. Check the outline.")
    head = bounded
    a, b = head[-1][1:]
    for t in np.arange(0.08, 0.81, 0.08):
        row = cy + t * gap
        edge = edges(row, cx)
        if edge:
            a, b = np.clip(edge, [a - step, b - step], [a + step, b])
        head.append([row, a + gap * 0.045, b - gap * 0.045])
    # Use the contiguous skin run through the mouth to trim clothing and backdrop.
    mask = blur(skin * 255, 0.7) > 120
    cheeks = [[a, cy + gap * 0.42], [b, cy + gap * 0.42]]
    # Estimate the mouth seam from a horizontal dark ridge below the nose.
    mid = cx - tilt * gap
    band = (abs(X - mid) < 0.33 * gap) & (Y > cy + 0.84 * gap) & (Y < cy + 1.33 * gap)
    response = (band * (blur(light, 0.09 * gap) - light)).sum(1)
    my = float(response.argmax()) if response.max() > 0 else cy + gap
    mx = mid
    chin = min(h - 1, my + gap * 0.5)
    head = [q for q in head if q[0] < cy + 0.46 * gap]
    a, b = head[-1][1:]
    jaw = None
    for row in np.linspace(head[-1][0], chin, 17)[1:]:
        t = max(0, (row - my) / (chin - my))
        edge = edges(row, mx)
        if edge:
            a, b = np.clip(edge, [a - step, b - 2 * step], [a + 2 * step, b])
        low = max(a + 0.069 * gap, mx - gap * (0.85 - 0.73 * t * t))
        high = min(b - 0.018 * gap, mx + gap * (1.57 - 1.23 * t**1.5))
        if low >= high:
            raise ValueError("Check chin and jaw visibility.")
        head.append([row, low, high])
        if jaw is None and row >= my:
            jaw = [[low, my], [high, my]]
    # Round the crown and suppress isolated jumps in the silhouette.
    for _ in range(3):
        smoothed = np.asarray(head)
        smoothed[1:-1, 1:] = (
            smoothed[:-2, 1:] + smoothed[1:-1, 1:] * 2 + smoothed[2:, 1:]
        ) / 4
        head = smoothed.tolist()
    y, a, b = head[0]
    head.insert(
        0, [y - step * 0.55, (a + b) / 2 - 0.14 * gap, (a + b) / 2 + 0.14 * gap]
    )

    def normalized(rows):
        return (np.array(rows) / [h, w, w]).clip(0, 1).tolist()

    shoulders = []
    for t in np.linspace(0, 1, 18):
        row = cy + 0.45 * gap + t * (h - 1 - cy - 0.45 * gap)
        center = cx + tilt * gap * 2.4
        half = gap * (0.64 + 1.65 * t**0.94)
        shoulders.append([row, center - half, center + half])
    nx = cx - 0.64 * tilt * gap
    # Refine the nose using paired alar shadows near the expected nose base.
    contrast = blur(light, gap * 0.10) - blur(light, gap * 0.023)
    nose = []
    for sign in (-1, 1):
        prior = nx + sign * 0.26 * gap
        ny = cy + 0.64 * gap + sign * 0.2 * gap * tilt
        weight = contrast.clip(0) * np.exp(
            -((X - prior) ** 2 + (Y - ny) ** 2) / (0.095 * gap) ** 2
        )
        if weight.sum() > 1:
            prior, ny = [np.average(q, weights=weight) for q in (X, Y)]
        nose.append([prior, ny])
    if min(q[1] for q in nose) <= cy or max(q[1] for q in nose) >= my:
        raise ValueError("Check the nose and mouth landmarks.")
    points = [left, right, *cheeks, *jaw, *nose]
    return dict(
        mode="portrait-bust",
        method="local-photo/1",
        points=(np.array(points) / [w, h]).clip(0, 1).tolist(),
        portrait=dict(head=normalized(head), shoulders=normalized(shoulders)),
    )


def pigment(image, fit):
    """Reduce low frequency luminance on skin while retaining local detail."""
    im = image.convert("RGB")
    w, h = im.size
    rgb = np.array(im, dtype=np.float32)
    r, g, b = rgb.transpose(2, 0, 1)
    a, c = np.asarray(fit["points"][:2]) * [w, h]
    gap = np.linalg.norm(c - a)
    Y, X = np.ogrid[:h, :w]
    cx, cy = (a + c) / 2
    skin = (
        (r > g * 1.045)
        & (r > b * 1.11)
        & (g > 18)
        & (g > b * 0.9)
        & (
            ((X - cx) / (gap * 1.26)) ** 2 + ((Y - cy - 0.32 * gap) / (1.24 * gap)) ** 2
            < 1
        )
    )
    for x, y in (a, c):
        skin &= ((X - x) ** 2 + 3 * (Y - y) ** 2) > (gap * 0.2) ** 2
    if skin.sum() < gap**2 * 0.2:
        return im
    light = 0.25 * r + 0.6 * g + 0.15 * b

    def smooth(x, k):
        return np.asarray(
            Image.fromarray(x.astype("uint8")).filter(
                ImageFilter.GaussianBlur(float(k * gap))
            ),
            np.float32,
        )

    local = smooth(light * skin, 0.23) * 255 / smooth(255 * skin, 0.23).clip(1)
    gain = (np.median(light[skin]) / local.clip(1)) ** 0.72
    rgb *= (1 + (gain.clip(0.78, 1.46) - 1) * smooth(255 * skin, 0.085) / 255)[
        :, :, None
    ]
    return Image.fromarray(rgb.clip(0, 255).astype("uint8"))


def prepare(url, fit):
    from base64 import b64decode, b64encode
    from io import BytesIO

    if not url.startswith("data:image/png;base64,") or len(url) > 3000000:
        raise ValueError("Select a smaller PNG portrait.")
    image = Image.open(
        BytesIO(b64decode(url.split(",")[1], validate=True)), formats=["PNG"]
    )
    if not 24 <= min(image.size) <= max(image.size) <= 1600:
        raise ValueError("Invalid portrait dimensions.")
    if not fit.get("points"):
        fit = analyse(image)
    if not fit.get("portrait") and fit.get("method") not in (None, "manual"):
        # Keep the host's measurements for native or illustrated references.
        # Use the photo contour only when independent eye positions agree.
        try:
            candidate = analyse(image)
        except ValueError:
            candidate = None
        if candidate:
            eyes = np.asarray(fit["points"][:2], float)
            if (
                eyes.shape == (2, 2)
                and np.max(np.abs(eyes - np.asarray(candidate["points"][:2]))) < 0.035
            ):
                fit = dict(fit, portrait=candidate["portrait"])
    if not fit.get("portrait"):
        return url, fit
    points = np.asarray(fit["points"], float)
    if (
        points.shape != (8, 2)
        or not np.isfinite(points).all()
        or np.any((points < 0) | (points > 1))
    ):
        raise ValueError("Invalid portrait landmarks.")
    out = BytesIO()
    corrected = pigment(image, fit)
    corrected.save(out, "PNG")
    fmt = "png"
    if out.tell() > 2000000:
        out = BytesIO()
        corrected.save(out, "JPEG", quality=94)
        fmt = "jpeg"
    return "data:image/" + fmt + ";base64," + b64encode(out.getvalue()).decode(), fit
