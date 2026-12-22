"""Skia rasterization of the same editable curves and hierarchy used by Workshop."""

import math
import skia
from artistry.contract import validate, path_tokens


def path(data):
    values = iter(path_tokens(data))
    p = skia.Path()
    for op, args in values:
        command, count = {
            "M": (p.moveTo, 2),
            "L": (p.lineTo, 2),
            "Q": (p.quadTo, 4),
            "C": (p.cubicTo, 6),
            "Z": (p.close, 0),
        }[op]
        command(*args)
    return p


def color(code):
    return 0xFF000000 | int(code[1:], 16)


def paint(shape, field, scale):
    brush = skia.Paint(AntiAlias=True)
    ink = shape[field]
    if isinstance(ink, str):
        brush.setColor(color(ink))
    else:
        x, y, a, b = ink["coords"]
        positions, colors = zip(*ink["stops"])
        stops = [color(c) for c in colors]
        if ink["kind"] == "linear":
            shader = skia.GradientShader.MakeLinear(
                [(x, y), (a, b)], stops, list(positions)
            )
        else:
            matrix = skia.Matrix.Scale(1, b / a)
            matrix.postTranslate(x, y)
            shader = skia.GradientShader.MakeRadial(
                (0, 0), a, stops, list(positions), localMatrix=matrix
            )
        brush.setShader(shader)
    brush.setAlphaf(shape.get("opacity", 1))
    if field == "stroke":
        brush.setStyle(skia.Paint.kStroke_Style)
        brush.setStrokeWidth(shape.get("width", 1))
        brush.setStrokeCap(skia.Paint.kRound_Cap)
        brush.setStrokeJoin(skia.Paint.kRound_Join)
    if shape.get("feather"):
        blur = min(24, shape["feather"] * scale)
        brush.setImageFilter(skia.ImageFilters.Blur(blur, blur))
    return brush


class Layers:
    def __init__(self, document, width, height):
        self.doc = validate(document)
        self.width, self.height = width, height
        self.scale = min(width / document["canvas"][0], height / document["canvas"][1])
        self.layers = sorted(document["surfaces"], key=lambda s: s["z"])
        self.index = {s["id"]: s for s in self.layers}
        self.commands = {}
        for layer in self.layers:
            for name, shapes in {
                "": layer["shapes"],
                **layer.get("variants", {}),
            }.items():
                self.commands[layer["id"], name] = [
                    (
                        path(s["d"]),
                        [
                            paint(s, k, self.scale)
                            for k in ("fill", "stroke")
                            if s.get(k)
                        ],
                    )
                    for s in shapes
                ]

    def raster(self, t, ops):
        surface = skia.Surface(self.width, self.height)
        c = surface.getCanvas()
        c.clear(skia.ColorTRANSPARENT)
        w, h = self.doc["canvas"]
        c.translate(
            (self.width - w * self.scale) / 2, (self.height - h * self.scale) / 2
        )
        c.scale(self.scale, self.scale)
        # Pose-to-pose animation on twos uses authored mouth and lid replacements.
        drawing = "paint.vector_raster" in ops and "storyboard.build" in ops
        if drawing:
            t = math.floor(t * 12) / 12
        phase = math.sin(t * math.tau)
        for layer in self.layers:
            c.save()
            chain = []
            current = layer
            while current:
                chain.append(current)
                if len(chain) > len(self.layers):
                    raise ValueError("Cyclic drawing rig")
                current = self.index.get(current["parent"])
            if "composite.multiplane" in ops:
                c.translate(phase * float(layer["depth"]) * 0.22 + t * 22, -t * 10)
            for joint in reversed(chain):
                x, y = joint["pivot"]
                dx, dy = joint["offset"]
                angle = joint["rotation"]
                if drawing or "body.animate" in ops or "rig.solve" in ops:
                    angle += phase * {
                        "body": 1.4,
                        "head": -4,
                        "forearm_l": -13,
                        "arm_l": -7,
                        "forearm_r": 6,
                    }.get(joint["id"], 0)
                c.translate(x + dx, y + dy)
                c.rotate(angle)
                c.scale(*joint["scale"])
                c.translate(-x, -y)
            key = layer["id"]
            variant = ""
            if "face.morphs" in ops or drawing:
                if key.startswith("eye_") and 0.4 < t < 0.52:
                    variant = "closed" if 0.43 < t < 0.49 else "half"
                if key == "mouth" and t > 0.5:
                    variant = "smile"
            commands = self.commands.get((key, variant), self.commands[key, ""])
            if layer.get("clipBase") and commands:
                c.clipPath(commands[0][0], True)
            for contour, brushes in commands:
                for brush in brushes:
                    c.drawPath(contour, brush)
            c.restore()
        return surface.makeImageSnapshot().toarray(
            colorType=skia.ColorType.kRGBA_8888_ColorType
        )
