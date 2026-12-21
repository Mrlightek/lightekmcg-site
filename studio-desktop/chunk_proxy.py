"""Low-poly UV proxies and deterministic F-curve helpers for Blender."""
import math
from pathlib import Path

import bpy


def curves(owner):
    animation = owner.animation_data
    if not animation or not animation.action:
        return ()
    action = animation.action
    if hasattr(action, "fcurves"):
        return action.fcurves
    if action.layers and animation.action_slot:
        bag = action.layers[0].strips[0].channelbag(animation.action_slot)
        return bag.fcurves if bag else ()
    return ()


def set_interpolation(owner, modes=None, default="BEZIER"):
    for curve in curves(owner):
        for point in curve.keyframe_points:
            point.interpolation = (modes or {}).get(round(point.co.x), default)
            if point.interpolation == "BEZIER":
                point.handle_left_type = point.handle_right_type = "AUTO_CLAMPED"


def region(value):
    if isinstance(value, (tuple, list)) and len(value) == 4:
        x, y, width, height = value
        if (all(type(number) in (int, float) and math.isfinite(number) for number in value)
            and x >= 0 and y >= 0 and width > 0 and height > 0 and x + width <= 1.000001
            and y + height <= 1.000001):
            return tuple(value)
    return None


def choose_reference(entry, camera, files):
    views = entry.get("views") or {}
    close = "close" in camera.get("name", "").lower()
    side = abs((camera.get("rig") or {}).get("azimuth", 0)) >= 30
    order = ["close", "side", "front"] if close else ["side", "front", "close"] if side else ["front", "side", "close"]
    for slot in [*order, "sheet", "fallback"]:
        name = views.get(slot) if slot != "fallback" else entry.get("image")
        if not name:
            continue
        try:
            image = bpy.data.images.load(str(files / name), check_existing=True)
            if image.size[0] < 1 or image.size[1] < 1:
                continue
        except RuntimeError:
            continue
        crop = region((entry.get("uvRegions") or {}).get(slot))
        if crop is None and slot == "sheet" and entry.get("sheetLayout") == "studio-three-panel":
            # Canvas coordinates are top-down, while Blender UV coordinates are bottom-up.
            x = 976 if close else 496 if side else 16
            crop = (x/1440, (860-788)/860, 448/1440, 692/860)
        return image, crop or (0, 0, 1, 1), slot
    return None, (0, 0, 1, 1), "placeholder"


def build_proxy(entry, position, height, camera, files, spoof):
    image, crop, slot = choose_reference(entry, camera, files)
    name = entry["name"][:64]
    aspect = image.size[0]*crop[2] / (image.size[1]*crop[3]) if image else .48
    width = height * aspect
    columns, rows = (6, 4) if spoof else (4, 3)
    bend = height * (.07 if spoof else .026)
    points = []
    for row in range(rows+1):
        for column in range(columns+1):
            u, v = column/columns, row/rows
            points.append(((u-.5)*width, bend*(2*u-1)**2, v*height))
    faces = []
    for row in range(rows):
        for column in range(columns):
            lower = row*(columns+1)+column
            faces.append((lower, lower+1, lower+columns+2, lower+columns+1))
    mesh = bpy.data.meshes.new(name + " UV proxy")
    mesh.from_pydata(points, [], faces)
    uv = mesh.uv_layers.new(name="Reference UV")
    for loop in mesh.loops:
        row, column = divmod(loop.vertex_index, columns+1)
        uv.data[loop.index].uv = (column/columns, row/rows)
    mesh.update()
    obj = bpy.data.objects.new(name + " proxy", mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = position
    obj["Reference view"] = slot
    obj["UV island"] = "continuous 0–1"

    material = bpy.data.materials.new(name + " reference")
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    output = nodes.get("Material Output")
    if image is None:
        nodes.get("Principled BSDF").inputs["Base Color"].default_value = (.22, .31, .42, 1)
        obj.data.materials.append(material)
        return obj, None, crop

    texture = nodes.new("ShaderNodeTexImage")
    texture.image = image
    texture.extension = "CLIP"
    uv_source = nodes.new("ShaderNodeTexCoord")
    transform = nodes.new("ShaderNodeVectorMath")
    transform.operation = "MULTIPLY_ADD"
    links.new(uv_source.outputs["UV"], transform.inputs[0])
    links.new(transform.outputs["Vector"], texture.inputs["Vector"])
    set_window(transform, crop)
    emission = nodes.new("ShaderNodeEmission")
    links.new(texture.outputs["Color"], emission.inputs[0])
    nodes.remove(nodes.get("Principled BSDF"))
    mix = nodes.new("ShaderNodeMixShader")
    links.new(texture.outputs["Alpha"], mix.inputs[0])
    links.new(nodes.new("ShaderNodeBsdfTransparent").outputs[0], mix.inputs[1])
    links.new(emission.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], output.inputs["Surface"])
    if hasattr(material, "surface_render_method"):
        material.surface_render_method = "DITHERED"
    elif hasattr(material, "blend_method"):
        material.blend_method = "HASHED"
    obj.data.materials.append(material)
    return obj, transform, crop


def set_window(node, crop, frame=None):
    x, y, width, height = crop
    node.inputs[1].default_value = (width, height, 1)
    node.inputs[2].default_value = (x, y, 0)
    if frame is not None:
        for socket in (node.inputs[1], node.inputs[2]):
            socket.keyframe_insert(data_path="default_value", frame=frame)


def animate_visemes(node, base, entry, voice, offset):
    if not node or not entry.get("actor") or entry.get("actor") != voice.get("actor"):
        return
    atlas = {key: region(value) for key, value in (entry.get("visemeRegions") or {}).items()}
    if not any(atlas.values()):
        return
    first = round(offset * 24) + 1
    windows = {}
    for cue in voice.get("cues", []):
        start, end = round(cue["start"]*24), round(cue["end"]*24)
        if end > start:
            windows[first+end] = base
            windows[first+start] = atlas.get(cue["value"]) or base
    set_window(node, base, first)
    for frame, crop in sorted(windows.items()):
        set_window(node, crop, frame)
    set_interpolation(node.id_data, default="CONSTANT")


def animate_proxy(obj, entry, keys):
    if not keys:
        return
    state = {"x": entry["motionX"], "depth": entry.get("depth", 1), "lift": 0,
             "scale": 1, "squash": 1, "rotate": 0}
    timeline = {} if keys[0]["frame"] < 0 else {0: ({}, "BEZIER")}
    for key in keys:
        frame = key["frame"]
        prior = timeline.get(frame, ({}, "BEZIER"))[0]
        timeline[frame] = ({**prior, **key["properties"]}, key["interpolation"])
    modes = {}
    for tick, (changes, interpolation) in sorted(timeline.items()):
        state.update(changes)
        scale, squash = state["scale"], state["squash"]
        obj.location = ((state["x"]-.5)*3.5, (state["depth"]-1)*.8, .01+state["lift"])
        obj.rotation_euler[1] = math.radians(state["rotate"])
        obj.scale = (scale/math.sqrt(squash), scale, scale*squash)
        frame = tick+1
        modes[frame] = interpolation
        for path in ("location", "rotation_euler", "scale"):
            obj.keyframe_insert(data_path=path, frame=frame, group="Storyboard pose")
    set_interpolation(obj, modes)


def animate_camera(camera, meta, native, motion):
    total = max(1, motion.get("total", 1))
    last = total-1
    base_location, base_rotation = camera.location.copy(), camera.rotation_euler.copy()
    initial_lens = camera.data.lens
    move = meta.get("move")
    travel = [native.get("travelX", 0), native.get("travelZ", 0), native.get("travelY", 0)]
    amount = max(.01, min(.25, meta.get("moveAmount", 8)/100))
    if not native and move in ("push", "pull"):
        travel[1] = base_location.y * (-amount if move == "push" else amount)
    if not native and move in ("left", "right"):
        travel[0] = -.24 if move == "left" else .24
    quick = move in ("snapLeft", "snapRight")
    directed_pan = quick or (meta.get("directed") and move in ("left", "right"))
    if directed_pan:
        travel[0] = 0
    timeline = {0: ({}, "BEZIER"), last: ({}, "BEZIER")}
    snap_start, snap_end = round(last*.35), round(last*.59)
    if quick:
        timeline.setdefault(snap_start, ({}, "BEZIER"))
        timeline.setdefault(snap_end, ({}, "BEZIER"))
    for beat in motion.get("camera", []):
        at = beat["frame"]
        timeline[at] = ({**timeline.get(at, ({}, None))[0], **beat["properties"]}, beat["interpolation"])
    if not (any(travel) or native.get("zoomTo") or motion.get("camera") or directed_pan or move == "tilt"):
        return
    state = {"pan": 0, "lift": 0, "depth": 1, "rotate": 0, "tilt": 0, "zoom": 1}
    modes = {}
    for tick, (changes, interpolation) in sorted(timeline.items()):
        state.update(changes)
        phase = tick/max(1, last)
        camera.location = [base_location[i]+travel[i]*phase for i in range(3)]
        camera.location.x += state["pan"]
        camera.location.y += (state["depth"]-1)*2
        camera.location.z += state["lift"]
        camera.rotation_euler = base_rotation
        camera.rotation_euler.x += math.radians(state["tilt"] + (amount*90*phase if move == "tilt" else 0))
        pan = 0
        if directed_pan:
            span = min(1, max(0, (tick-snap_start)/max(1, snap_end-snap_start))) if quick else phase
            pan = (1 if move in ("left", "snapLeft") else -1)*amount*55*span
        camera.rotation_euler.z += math.radians(state["rotate"] + pan)
        camera.data.lens = max(8, min(600, (initial_lens+(native.get("zoomTo", initial_lens)-initial_lens)*phase)*state["zoom"]))
        modes[tick+1] = interpolation
        camera.keyframe_insert("location", frame=tick+1)
        camera.keyframe_insert("rotation_euler", frame=tick+1)
        camera.data.keyframe_insert("lens", frame=tick+1)
    set_interpolation(camera, modes)
    set_interpolation(camera.data, modes)
