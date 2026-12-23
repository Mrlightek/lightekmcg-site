"""Build continuous periorbital and perioral topology in eye-distance units."""

import numpy as np


def stitch(part, shape, rows, cols):
    verts = np.array(part["points"])
    mesh = verts[: rows * cols].reshape(rows, cols, 3)
    faces = np.array(part["indices"]).reshape(-1, 3)
    keep = np.ones(len(faces), bool)
    grid = np.arange(rows * cols).reshape(rows, cols)
    blocks = [verts]
    strips = []
    landmarks = {}

    def blend(row, t):
        # Sample the pre-cut facial surface at each transition vertex. A straight
        # loft from the cut would imprint the rectangular boundary on the skin.
        band = mesh[:, cols // 3 : 2 * cols // 3]
        for v in row:
            j = np.searchsorted(band[:, len(band[0]) // 2, 1], v[1]).clip(1, rows - 1)
            heights = []
            depths = []
            for line in band[j - 1 : j + 1]:
                heights.append(np.interp(v[0], line[:, 0], line[:, 1]))
                depths.append(np.interp(v[0], line[:, 0], line[:, 2]))
            surface = np.interp(v[1], heights, depths)
            v[2] = surface + (v[2] - surface) * t * t * (3 - 2 * t)
        return row

    def ring(name, cx, cy, width, height, contours):
        # Trace an existing rectangular boundary in counter-clockwise order.
        ys = mesh[:, cols // 2, 1]
        bottom, top = np.searchsorted(ys, [cy - height, cy + height])
        bottom = max(1, bottom - 1)
        top = min(rows - 2, top)
        j = np.argmin(abs(ys - cy))
        xs = mesh[j, :, 0]
        # The circumference doubles back behind the temples. Only use the front.
        front = np.where(mesh[j, :, 2] > 0.30)[0]
        first, last = [
            front[np.argmin(abs(xs[front] - q))] for q in (cx - width, cx + width)
        ]
        cells = grid[bottom:top, first:last].ravel()
        if not keep[2 * cells].all():
            raise ValueError("Overlapping facial regions.")
        keep[2 * cells] = False
        keep[2 * cells + 1] = False
        prev = np.r_[
            grid[bottom, first:last],
            grid[bottom:top, last],
            grid[top, last:first:-1],
            grid[top:bottom:-1, first],
        ]
        edge = verts[prev]
        a = np.unwrap(np.arctan2((edge[:, 1] - cy) / height, (edge[:, 0] - cx) / width))
        # Blend the original polar sampling with uniform spacing.
        angle = 0.88 * a + 0.12 * (np.arange(len(a)) * 2 * np.pi / len(a) + a[0])
        ct, st = np.cos(angle), np.sin(angle)
        track = []
        for label, xyz in contours(ct, st, edge):
            start = sum(len(block) for block in blocks)
            ids = start + np.arange(len(prev))
            blocks.append(xyz)
            end = np.roll(prev, -1)
            ahead = np.roll(ids, -1)
            strips.extend(
                [np.column_stack([prev, end, ids]), np.column_stack([ids, end, ahead])]
            )
            if label:
                track.append((label, ids))
            prev = ids
        # Seal the inner surface behind the eyeball or inside the lip seam.
        core = blocks[-1].mean(axis=0)
        core[2] -= 0.028
        strips.append(
            np.column_stack(
                [prev, np.roll(prev, -1), np.full(len(prev), sum(map(len, blocks)))]
            )
        )
        blocks.append(core[None, :])
        landmarks[name] = track

    for sign, opening in zip((-1, 1), shape["eyes"]):

        def orbital(ct, st, edge):
            # Upper and lower lids follow the independent globe. The rim rolls
            # backwards to meet the inner lining instead of ending on the cheek.
            x = 0.221 * ct
            y = (
                opening * st * np.where(st > 0, 0.59, 0.48) * (1 - 0.19 * ct**2)
                - sign * x * 0.058
            )

            def lid(expand, offset):
                u = x + expand * ct
                v = y + expand * st
                spherical = 0.635 + np.sqrt(np.maximum(0.003, 0.29**2 - u * u - v * v))
                return np.column_stack([sign * 0.5 + u, v - 0.012, spherical + offset])

            margin = lid(0, 0.008)
            cushion = lid(0.046, 0.042)
            # The bony rim recedes into the temple and blends into the nasal root.
            support = cushion.copy()
            support[:, 0] += 0.045 * ct
            support[:, 1] += 0.062 * st
            support[:, 2] = 0.9 - 0.148 * sign * ct + 0.028 * st**2 - 0.025 * ct**2
            for t in (0.18, 0.38, 0.6, 0.8, 1.0):
                row = edge * (1 - t) + support * t
                row[:, 2] += 0.011 * np.sin(np.pi * t)
                yield None, blend(row, t)
            for t in (0.24, 0.52, 0.78):
                row = support * (1 - t) + cushion * t
                row[:, 2] -= (0.024 + 0.009 * st) * np.sin(np.pi * t)
                yield "crease" if t == 0.52 else None, row
            yield "pad", cushion
            yield None, lid(0.024, 0.054)
            yield None, lid(0.009, 0.036)
            yield "margin", margin
            yield None, lid(-0.006, -0.023)
            yield None, lid(-0.017, -0.061)

        ring("eyeL" if sign < 0 else "eyeR", sign * 0.5, -0.012, 0.388, 0.285, orbital)

    def oral(ct, st, edge):
        w = shape["mouth"]

        def lip(r, depth, seal=False):
            x = w * ct * (1 + 0.14 * r)
            bow = 0.021 * np.exp(-(((abs(ct) - 0.29) / 0.25) ** 2))
            y = -shape["seam"] + 0.012 * ct**2 + 0.003 * np.cos(ct * 4)
            y += (
                st
                * (0.005 + r * np.where(st > 0, 0.095 + bow, 0.125))
                * (1 - 0.23 * ct**2)
            )
            z = 1.145 - 0.065 * ct**2 + depth * (1 - 0.82 * ct**2)
            if seal:
                z -= 0.042
            return np.column_stack([x, y, z])

        outer = lip(1.14, 0.013)
        for t in (0.17, 0.36, 0.56, 0.75, 0.90):
            row = edge * (1 - t) + t * outer
            row[:, 2] += 0.008 * np.sin(np.pi * t) * (1 - ct**2)
            yield None, blend(row, t)
        yield "border", outer
        yield None, lip(0.93, 0.032)
        yield None, lip(0.76, 0.042)
        yield "crest", lip(0.49, 0.066)
        yield None, lip(0.27, 0.059)
        yield None, lip(0.115, 0.044)
        yield "seam", lip(0.028, 0.018)
        yield None, lip(0, 0, True)

    ring("lips", 0, -shape["seam"], 0.619, 0.231, oral)
    vertices = np.vstack(blocks)
    triangles = np.vstack([faces[keep], *strips])
    # Relax the join over neighboring rings while retaining the lid and lip edges.
    src = triangles.ravel()
    dst = np.roll(triangles, -1, axis=1).ravel()
    degree = np.maximum(1, np.bincount(src, minlength=len(vertices)))
    movable = np.zeros(len(vertices), bool)
    fixed = np.zeros_like(movable)
    for track in landmarks.values():
        movable[track[0][1]] = True
        fixed[track[1][1][0] : track[-1][1][-1] + 1] = True
    movable[len(verts) :] = True
    for _ in range(4):
        movable[dst[movable[src]]] = True
    movable &= ~fixed
    for _ in range(11):
        avg = np.stack(
            [
                np.bincount(src, coord[dst], minlength=len(vertices)) / degree
                for coord in vertices.T
            ],
            axis=1,
        )
        vertices[movable] += 0.46 * (avg[movable] - vertices[movable])
    # Fair the transition from the lower orbital rim to the malar surface.
    x, y, z = vertices.T
    mask = np.exp(-(((abs(x) - 0.61) / 0.38) ** 4) - ((y + 0.30) / 0.15) ** 4) * (
        z > 0.35
    )
    mask[fixed] = 0
    for _ in range(24):
        avg = np.bincount(src, z[dst], minlength=len(vertices)) / degree
        z += 0.47 * mask * (avg - z)
    used, idx = np.unique(triangles.flatten(), return_inverse=True)
    part.update(points=vertices[used].round(6).tolist(), indices=idx.tolist())
    part["featureLoops"] = {
        region: {k: np.searchsorted(used, v).tolist() for k, v in track}
        for region, track in landmarks.items()
    }
