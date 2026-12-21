"""Resolve a validated Studio shot into portable, deterministic CAD scene data."""

import math

from validate_shot_pipeline import continuity_hash, indexed, lookup, require


AXES = {"x": 0, "y": 1, "z": 2}
IDENTITY = ((1, 0, 0), (0, 1, 0), (0, 0, 1))
EASE = {"ease_in": (.42, 0, 1, 1), "ease_out": (0, 0, .58, 1), "ease_in_out": (.42, 0, .58, 1)}


def rounded(values):
    return [round(value, 9) or 0 for value in values]


def rotation(angles):
    x, y, z = (math.radians(value / 1000) for value in angles)
    cx, cy, cz = (math.cos(angle) for angle in (x, y, z))
    sx, sy, sz = (math.sin(angle) for angle in (x, y, z))
    return (
        (cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx),
        (sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx),
        (-sy, cy * sx, cy * cx),
    )


def dot(a, b):
    return sum(x * y for x, y in zip(a, b))


def project(basis, point):
    return [dot(row, point) for row in basis]


def resolve_anchors(items):
    source = indexed(items, "CAD anchors")
    resolved = {}
    active = set()

    def visit(name):
        if name not in resolved:
            require(name not in active, "CAD anchors", "anchor parent cycle")
            active.add(name)
            raw = lookup(source, name, "CAD anchor")
            parent_id = raw.get("parent_id")
            parent = visit(parent_id) if parent_id else None
            parent_basis = parent["basis"] if parent else IDENTITY
            parent_position = parent["world_position_mm"] if parent else (0, 0, 0)
            local = raw["position_mm"]
            basis = rotation(raw.get("rotation_mdeg", (0, 0, 0)))
            resolved[name] = {
                "id": name, "parent_id": parent_id,
                "position_mm": list(map(int, local)),
                "world_position_mm": rounded(x + y for x, y in zip(parent_position, project(parent_basis, local))),
                "basis": [rounded(dot(row, column) for column in zip(*basis)) for row in parent_basis],
            }
            active.remove(name)
        return resolved[name]

    return {name: visit(name) for name in sorted(source)}


def within_mount(anchors, anchor, mount):
    while anchor:
        if anchor == mount:
            return True
        anchor = anchors[anchor]["parent_id"]
    return False


def resolve_dimensions(parts, constraints):
    links = {}
    for item in constraints:
        dest = item["geometry_id"], item["axis"]
        source = item["source_geometry_id"], item["source_axis"]
        lookup(parts, dest[0], "CAD dimension destination")
        lookup(parts, source[0], "CAD dimension source")
        require(dest not in links, "CAD dimensions", "dimension is constrained more than once")
        links[dest] = source, int(item["offset_mm"])

    values = {}
    visiting = set()

    def dimension(key):
        if key not in values:
            require(key not in visiting, "CAD dimensions", "dimension constraint cycle")
            visiting.add(key)
            if key in links:
                source, offset = links[key]
                value = dimension(source) + offset
            else:
                value = int(parts[key[0]]["dimensions_mm"][AXES[key[1]]])
            require(0 <= value <= 1000000, "CAD dimensions", "resolved size is outside the geometry bounds")
            values[key] = value
            visiting.remove(key)
        return values[key]

    return {name: [dimension((name, axis)) for axis in AXES] for name in parts}


def mesh_for(primitive, dimensions):
    x, y, z = dimensions
    require(x > 0 and y > 0 and (z == 0 if primitive == "plane" else z > 0),
            "CAD geometry", "invalid resolved dimensions for " + primitive)
    quad = [[0, 0], [1, 0], [1, 1], [0, 1]]
    if primitive == "plane":
        vertices = [[-x / 2, -y / 2, 0], [x / 2, -y / 2, 0], [x / 2, y / 2, 0], [-x / 2, y / 2, 0]]
        polygons, texcoords = [[0, 1, 2, 3]], [quad]
    elif primitive == "box":
        vertices = [[xx * x / 2, yy * y / 2, zz * z / 2]
                    for zz in (-1, 1) for yy in (-1, 1) for xx in (-1, 1)]
        polygons = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4],
                    [1, 3, 7, 5], [3, 2, 6, 7], [2, 0, 4, 6]]
        texcoords = [quad] * len(polygons)
    elif primitive == "cylinder":
        sides = 16
        circle = [(math.cos(math.tau * n / sides), math.sin(math.tau * n / sides)) for n in range(sides)]
        vertices = [rounded((xx * x / 2, yy * y / 2, zz * z / 2))
                    for zz in (-1, 1) for xx, yy in circle]
        polygons, texcoords = [], []
        for n in range(sides):
            following = (n + 1) % sides
            u, v = n / sides, (n + 1) / sides
            polygons.append([n, following, following + sides, n + sides])
            texcoords.append([[u, 0], [v, 0], [v, 1], [u, 1]])
        polygons.extend([list(reversed(range(sides))), list(range(sides, 2 * sides))])
        cap = [rounded(((xx + 1) / 2, (yy + 1) / 2)) for xx, yy in circle]
        texcoords.extend([list(reversed(cap)), cap])
    else:  # A bowed, open relief card facing the camera side of the stage (-Y).
        vertices = [[x * (u / 4 - .5), -z * (u * (4 - u) * v * (4 - v) / 16), y * v / 4]
                    for v in range(5) for u in range(5)]
        polygons, texcoords = [], []
        for v in range(4):
            for u in range(4):
                i = v * 5 + u
                polygons.append([i, i + 1, i + 6, i + 5])
                texcoords.append([[u / 4, v / 4], [(u + 1) / 4, v / 4],
                                  [(u + 1) / 4, (v + 1) / 4], [u / 4, (v + 1) / 4]])
    return {"vertices_mm": vertices, "faces": polygons, "uv": texcoords}


def resolve_scene(shot):
    """Resolve CAD-specific references and constraints after shot/manifest preflight."""
    cad, state = shot["cad"], shot["continuity"]
    anchors = resolve_anchors(state["anchors"])
    assemblies = indexed(cad.get("assemblies", []), "CAD assemblies")
    for item in assemblies.values():
        lookup(anchors, item["anchor_id"], "CAD assembly anchor")
        parent = item.get("parent_id")
        if parent:
            parent_mount = lookup(assemblies, parent, "CAD parent assembly")["anchor_id"]
            require(item["anchor_id"] != parent_mount and within_mount(anchors, item["anchor_id"], parent_mount),
                    "CAD assembly", "child assembly mount must descend from its parent mount")

    parts = indexed(cad["geometry"], "CAD parts")
    dimensions = resolve_dimensions(parts, cad.get("dimension_constraints", []))
    gimp = shot["gimp"]
    assets = indexed(gimp["assets"], "CAD raster assets")
    layers = indexed(gimp["layers"], "CAD GIMP layers")
    bindings = {name: [] for name in parts}
    for item in cad["bindings"]:
        layer = layers[item["layer_id"]]
        default_mask = layer.get("mask_id")
        mask = item.get("mask_id", default_mask)
        color = assets[layer["raster_id"]]
        bindings[item["geometry_id"]].append({
            "layer_id": layer["id"], "z_order": layer["z_order"],
            "color_path": color["path"], "color_space": color["color_space"],
            "mask_path": assets[mask]["path"] if mask else None,
            "mask_channel": layer.get("mask_channel", "luma") if mask == default_mask else "luma",
            "prepared_eligible": mask == default_mask,
            "placement": layer.get("placement"), "opacity": layer["opacity"],
            "projection": item["projection"],
        })

    geometry = {}
    for name, part in sorted(parts.items()):
        mount = lookup(anchors, part["anchor_id"], "CAD part anchor")
        group = part.get("assembly_id")
        if group:
            assembly = lookup(assemblies, group, "CAD part assembly")
            require(within_mount(anchors, mount["id"], assembly["anchor_id"]),
                    "CAD part", "part anchor must descend from its assembly mount")
        geometry[name] = {
            **part, "dimensions_mm": dimensions[name],
            "mesh": mesh_for(part["primitive"], dimensions[name]),
            "textures": sorted(bindings[name], key=lambda binding: binding["z_order"]),
        }

    cameras = {}
    for camera in sorted(cad["cameras"], key=lambda item: item["id"]):
        mount = lookup(anchors, camera["anchor_id"], "CAD camera mount")
        aim = lookup(anchors, camera["target_anchor_id"], "CAD camera target")
        require(mount["world_position_mm"] != aim["world_position_mm"], "CAD camera", "mount and target coincide")
        guide_id = camera.get("guide_anchor_id")
        if guide_id:
            guide = lookup(anchors, guide_id, "CAD camera rig guide")
            require(camera["rig"] in {"dolly", "technocrane", "steadicam"}
                    and guide["world_position_mm"] != mount["world_position_mm"],
                    "CAD camera rig", "guide anchor requires a moving rig and a distinct position")
        cameras[camera["id"]] = camera

    tracks = {"geometry": {}, "camera": {}}
    for track in shot["js"]["motion"]:
        target = tracks[track["target_type"]].setdefault(track["target_id"], {})
        target[track["property"]] = track["keyframes"]
    return {
        "format": "lightek.cad-scene", "version": 1, "shot_id": shot["shot_id"],
        "continuity_state_id": state["state_id"], "continuity_hash": continuity_hash(state),
        "coordinate_system": state["coordinate_system"], "axis_side": state["axis_side"],
        "active_camera_id": state["active_camera_id"], "fps": int(shot["fps"]),
        "anchors": anchors, "assemblies": assemblies, "geometry": geometry, "cameras": cameras, "tracks": tracks,
    }


def track_value(keys, frame, default):
    """Evaluate the outgoing easing on a shot-local keyframe segment."""
    before = None
    for after in keys:
        if after["frame"] <= frame:
            before = after
            continue
        if before is None:
            return default
        easing = before["easing"]
        if easing == "hold" or frame == before["frame"]:
            return before["value"]
        weight = (frame - before["frame"]) / (after["frame"] - before["frame"])
        if easing != "linear":
            points = EASE[easing] if isinstance(easing, str) else [easing[k] for k in ("x1", "y1", "x2", "y2")]
            x1, y1, x2, y2 = points

            def axis(t, a, b):
                return 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t ** 2 * b + t ** 3

            lo, hi = 0, 1
            for _ in range(24):
                mid = (lo + hi) / 2
                if axis(mid, x1, x2) < weight:
                    lo = mid
                else:
                    hi = mid
            weight = axis((lo + hi) / 2, y1, y2)
        return before["value"] + (after["value"] - before["value"]) * weight
    return before["value"] if before else default


def evaluate_target(scene, kind, target_id, frame):
    collection = scene["geometry"] if kind == "geometry" else scene["cameras"]
    item = lookup(collection, target_id, "CAD animation target")
    anchor = scene["anchors"][item["anchor_id"]]
    tracks = scene["tracks"][kind].get(target_id, {})

    def evaluate(prop, default):
        return track_value(tracks.get(prop, []), frame, default)

    local = [evaluate(axis + "_mm", default) for axis, default in zip(AXES, anchor["position_mm"])]
    parent = scene["anchors"].get(anchor["parent_id"])
    position = local if not parent else [a + b for a, b in zip(parent["world_position_mm"], project(parent["basis"], local))]
    result = {"position_mm": rounded(position), "basis": anchor["basis"],
              "scale": evaluate("scale", 1), "rotation_deg": evaluate("rotation_deg", 0)}
    if kind == "camera":
        result.update(target_mm=scene["anchors"][item["target_anchor_id"]]["world_position_mm"],
                      focal_length_mm=evaluate("focal_length_mm", item["focal_length_mm"]),
                      aperture_f=evaluate("aperture_f", item["aperture_f"]))
    return result
