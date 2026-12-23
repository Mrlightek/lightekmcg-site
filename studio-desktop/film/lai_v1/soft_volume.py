"""Deterministic head-local soft tissue cage, metres in rig coordinates."""

import itertools
import numpy as np
from film_scene import req


def cage(rest):
    # One shared diagonal per cube face. Remove cells away from the tissue shell.
    shape = np.array([13, 16, 12])
    low = rest.min(0)
    span = np.ptp(rest, axis=0)
    req(np.min(span) > 1e-6, "Missing head thickness")
    h = span / (shape - 1)
    x = (rest - low) / h
    base = np.minimum(np.floor(x).astype(int), shape - 2)
    f = x - base
    corners = np.array(list(itertools.product((0, 1), repeat=3)))
    strides = np.array([shape[1] * shape[2], shape[2], 1])
    bind = (base @ strides)[:, None] + corners @ strides
    weight = np.prod(np.where(corners, f[:, None, :], 1 - f[:, None, :]), axis=2)
    grid = np.indices(shape).reshape(3, -1).T
    nodes = grid * h + low
    cells = grid[np.all(grid < shape - 1, axis=1)]
    radius = np.linalg.norm((cells + 0.5) / (shape - 1) - 0.5, axis=1)
    active = np.union1d(
        cells[(radius > 0.245) & (radius < 0.55)] @ strides, base @ strides
    )
    ids = np.array(
        [[0, i, i + j, i + j + k] for i, j, k in itertools.permutations(strides)]
    )
    t = (active[:, None, None] + ids).reshape(-1, 4)
    return nodes, t, bind, weight


def gradients(v, t):
    a, b, c, d = v[t.T]
    e, f, g = b - a, c - a, d - a
    b, c, d = np.cross(f, g), np.cross(g, e), np.cross(e, f)
    return (b * e).sum(1), np.stack((-b - c - d, b, c, d), axis=1)


def solve(rest, target, iterations=12):
    nodes, t, bind, w = cage(rest)
    # Scatter the surface displacement onto cage nodes and tether deep fascia.
    load = np.zeros_like(nodes)
    np.add.at(load, bind, (target - rest)[:, None, :] * w[:, :, None])
    mass = np.bincount(bind.ravel(), w.ravel(), minlength=len(nodes))
    goal = nodes + load / np.maximum(mass[:, None], 1e-9)
    drive = np.minimum(1, mass[:, None] * 2)
    anchor = (
        np.linalg.norm((nodes - rest.min(0)) / np.ptp(rest, axis=0) - 0.5, axis=1)
        < 0.30
    )
    edges = np.unique(
        np.sort(
            np.vstack([t[:, [i, j]] for i, j in itertools.combinations(range(4), 2)]),
            axis=1,
        ),
        axis=0,
    )
    i, j = edges.T
    length = np.linalg.norm(nodes[i] - nodes[j], axis=1)
    count = np.maximum(1, np.bincount(edges.ravel(), minlength=len(nodes)))[:, None]
    degree = np.maximum(1, np.bincount(t.ravel(), minlength=len(nodes)))[:, None]
    volume, _ = gradients(nodes, t)
    q = nodes + drive * (goal - nodes)
    for _ in range(iterations):
        diff = q[j] - q[i]
        stretch = (
            diff
            * (1 - length / np.maximum(1e-10, np.linalg.norm(diff, axis=1)))[:, None]
        )
        shear = np.zeros_like(nodes)
        np.add.at(shear, i, stretch)
        np.add.at(shear, j, -stretch)
        current, grad = gradients(q, t)
        scale = (volume - current) / np.maximum(1e-20, (grad * grad).sum((1, 2)))
        pressure = np.zeros_like(nodes)
        np.add.at(pressure, t, scale[:, None, None] * grad)
        q += 0.24 * drive * (goal - q) + 0.29 * shear / count + 0.95 * pressure / degree
        q[anchor] = nodes[anchor]
    # Line search towards rest if an extreme expression inverts a cell.
    for _ in range(12):
        ratio = gradients(q, t)[0] / volume
        if ratio.min() > 0.06:
            break
        q = nodes + 0.75 * (q - nodes)
    req(np.isfinite(q).all() and ratio.min() > 0.06, "Inverted facial tissue")
    result = rest + np.sum((q - nodes)[bind] * w[:, :, None], axis=1)
    return result, ratio


def deform(part, rest, posed, controls, time):
    from .living_face import relax

    goal = relax(part, rest, posed, controls, time)
    if np.array_equal(goal, rest):
        return rest
    skin, _ = solve(rest, goal)
    return skin * 0.68 + goal * 0.32
