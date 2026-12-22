"""Local, deterministic review passes. Inputs are project frames, never external URLs."""

import math
import numpy as np
import cv2


class Effects:
    def __init__(self, width, height, seed):
        self.width, self.height = width, height
        random = np.random.default_rng(seed)
        self.velocity = random.normal(0, 1, (140, 2)) * [0.19, 0.28] + [0, -0.35]
        self.life = random.uniform(0.42, 1.45, len(self.velocity))
        self.density = np.zeros((96, 96), np.float32)
        self.v = np.zeros_like(self.density)
        self.u = self.v.copy()
        self.y, self.x = np.indices(self.v.shape, dtype=np.float32)
        self.tracks = []

    def track(self, image):
        gray = cv2.cvtColor(image, cv2.COLOR_RGB2GRAY)
        dx, dy = 0.0, 0.0
        if self.tracks:
            points = cv2.goodFeaturesToTrack(self.last, 100, 0.03, 6)
            if points is not None:
                nxt, ok, _ = cv2.calcOpticalFlowPyrLK(self.last, gray, points, None)
                valid = ok.ravel() == 1
                if valid.any():
                    dx, dy = np.median((nxt - points)[valid, 0, :], axis=0)
            dx += self.tracks[-1][0]
            dy += self.tracks[-1][1]
        self.last = gray
        self.tracks.append([float(dx), float(dy)])
        return self.tracks[-1]

    def fragments(self, image, t, origin):
        h, w = image.shape[:2]
        # Break the picture into moving shards, then integrate sparks in screen space.
        if t > 0.25:
            s = t - 0.25
            dst = np.zeros_like(image)
            for i, col in enumerate(np.array_split(image, 12, axis=1)):
                left = sum(k.shape[1] for k in np.array_split(image, 12, axis=1)[:i])
                drop = int(h * s * s * (0.3 + 0.5 * abs(math.sin(i * 5))))
                if drop < h:
                    dst[drop:, left : left + col.shape[1]] = col[: h - drop]
            image = dst
        for i, (u, v) in enumerate(self.velocity):
            if t > self.life[i]:
                continue
            x = int(w * (0.5 + t * u) + origin[0])
            y = int(h * (0.6 + t * v + 0.52 * t * t) + origin[1])
            cv2.line(
                image,
                (x, y),
                (x - int(9 * u), y - int(9 * v)),
                (255, 193, 84),
                1,
                cv2.LINE_AA,
            )
        return image

    def fluid(self, frame):
        # Semi-Lagrangian advection, buoyancy and a pressure projection.
        x, y = self.x, self.y
        plume = np.exp(
            -((x - 48 - 9 * math.sin(frame * 0.23)) ** 2 + (y - 81) ** 2) / 38
        )
        self.density = np.minimum(1, self.density + 0.5 * plume)
        self.v -= 0.36 * self.density
        self.u += 0.23 * plume * math.cos(frame * 0.23)
        mx = x - self.u
        my = y - self.v
        self.u, self.v, self.density = [
            cv2.remap(a, mx, my, cv2.INTER_LINEAR) * 0.993
            for a in (self.u, self.v, self.density)
        ]
        div = np.gradient(self.u, axis=1) + np.gradient(self.v, axis=0)
        pressure = np.zeros_like(div)
        kernel = np.array([[0, 1, 0], [1, 0, 1], [0, 1, 0]], np.float32)
        for _ in range(20):
            pressure = (cv2.filter2D(pressure, -1, kernel) - div) * 0.25
        self.u -= np.gradient(pressure, axis=1)
        self.v -= np.gradient(pressure, axis=0)
        return cv2.resize(self.density, (self.width, self.height))[:, :, None]

    def save_volume(self, out):
        try:
            import openvdb as vdb
        except ImportError:
            import pyopenvdb as vdb
        data = self.density.T[:, :, None] * np.exp(
            -(np.linspace(-3, 3, 32, dtype=np.float32) ** 2)
        )
        grid = vdb.FloatGrid()
        grid.name = "density"
        grid.gridClass = vdb.GridClass.FOG_VOLUME
        grid.copyFromArray(np.ascontiguousarray(data))
        path = str(out / "atmosphere.vdb")
        vdb.write(path, grids=[grid])
        read = vdb.read(path, "density")
        check = np.zeros(data.shape, np.float32)
        read.copyToArray(check)
        if not np.allclose(check, data):
            raise ValueError("Volume verification failed")
        return read.activeVoxelCount()
