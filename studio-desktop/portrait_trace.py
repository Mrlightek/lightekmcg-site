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
    if len(seeds) < .55 * len(border):
        return None
    mask = bytearray([255]) * (w * h)
    queue = deque(seeds)
    for i in seeds:
        mask[i] = 0
    while queue:
        i = queue.popleft()
        x, y = i % w, i // w
        for j in (i - 1 if x else i, i + 1 if x < w - 1 else i,
                  i - w if y else i, i + w if y < h - 1 else i):
            if mask[j] and close(j):
                mask[j] = 0
                queue.append(j)
    foreground = mask.count(255) / len(mask)
    return bytes(mask) if .08 <= foreground <= .94 else None


def fit_portrait(request):
    w, h = request["width"], request["height"]
    if type(w) is not int or type(h) is not int or not 24 <= min(w, h) <= max(w, h) <= 192:
        raise ValueError("Portrait analysis requires a sample between 24 and 192 pixels per side.")
    rgba = b64decode(request["pixels"], validate=True)
    if len(rgba) != w * h * 4:
        raise ValueError("The portrait sample is incomplete.")

    gray = [(54 * r + 183 * g + 19 * b) / 256 for r, g, b in zip(rgba[::4], rgba[1::4], rgba[2::4])]
    alpha = rgba[3::4]
    transparent = sum(a < 32 for a in alpha) > w * h * .06
    mask = None if transparent else background_mask(rgba, w, h)
    if mask:
        alpha, transparent = mask, True
    solid = [i for i, a in enumerate(alpha) if a > 128]
    if len(solid) < w * h * .07:
        return None
    # An integral image keeps the contrast search independent of photo size.
    stride = w + 1
    integral = [0.] * (stride * (h + 1))
    for y in range(h):
        total = 0
        for x in range(w):
            total += gray[y * w + x]
            i = (y + 1) * stride + x + 1
            integral[i] = total + integral[i - stride]

    def mean(x, y, rx, ry):
        a, b = max(0, x - rx), min(w, x + rx + 1)
        c, d = max(0, y - ry), min(h, y + ry + 1)
        return (integral[d * stride + b] - integral[c * stride + b]
                - integral[d * stride + a] + integral[c * stride + a]) / ((b - a) * (d - c))

    def xy(point):
        if (not isinstance(point, list) or len(point) != 2
                or not all(type(v) in (int, float) and 0 <= v <= 1 for v in point)):
            raise ValueError("The portrait landmark coordinates are invalid.")
        return point[0] * (w - 1), point[1] * (h - 1)

    native = request.get("landmarks")
    if native:
        if len(native["eyes"]) != 2 or not 3 <= len(native["mouth"]) <= 32:
            raise ValueError("The portrait landmark paths are incomplete.")
        eyes = sorted(map(xy, native["eyes"]))
        mouth = sorted(map(xy, native["mouth"]))
    else:
        # Look for bilateral dark features surrounded by lighter facial detail.
        left, right, top = min(i % w for i in solid), max(i % w for i in solid), min(i // w for i in solid)
        span = right - left
        contrast_x = max(2, round(span * .035))
        contrast_y = max(2, round(span * .028))
        lo, hi = max(2, round(top + span * .18)), min(h - 2, round(top + min(h * .59, span * .63)))
        candidates = [[], []]
        face_widths = {}
        for y in range(lo, hi):
            if transparent:
                row = [x for x in range(w) if alpha[y * w + x] > 224]
                if len(row) < span * .28:
                    continue
                row_left, row_right = row[0], row[-1]
            else:
                row_left, row_right = left, right
            row_span = row_right - row_left
            face_widths[y] = row_span
            inset = .19 if transparent else .16
            for x in range(max(2, round(row_left + row_span * inset)), min(w - 2, round(row_right - row_span * inset))):
                if alpha[y * w + x] < 224:
                    continue
                score = mean(x, y, contrast_x * 2, contrast_y * 2) - mean(x, y, 1, 1)
                if score > 11:
                    candidates[int(x > (row_left + row_right) / 2)].append((score, x, y))
        pairs = []
        candidates = [sorted(side, reverse=True)[:140] for side in candidates]
        for ls, lx, ly in candidates[0]:
            for rs, rx, ry in candidates[1]:
                gap = rx - lx
                width = (face_widths[ly] + face_widths[ry]) / 2
                if width * .23 <= gap <= width * .58 and abs(ly - ry) <= gap * .22:
                    score = min(ls, rs) + .45 * (ls + rs) - abs(ly - ry) * 1.4
                    score -= abs((lx + rx) / 2 - (left + right) / 2) * .75
                    score -= abs(gap - width * .38) * .8
                    pairs.append((score, (lx, ly), (rx, ry)))
        if not pairs:
            return None
        for _, a, b in sorted(pairs, reverse=True)[:24]:
            eyes = [a, b]
            gap = b[0] - a[0]
            cx, ey = round((a[0] + b[0]) / 2), (a[1] + b[1]) / 2
            half = max(2, round(gap * .34))
            mouth_scores = []
            for y in range(round(ey + gap * .47), min(h - 2, round(ey + gap * 1.08))):
                score = mean(cx, y, half, max(2, round(gap * .13))) - mean(cx, y, half, 0)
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
                y = max(range(max(1, middle - 2), min(h - 1, middle + 3)),
                        key=lambda y: mean(x, y, 1, 3) - mean(x, y, 1, 0) - abs(y - middle) * 2)
                mouth.append((x, y))
            break
        else:
            return None

    gap = eyes[1][0] - eyes[0][0]
    mx, my = mouth[len(mouth) // 2]
    ey = (eyes[0][1] + eyes[1][1]) / 2
    if gap < w * .09 or my - ey < gap * .23 or my - ey > gap * 1.55:
        return None
    if not .02 * w < mouth[-1][0] - mouth[0][0] or abs(mx - (eyes[0][0] + eyes[1][0]) / 2) > gap * .55:
        return None
    cx = (eyes[0][0] + eyes[1][0]) / 2
    cy = ey + (my - ey) * .17
    rx = gap * 1.30
    top_radius = gap * 1.60
    bottom_radius = my - cy + gap * .63

    def sample(x, y):
        ix, iy = round(x), round(y)
        if 0 <= ix < w and 0 <= iy < h:
            i = iy * w + ix
            return gray[i], alpha[i]
        return 0., 0

    outline = []
    for i in range(32):
        angle = 2 * pi * i / 32
        dx = cos(angle) * rx
        dy = sin(angle) * (bottom_radius if sin(angle) > 0 else top_radius)
        # Search near the expected face perimeter for a silhouette or luminance edge.
        best = (0, 1.)
        step = 1.75 / max(1, hypot(dx, dy))
        for j in range(48):
            radius = .72 + j * .015
            inner, ia = sample(cx + dx * (radius - step), cy + dy * (radius - step))
            outer, oa = sample(cx + dx * (radius + step), cy + dy * (radius + step))
            edge = (ia - oa) * .8 if transparent else abs(inner - outer) if oa else 0
            score = edge - (24 if transparent else 62) * abs(radius - 1) - 11
            if score > best[0]:
                best = score, radius
        outline.append(best[1])
    # Smooth isolated edge picks and keep a small transparent margin around the mesh.
    def normalized(x, y):
        return [round(max(0, min(1, x / (w - 1))), 5), round(max(0, min(1, y / (h - 1))), 5)]

    boundary = []
    for i, radius in enumerate(outline):
        angle = 2 * pi * i / len(outline)
        r = (outline[i - 1] + 2 * radius + outline[(i + 1) % len(outline)]) / 4
        boundary.append(normalized(cx + cos(angle) * rx * r,
                                   cy + sin(angle) * (bottom_radius if sin(angle) > 0 else top_radius) * r))
    result = {"outline": boundary, "eyes": [normalized(*point) for point in eyes],
              "mouth": [normalized(*point) for point in mouth], "center": normalized(cx, cy)}
    if mask:
        result["mask"] = b64encode(mask).decode("ascii")
    if native and isinstance(native.get("lids"), list) and len(native["lids"]) == 2:
        if all(6 <= len(lid) <= 24 for lid in native["lids"]):
            lids = [[normalized(*xy(point)) for point in lid] for lid in native["lids"]]
            return {**result, "lids": lids}
    lids = []
    for ex, ey in eyes:
        lid = []
        for i in range(12):
            angle = 2 * pi * i / 12
            dx, dy = cos(angle) * gap * .19, sin(angle) * gap * .095
            def edge(radius):
                a, _ = sample(ex + dx * radius, ey + dy * radius)
                b, _ = sample(ex + dx * (radius + .3), ey + dy * (radius + .3))
                return abs(a - b) - 35 * abs(radius - 1)
            radius = max((.75, 1., 1.25), key=edge)
            lid.append(normalized(ex + dx * radius, ey + dy * radius))
        lids.append(lid)
    return {**result, "lids": lids}
