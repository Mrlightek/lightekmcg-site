"""Bounded grayscale portrait tracing for the local Studio worker."""

from base64 import b64decode, b64encode
from collections import deque
from statistics import median
from math import cos, hypot, pi, sin


def background_mask(rgba, w, h):
    """Flood a consistent photo backdrop from the image edges."""
    border = [*range(w), *range((h - 1) * w, h * w)]
    border += [i for y in range(1, h - 1) for i in (y * w, y * w + w - 1)]
    color = [median(rgba[i * 4 + c] for i in border) for c in range(3)]

    def close(i):
        return sum((rgba[i * 4 + c] - color[c]) ** 2 for c in range(3)) <= 35**2

    seeds = [i for i in border if close(i)]
    if len(seeds) < 0.55 * len(border):
        return None
    mask = bytearray([255]) * (w * h)
    queue = deque(seeds)
    for i in seeds:
        mask[i] = 0
    while queue:
        i = queue.popleft()
        x, y = i % w, i // w
        for j in (
            i - 1 if x else i,
            i + 1 if x < w - 1 else i,
            i - w if y else i,
            i + w if y < h - 1 else i,
        ):
            if mask[j] and close(j):
                mask[j] = 0
                queue.append(j)
    foreground = mask.count(255) / len(mask)
    return bytes(mask) if 0.08 <= foreground <= 0.94 else None


def fit_portrait(request):
    w, h = request["width"], request["height"]
    if (
        type(w) is not int
        or type(h) is not int
        or not 24 <= min(w, h) <= max(w, h) <= 192
    ):
        raise ValueError(
            "Portrait analysis requires a sample between 24 and 192 pixels per side."
        )
    rgba = b64decode(request["pixels"], validate=True)
    if len(rgba) != w * h * 4:
        raise ValueError("The portrait sample is incomplete.")

    gray = [
        (54 * r + 183 * g + 19 * b) / 256
        for r, g, b in zip(rgba[::4], rgba[1::4], rgba[2::4])
    ]
    alpha = rgba[3::4]
    transparent = sum(a < 32 for a in alpha) > w * h * 0.06
    mask = None if transparent else background_mask(rgba, w, h)
    if mask:
        alpha, transparent = mask, True
    solid = [i for i, a in enumerate(alpha) if a > 128]
    if len(solid) < w * h * 0.07:
        return None
    # An integral image keeps the contrast search independent of photo size.
    stride = w + 1
    integral = [0.0] * (stride * (h + 1))
    for y in range(h):
        total = 0
        for x in range(w):
            total += gray[y * w + x]
            i = (y + 1) * stride + x + 1
            integral[i] = total + integral[i - stride]

    def mean(x, y, rx, ry):
        a, b = max(0, x - rx), min(w, x + rx + 1)
        c, d = max(0, y - ry), min(h, y + ry + 1)
        return (
            integral[d * stride + b]
            - integral[c * stride + b]
            - integral[d * stride + a]
            + integral[c * stride + a]
        ) / ((b - a) * (d - c))

    def xy(point):
        if (
            not isinstance(point, list)
            or len(point) != 2
            or not all(type(v) in (int, float) and 0 <= v <= 1 for v in point)
        ):
            raise ValueError("The portrait landmark coordinates are invalid.")
        return point[0] * (w - 1), point[1] * (h - 1)

    casting = request.get("purpose") == "casting"
    native = request.get("landmarks")
    if native:
        if len(native["eyes"]) != 2 or not 3 <= len(native["mouth"]) <= 32:
            raise ValueError("The portrait landmark paths are incomplete.")
        eyes = sorted(map(xy, native["eyes"]))
        mouth = sorted(map(xy, native["mouth"]))
    else:
        # Look for bilateral dark features surrounded by lighter facial detail.
        left, right, top = (
            min(i % w for i in solid),
            max(i % w for i in solid),
            min(i // w for i in solid),
        )
        span = right - left
        contrast_x = max(2, round(span * 0.035))
        contrast_y = max(2, round(span * 0.028))
        lo, hi = (
            max(2, round(top + span * 0.18)),
            min(
                h - 2,
                round(
                    top
                    + (
                        min(h * 0.72, span * 0.86)
                        if casting
                        else min(h * 0.59, span * 0.63)
                    )
                ),
            ),
        )
        candidates = [[], []]
        face_widths = {}
        for y in range(lo, hi):
            if transparent:
                row = [x for x in range(w) if alpha[y * w + x] > 224]
                if len(row) < span * 0.28:
                    continue
                row_left, row_right = row[0], row[-1]
            else:
                row_left, row_right = left, right
            row_span = row_right - row_left
            face_widths[y] = row_span
            inset = 0.06 if casting else 0.19 if transparent else 0.16
            for x in range(
                max(2, round(row_left + row_span * inset)),
                min(w - 2, round(row_right - row_span * inset)),
            ):
                if alpha[y * w + x] < 224:
                    continue
                score = mean(x, y, contrast_x * 2, contrast_y * 2) - mean(x, y, 1, 1)
                if score > 11 or (casting and mean(x, y, 2, 0) - gray[y * w + x] > 12):
                    candidates[int(x > (row_left + row_right) / 2)].append(
                        (score, x, y)
                    )
        if casting:
            # A pupil is a local trough between brighter sides of the eye.
            # Reject extended dark seams such as clothing and hat stripes.
            for side in range(2):
                scored = []
                for _, x, y in candidates[side]:
                    radius = max(2, round(face_widths[y] * 0.064))
                    center = gray[y * w + x]
                    if (
                        x < radius + 1
                        or x >= w - radius - 1
                        or y + radius >= h
                        or y < radius
                    ):
                        continue
                    left_light = mean(x - radius, y, 1, 0)
                    right_light = mean(x + radius, y, 1, 0)
                    delta = min(left_light, right_light) - center
                    peaks = (
                        min(
                            max(
                                gray[y * w + x + j * sign] for j in range(1, radius + 1)
                            )
                            for sign in (-1, 1)
                        )
                        - center
                    )
                    if radius > 4:
                        peaks = 0
                    if peaks > 30:
                        delta = max(delta, peaks)
                    if delta < 8:
                        continue
                    below = mean(x, y + radius, 1, 1) - center
                    above = mean(x, y - radius, 1, 1) - center
                    if min(below, above) < 3 and peaks < 30:
                        continue
                    scored.append((delta + 0.35 * (below + above), x, y))
                candidates[side] = scored
        pairs = []
        candidates = [sorted(side, reverse=True)[:140] for side in candidates]
        for ls, lx, ly in candidates[0]:
            for rs, rx, ry in candidates[1]:
                gap = rx - lx
                width = (face_widths[ly] + face_widths[ry]) / 2
                if width * 0.23 <= gap <= width * 0.58 and abs(ly - ry) <= gap * 0.22:
                    score = min(ls, rs) + 0.45 * (ls + rs) - abs(ly - ry) * 1.4
                    score -= abs((lx + rx) / 2 - (left + right) / 2) * 0.75
                    score -= abs(gap - width * 0.38) * 0.8
                    pairs.append((score, (lx, ly), (rx, ry)))
        if not pairs:
            return None
        for _, a, b in sorted(pairs, reverse=True)[:24]:
            eyes = [a, b]
            gap = b[0] - a[0]
            cx, ey = round((a[0] + b[0]) / 2), (a[1] + b[1]) / 2
            if casting and (gap < 10 or ey + gap * 1.05 >= h):
                continue
            half = max(2, round(gap * 0.34))
            mouth_scores = []
            for y in range(
                round(ey + gap * (0.57 if casting else 0.47)),
                min(h - 2, round(ey + gap * 1.08)),
            ):
                score = mean(cx, y, half, max(2, round(gap * 0.13))) - mean(
                    cx, y, half, 0
                )
                if alpha[y * w + cx] > 224:
                    mouth_scores.append((score, y))
            if not mouth_scores:
                continue
            contrast, middle = max(mouth_scores)
            if contrast < 6:
                continue
            mouth = []
            for i in range(9):
                x = cx - half + round(2 * half * i / 8)
                y = max(
                    range(max(1, middle - 2), min(h - 1, middle + 3)),
                    key=lambda y: (
                        mean(x, y, 1, 3) - mean(x, y, 1, 0) - abs(y - middle) * 2
                    ),
                )
                mouth.append((x, y))
            break
        else:
            return None

    gap = eyes[1][0] - eyes[0][0]
    mx, my = mouth[len(mouth) // 2]
    ey = (eyes[0][1] + eyes[1][1]) / 2
    if gap < w * 0.09 or my - ey < gap * 0.23 or my - ey > gap * 1.55:
        return None
    if (
        not 0.02 * w < mouth[-1][0] - mouth[0][0]
        or abs(mx - (eyes[0][0] + eyes[1][0]) / 2) > gap * 0.55
    ):
        return None
    cx = (eyes[0][0] + eyes[1][0]) / 2
    cy = ey + (my - ey) * 0.17
    rx = gap * 1.30
    top_radius = gap * 1.60
    bottom_radius = my - cy + gap * 0.63

    def sample(x, y):
        ix, iy = round(x), round(y)
        if 0 <= ix < w and 0 <= iy < h:
            i = iy * w + ix
            return gray[i], alpha[i]
        return 0.0, 0

    outline = []
    for i in range(32):
        angle = 2 * pi * i / 32
        dx = cos(angle) * rx
        dy = sin(angle) * (bottom_radius if sin(angle) > 0 else top_radius)
        # Search near the expected face perimeter for a silhouette or luminance edge.
        best = (0, 1.0)
        step = 1.75 / max(1, hypot(dx, dy))
        for j in range(48):
            radius = 0.72 + j * 0.015
            inner, ia = sample(cx + dx * (radius - step), cy + dy * (radius - step))
            outer, oa = sample(cx + dx * (radius + step), cy + dy * (radius + step))
            edge = (ia - oa) * 0.8 if transparent else abs(inner - outer) if oa else 0
            score = edge - (24 if transparent else 62) * abs(radius - 1) - 11
            if score > best[0]:
                best = score, radius
        outline.append(best[1])

    # Smooth isolated edge picks and keep a small transparent margin around the mesh.
    def normalized(x, y):
        return [
            round(max(0, min(1, x / (w - 1))), 5),
            round(max(0, min(1, y / (h - 1))), 5),
        ]

    boundary = []
    for i, radius in enumerate(outline):
        angle = 2 * pi * i / len(outline)
        r = (outline[i - 1] + 2 * radius + outline[(i + 1) % len(outline)]) / 4
        boundary.append(
            normalized(
                cx + cos(angle) * rx * r,
                cy + sin(angle) * (bottom_radius if sin(angle) > 0 else top_radius) * r,
            )
        )
    result = {
        "outline": boundary,
        "eyes": [normalized(*point) for point in eyes],
        "mouth": [normalized(*point) for point in mouth],
        "center": normalized(cx, cy),
    }
    if mask:
        result["mask"] = b64encode(mask).decode("ascii")
    if casting:
        # Measure the jaw and cheeks where the outline crosses each row.
        # Use actual native contours when available, and keep raster estimates
        # separate from native measurements.
        contour = boundary

        def region(name):
            points = (native or {}).get(name, [])
            if not isinstance(points, list) or len(points) > 100:
                raise ValueError("Invalid feature contour")
            return [normalized(*xy(p)) for p in points]

        face = region("contour")
        if len(face) >= 6:
            contour = face

        def section(level):
            row = level / (h - 1)
            edges = list(zip(contour, contour[1:]))
            if contour is boundary:
                edges.append((contour[-1], contour[0]))
            xs = [
                ax + (bx - ax) * (row - ay) / (by - ay)
                for (ax, ay), (bx, by) in edges
                if (ay > row) != (by > row)
            ]
            if len(xs) < 2:
                return []
            return [[min(xs), row], [max(xs), row]]

        cheeks = section(ey + 0.36 * (my - ey))
        jaw = section(my)
        nose = region("nose")
        if len(nose) < 2:
            # Look for paired nostril shadows between the eyes and mouth.
            choices = []
            for yy in range(round(ey + 0.40 * (my - ey)), round(ey + 0.81 * (my - ey))):
                for xx in range(round(cx - 0.35 * gap), round(cx + 0.35 * gap) + 1):
                    if 2 <= xx < w - 2 and 2 <= yy < h - 2:
                        score = (
                            mean(xx, yy, max(2, round(gap * 0.14)), 2)
                            - gray[yy * w + xx]
                        )
                        if score > 6:
                            choices.append((score, xx, yy))
            candidates = sorted(choices, reverse=True)[:48]
            pairs = [
                (
                    min(a, b)
                    + 0.2 * (a + b)
                    - abs(ya - yb) * 4
                    - abs((xa + xb) / 2 - cx),
                    xa,
                    xb,
                    (ya + yb) / 2,
                )
                for a, xa, ya in candidates
                for b, xb, yb in candidates
                if 0.19 * gap <= xb - xa <= 0.51 * gap
                and abs(ya - yb) <= max(1, 0.09 * gap)
                and xa < cx < xb
            ]
            if pairs:
                _, xa, xb, yn = max(pairs)
                nose = [
                    normalized(xa - 0.075 * gap, yn),
                    normalized(xb + 0.075 * gap, yn),
                ]
        if len(nose) >= 2:
            nose = [min(nose), max(nose)]
        result["features"] = dict(
            method="vision" if native else "contrast", cheeks=cheeks, jaw=jaw, nose=nose
        )
        if native:
            # Use measured apertures only. Synthesized lid ellipses must
            # never be treated as observations of the subject.
            def aperture(path):
                points = list(map(xy, path))
                height = max(y for x, y in points) - min(y for x, y in points)
                width = max(x for x, y in points) - min(x for x, y in points)
                return height / max(1, width)

            ratios = {}
            lids = native.get("lids", [])
            if (
                isinstance(lids, list)
                and len(lids) == 2
                and all(isinstance(lid, list) and 6 <= len(lid) <= 24 for lid in lids)
            ):
                openings = [aperture(lid) for lid in lids]
                if min(openings) > 0.12 and max(openings) < 0.65:
                    ratios["eyes"] = round(
                        max(0.78, min(1.18, sum(openings) / 0.70)), 2
                    )
            lips = region("outerLips")
            if len(lips) >= 6:
                fullness = aperture(lips)
                if 0.11 < fullness < 0.56:
                    ratios["lips"] = round(max(0.78, min(1.25, fullness / 0.32)), 2)
            result["features"]["ratios"] = ratios
    if native and isinstance(native.get("lids"), list) and len(native["lids"]) == 2:
        if all(6 <= len(lid) <= 24 for lid in native["lids"]):
            lids = [[normalized(*xy(point)) for point in lid] for lid in native["lids"]]
            return {**result, "lids": lids}
    lids = []
    for ex, ey in eyes:
        lid = []
        for i in range(12):
            angle = 2 * pi * i / 12
            dx, dy = cos(angle) * gap * 0.19, sin(angle) * gap * 0.095

            def edge(radius):
                a, _ = sample(ex + dx * radius, ey + dy * radius)
                b, _ = sample(ex + dx * (radius + 0.3), ey + dy * (radius + 0.3))
                return abs(a - b) - 35 * abs(radius - 1)

            radius = max((0.75, 1.0, 1.25), key=edge)
            lid.append(normalized(ex + dx * radius, ey + dy * radius))
        lids.append(lid)
    return {**result, "lids": lids}
