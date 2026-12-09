"""Meter-scale geometry for the Studio reference asset library."""
from math import cos, hypot, pi, sin, tau
from random import Random

from . import cad_geometry, chair_geometry

CATALOG = {
    "ROOM": ("Room shell", "Architecture", (7, 5, 2.8)),
    "WALL": ("Wall with opening", "Architecture", (4.2, .15, 2.8)),
    "GLASS": ("Glass door", "Architecture", (.95, .12, 2.1)),
    "SLIDER": ("Sliding glass door", "Architecture", (3, .16, 2.1)),
    "DESK": ("Desk", "Everyday", (1.55, .72, .76)),
    "CHAIR": ("Chair", "Everyday", (.54, .55, .87)),
    "MONITOR": ("Monitor", "Everyday", (.56, .22, .45)),
    "TABLE": ("Coffee table", "Everyday", (1.3, .65, .46)),
    "SOFA": ("Sofa", "Everyday", (2.4, .92, .9)),
    "BOOKCASE": ("Bookcase", "Everyday", (.9, .34, 1.85)),
    "PLANTER": ("Potted plant", "Nature", (.45, .45, .85)),
    "TREE": ("Broadleaf tree", "Nature", (3.3, 3.3, 4.4)),
    "ROCK": ("Garden rock", "Nature", (1, .72, .55)),
    "GRASS": ("Lawn patch", "Nature", (4, 4, .08)),
    "POOL": ("Custom swimming pool", "Outdoor", (4, 8, 1.5)),
    "COURT": ("Basketball court", "Outdoor", (15, 14, .12)),
}
SLOTS = ("finish", "structure", "glass", "water", "lines", "foliage", "soil")
FINISHES = {
    "ROOM": "PLASTER", "WALL": "PLASTER", "GLASS": "METAL", "SLIDER": "METAL",
    "DESK": "WOOD", "CHAIR": "WOOD", "MONITOR": "METAL", "TABLE": "WOOD",
    "SOFA": "FABRIC", "BOOKCASE": "WOOD", "PLANTER": "TILE", "TREE": "WOOD",
    "ROCK": "STONE", "GRASS": "GRASS", "POOL": "TILE", "COURT": "COURT",
}


class Geometry(cad_geometry.Geometry):
    def __init__(self):
        super().__init__()
        self.uv_faces = []
        self.smooth = set()

    def box(self, low, high, slot, **kwargs):
        super().box(low, high, SLOTS.index(slot), **kwargs)
        x, y, z = low
        u, v, w = high
        scale = ((u-x, v-y), (u-x, v-y), (u-x, w-z), (v-y, w-z), (u-x, w-z), (v-y, w-z))
        self.uv_faces.extend([[(a*s, b*t) for a, b in cad_geometry.SQUARE_UV] for s, t in scale])

    def face(self, vertices, slot, uv=None):
        offset = len(self.vertices)
        self.vertices.extend(vertices)
        self.faces.append(tuple(range(offset, offset + len(vertices))))
        self.slots.append(SLOTS.index(slot))
        if uv is None:
            edges = zip(vertices, vertices[1:] + vertices[:1])
            nx = ny = nz = 0
            for (x, y, z), (a, b, c) in edges:
                nx += y*c - z*b
                ny += z*a - x*c
                nz += x*b - y*a
            horizontal = hypot(nx, ny)
            if horizontal > abs(nz):
                # Project along the wall at full width, including angled pool segments.
                uv = [((x*ny - y*nx) / horizontal, z) for x, y, z in vertices]
            else:
                uv = [(x, y) for x, y, _ in vertices]
        self.uv_faces.append(uv)

    def indexed_face(self, indices, slot, smooth=False):
        if smooth:
            self.smooth.add(len(self.faces))
        self.faces.append(indices)
        self.slots.append(SLOTS.index(slot))
        vertices = [self.vertices[index] for index in indices]
        axes = sorted(range(3), key=lambda i: max(p[i] for p in vertices) - min(p[i] for p in vertices))[-2:]
        self.uv_faces.append([(point[axes[1]], point[axes[0]]) for point in vertices])

    def rectangle(self, ax, ay, bx, by, z, slot):
        self.face([(ax, ay, z), (bx, ay, z), (bx, by, z), (ax, by, z)], slot)


def cad_part(g, recipe):
    kind = recipe.kind
    values = cad_geometry.dimensions(kind)
    for field in ("width", "depth", "height"):
        if field in values:
            values[field] = getattr(recipe, field)
    if kind in {"ROOM", "WALL"}:
        opening = recipe.opening_width
        values.update(thickness=.15 if kind == "ROOM" else recipe.depth,
                      door_wall=("BACK" if kind == "ROOM" else "FRONT") if opening else "NONE",
                      door_width=opening or .9, door_height=recipe.opening_height)
        if kind == "ROOM":
            values.update(wall_front=not recipe.open_front, door_offset=0)
    if kind == "CHAIR":
        values["seat"] = min(.46, recipe.height * .54)
    legacy = cad_geometry.mesh_geometry(kind, cad_geometry.validate(kind, values))
    g.vertices = legacy.vertices
    g.faces = legacy.faces
    mapping = ("finish", "structure", "finish", "structure", "finish", "glass")
    g.slots = [SLOTS.index(mapping[slot]) for slot in legacy.slots]
    for face in g.faces:
        vertices = [g.vertices[i] for i in face]
        axes = sorted(range(3), key=lambda i: max(v[i] for v in vertices) - min(v[i] for v in vertices))[-2:]
        g.uv_faces.append([(v[axes[1]], v[axes[0]]) for v in vertices])


def door(g, recipe):
    w, d, h = recipe.width, recipe.depth, recipe.height
    x, y = w / 2, d / 2
    bar = min(.055, w * .06, h * .06)
    g.box((-x, -y, 0), (-x+bar, y, h), "finish")
    g.box((x-bar, -y, 0), (x, y, h), "finish")
    g.box((-x+bar, -y, h-bar), (x-bar, y, h), "finish")
    g.box((-x+bar, -y, 0), (x-bar, y, bar*.5), "structure")
    nodes = [(-x+bar, x-bar, 0)]
    if recipe.kind == "SLIDER":
        lead = (x-bar*2) * recipe.door_open
        nodes = [(-x+bar+lead, bar*.5+lead, -y*.44), (-bar*.5, x-bar, y*.44)]
    for left, right, plane in nodes:
        thickness = min(.012, d*.12)
        panel = bar*.55
        for start in (left, right-panel):
            g.box((start, plane-thickness, bar*.5), (start+panel, plane+thickness, h-bar), "finish")
        for z in (bar*.5, h-bar-panel):
            g.box((left+panel, plane-thickness, z), (right-panel, plane+thickness, z+panel), "finish")
        g.box((left+panel, plane-thickness*.38, bar*.5+panel),
              (right-panel, plane+thickness*.38, h-bar-panel), "glass")
        g.box((right-panel*2.4, plane-thickness*2.2, h*.44),
              (right-panel*1.7, plane+thickness*2.2, h*.57), "structure")


def furniture(g, recipe):
    x, y, h = recipe.width/2, recipe.depth/2, recipe.height
    t = min(.07, x*.26, y*.26, h*.14)
    if recipe.kind == "BOOKCASE":
        g.box((-x, y-t, 0), (x, y, h), "structure")
        for a in (-x, x-t):
            g.box((a, -y, 0), (a+t, y-t, h), "finish")
        for i in range(5):
            z = (h-t)*i/4
            g.box((-x+t, -y, z), (x-t, y-t, z+t), "finish")
        return
    if recipe.kind == "SOFA":
        g.box((-x, -y, h*.12), (x, y, h*.42), "structure")
        g.box((-x, y*.57, h*.32), (x, y, h), "finish")
        for a, b in ((-x, -x*.82), (x*.82, x)):
            g.box((a, -y, h*.32), (b, y*.64, h*.70), "finish")
        for i in range(3):
            step = x*1.64/3
            a = -x*.82 + i*step
            g.box((a+t*.1, -y*.98, h*.4), (a+step-t*.1, y*.58, h*.55), "finish")
        return
    for a in (-x+t, x-t*2):
        for b in (-y+t, y-t*2):
            g.box((a, b, 0), (a+t, b+t, h-t), "structure")
    g.box((-x, -y, h-t), (x, y, h), "finish")


def round_points(x, y, radius):
    if radius <= 0:
        return [(x, y), (-x, y), (-x, -y), (x, -y)]
    points = []
    for corner, (cx, cy) in enumerate(((x-radius, y-radius), (-x+radius, y-radius),
                                        (-x+radius, -y+radius), (x-radius, -y+radius))):
        for j in range(9):
            angle = pi/2 * (corner + j/8)
            points.append((cx+radius*cos(angle), cy+radius*sin(angle)))
    return points


def pool_outline(x, y, recipe, margin=0):
    if recipe.pool_shape == "OVAL":
        return [((x+margin)*cos(tau*i/64), (y+margin)*sin(tau*i/64)) for i in range(64)]
    if recipe.pool_shape == "ROUNDED":
        radius = min(recipe.corner_radius, min(x, y)*.92)
        return round_points(x+margin, y+margin, radius+margin)
    return round_points(x+margin, y+margin, 0)


def ring(g, inside, outside, z, slot):
    for i, a in enumerate(inside):
        j = (i+1) % len(inside)
        g.face([(*a, z), (*outside[i], z), (*outside[j], z), (*inside[j], z)], slot)


def pool(g, recipe):
    x, y, depth = recipe.width/2, recipe.depth/2, recipe.height
    inner = pool_outline(x, y, recipe)
    coping = pool_outline(x, y, recipe, .18)
    deck = pool_outline(x, y, recipe, recipe.deck_width+.18)
    g.face([(*p, -depth) for p in inner], "finish")
    for i, a in enumerate(inner):
        b = inner[(i+1) % len(inner)]
        g.face([(*b, -depth), (*a, -depth), (*a, 0), (*b, 0)], "finish")
    ring(g, inner, coping, .025, "structure")
    ring(g, coping, deck, 0, "structure")
    g.face([(*p, -min(.17, depth*.22)) for p in inner], "water")


def strip(g, a, b, width, z, slot="lines"):
    dx, dy = b[0]-a[0], b[1]-a[1]
    length = max((dx*dx+dy*dy)**.5, 1e-8)
    u, v = -dy*width*.5/length, dx*width*.5/length
    g.face([(a[0]-u, a[1]-v, z), (b[0]-u, b[1]-v, z),
            (b[0]+u, b[1]+v, z), (a[0]+u, a[1]+v, z)], slot)


def arc(g, cx, cy, radius, first, span, width, z, slot="lines"):
    points = [(cx+radius*cos(first+i*span/40), cy+radius*sin(first+i*span/40)) for i in range(41)]
    for a, b in zip(points, points[1:]):
        strip(g, a, b, width, z, slot)


def court(g, recipe):
    x, y = recipe.width/2, recipe.depth/2
    g.box((-x, -y, -recipe.height), (x, y, 0), "finish")
    size = min(x/7.5, y/(14 if recipe.full_court else 7))
    line = .055*size
    signs = (-1, 1) if recipe.full_court else (-1,)
    outline = [(-x+.13*size, -y+.13*size), (x-.13*size, -y+.13*size),
               (x-.13*size, y-.13*size), (-x+.13*size, y-.13*size)]
    for a, b in zip(outline, outline[1:]+outline[:1]):
        strip(g, a, b, line, .006)
    if recipe.full_court:
        strip(g, (outline[0][0], 0), (outline[1][0], 0), line, .006)
        arc(g, 0, 0, 1.8*size, 0, tau, line, .006)
    for sign in signs:
        base = sign * (y-.15*size)
        hoop = base - sign*1.35*size
        free = base - sign*5.7*size
        key = 2.45*size
        for a in (-key, key):
            strip(g, (a, base), (a, free), line, .006)
        strip(g, (-key, free), (key, free), line, .006)
        arc(g, 0, free, 1.8*size, 0 if sign < 0 else pi, pi, line, .006)
        arc(g, 0, hoop, 6.55*size, 0 if sign < 0 else pi, pi, line, .006)
        pole = base + sign*.35*size
        h = 3.05*size
        g.box((-.06*size, pole-.06*size, 0), (.06*size, pole+.06*size, h+.65*size), "structure")
        board = hoop + sign*.28*size
        g.box((-1*size, board-.04*size, h-.16*size), (1*size, board+.04*size, h+.95*size), "glass")
        g.box((-.06*size, min(board,pole)-.02*size, h+.60*size),
              (.06*size, max(board,pole)+.02*size, h+.69*size), "structure")
        arc(g, 0, hoop, .23*size, 0, tau, .027*size, h, "lines")


def lobes(g, center, radii, slot, rng):
    cx, cy, cz = center
    rx, ry, rz = radii
    rings = []
    for row in range(7):
        angle = pi*(row+.1)/6.2
        rings.append([(cx+rx*sin(angle)*cos(tau*i/12)*rng.uniform(.88, 1.12),
                       cy+ry*sin(angle)*sin(tau*i/12)*rng.uniform(.88, 1.12),
                       cz+rz*cos(angle)) for i in range(12)])
    g.face(rings[0], slot)
    for a, b in zip(rings, rings[1:]):
        for i in range(len(a)):
            j = (i+1) % len(a)
            g.face([a[j], a[i], b[i], b[j]], slot)
    g.face(list(reversed(rings[-1])), slot)


def stem(g, x, y, height, slot):
    count = 12
    base = [(x*cos(tau*i/count), y*sin(tau*i/count), 0) for i in range(count)]
    top = [(a*.66, b*.66, height) for a,b,_ in base]
    g.face(top, slot)
    for i in range(count):
        j = (i+1) % count
        g.face([base[i], base[j], top[j], top[i]], slot)


def nature(g, recipe):
    x, y, h = recipe.width/2, recipe.depth/2, recipe.height
    rng = Random(recipe.seed)
    if recipe.kind == "GRASS":
        g.box((-x, -y, -h), (x, y, 0), "finish")
        count = min(14000, int(recipe.width*recipe.depth*recipe.grass_density))
        for _ in range(count):
            a, b = rng.uniform(-x, x), rng.uniform(-y, y)
            length = rng.uniform(.035, .13)
            slope = rng.uniform(-.07, .07)
            width = rng.uniform(.008, .019)
            g.face([(a-width/2,b,0), (a+width/2,b,0), (a+slope,b+.023,length)], "foliage")
        return
    if recipe.kind == "ROCK":
        lobes(g, (0, 0, h*.40), (x, y, h*.55), "finish", rng)
        return
    if recipe.kind == "PLANTER":
        stem(g, x*.86, y*.86, h*.36, "finish")
        lobes(g, (0, 0, h*.39), (x*.63, y*.63, h*.06), "soil", rng)
        stem(g, x*.10, y*.10, h*.79, "foliage")
    else:
        stem(g, x*.10, y*.10, h*.68, "finish")
    for i in range(5):
        angle = tau*i/5
        lobes(g, (x*.48*cos(angle), y*.48*sin(angle), h*rng.uniform(.62, .79)),
              (x*.59, y*.59, h*.25), "foliage", rng)
    lobes(g, (0, 0, h*.84), (x*.59, y*.59, h*.17), "foliage", rng)


BUILD = {
    "ROOM": cad_part, "WALL": cad_part, "DESK": cad_part, "CHAIR": chair_geometry.build, "MONITOR": cad_part,
    "GLASS": door, "SLIDER": door, "TABLE": furniture, "SOFA": furniture, "BOOKCASE": furniture,
    "POOL": pool, "COURT": court, "GRASS": nature, "TREE": nature, "ROCK": nature, "PLANTER": nature,
}


def generate(recipe):
    g = Geometry()
    BUILD[recipe.kind](g, recipe)
    return g
