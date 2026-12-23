"""Parametric 3-D tissue lattice. Units are interocular distances.
Internal structures are modelling priors, never recovered medical anatomy.
"""

from itertools import product
import numpy as np

ORIGIN = np.array([-1.6, -2.2, -0.8])
STEP = 0.08
SIZE = (41, 39, 33)
SCHEMA = "craniofacial-grid/1"


def lattice(s):
    x, y, z = np.meshgrid(
        *(a + STEP * np.arange(n) for a, n in zip(ORIGIN, SIZE)), indexing="ij"
    )
    u = abs(x)
    jaw = s["jaw"]
    lip = -s["seam"]

    def volume(cx, cy, cz, w, h, d):
        return np.exp(
            -(((u - cx) / w) ** 2) - ((y - cy) / h) ** 2 - ((z - cz) / d) ** 2
        )

    # Rigid support, with paired orbital cavities.
    vault = volume(0, 0.24, -0.34, 0.94, 1.2, 1.09)
    maxilla = volume(0.24, -0.67, 0.39, 0.43, 0.59, 0.44)
    arch = volume(0.64, -0.32, 0.29, 0.32, 0.24, 0.37)
    mandible = volume(0.76 * jaw, lip + 0.04, 0.10, 0.23, 0.41, 0.48)
    chin = volume(0, -s["chin"] + 0.27, 0.49, 0.54, 0.22, 0.36)
    bone = np.maximum.reduce([vault, maxilla, arch, mandible, chin]) > np.exp(-1)
    orbit = volume(0.5, 0, 0.635, 0.35, 0.31, 0.36)
    bone &= orbit < np.exp(-1)
    fixed = bone | (orbit > 0.43)
    for axis in range(3):
        for i in (0, -1):
            sl = [slice(None)] * 3
            sl[axis] = i
            fixed[tuple(sl)] = True
    lateral = np.tanh(x / 0.19)
    malar = volume(0.61, -0.52, 0.82, 0.387, 0.385, 0.43)
    buccal = volume(0.72, -0.86, 0.75, 0.357, 0.429, 0.48)
    lower = volume(0.57, lip - 0.05, 0.84, 0.34, 0.336, 0.44)
    masseter = volume(0.89 * jaw, lip + 0.33, 0.26, 0.288, 0.54, 0.49)
    orbicularis = volume(0.18, lip, 1.05, 0.31, 0.235, 0.316)

    # Screened Poisson relaxation transfers interior offsets to the envelope.
    def relax(a):
        force = np.broadcast_to(a, SIZE).copy()
        force[fixed] = 0
        v = force.copy()
        for _ in range(10):
            neighbors = sum(np.roll(v, k, axis=i) for i in range(3) for k in (-1, 1))
            v = 0.28 * force + 0.12 * neighbors
            v[fixed] = 0
        return v

    def mode(field, dx, dy, dz):
        return np.stack(
            [relax(field * k) if np.any(k) else np.zeros(SIZE) for k in (dx, dy, dz)],
            -1,
        )

    # The oral sphincter anchors the lip line during cheek displacement.
    # A graded mask avoids shearing the corners when the lower pad descends.
    oral_anchor = 1 - 0.94 * np.exp(
        -((u / (s["mouth"] * 1.29)) ** 4 + ((y - lip) / 0.264) ** 2)
    )
    lower *= oral_anchor
    buccal *= oral_anchor
    yield "zygomaticSupport", mode(arch, 0.072 * lateral, 0.018, 0.124)
    yield "mandibleSupport", mode(mandible, 0.10 * lateral, -0.035, 0.031)
    yield "masseterBulk", mode(masseter, 0.081 * lateral, -0.014, 0.041)
    yield "malarPad", mode(malar, 0.03 * lateral, -0.032, 0.133)
    yield "buccalPad", mode(buccal, 0.033 * lateral, -0.021, 0.129)
    yield "lowerPad", mode(lower, 0.035 * lateral, -0.034, 0.102)
    yield "oralMuscle", mode(orbicularis, 0, -0.012, 0.057)
    yield "tissueDescent", mode(0.72 * malar + buccal + lower, 0, -0.052, 0.014)
    yield "padBalance", mode((malar + buccal) * lateral, 0, -0.027, 0.055)


def fields(points, s):
    coords = np.clip((np.asarray(points) - ORIGIN) / STEP, 0, np.array(SIZE) - 1.000001)
    base = coords.astype(int)
    frac = coords - base
    corners = [
        (
            tuple((base + offset).T),
            np.prod(np.where(offset, frac, 1 - frac), axis=1)[:, None],
        )
        for offset in product((0, 1), repeat=3)
    ]
    return {
        name: sum(grid[index] * weight for index, weight in corners)
        for name, grid in lattice(s)
    }


def bind(head, s):
    p = np.array(head["points"])
    fullness = float(np.clip((s["cheek"] - 1.0) / 0.21, 0, 1))
    # Breadth sets an initial fullness prior. Descent is fitted independently.
    weights = dict(
        zygomaticSupport=0.41,
        mandibleSupport=-0.24,
        masseterBulk=0.13,
        malarPad=0.52 + 0.52 * fullness,
        buccalPad=0.33 + 0.64 * fullness,
        lowerPad=0.32 + 0.58 * fullness,
        oralMuscle=0.44,
        tissueDescent=0.28,
        padBalance=0.0,
    )
    displacement = sum(weights[k] * v for k, v in fields(p, s).items())
    head["points"] = (p + displacement).round(6).tolist()
    head["volume"] = dict(
        schema=SCHEMA, grid=list(SIZE), initial=weights, estimated=True
    )
