"""Consume a Studio CAD artifact in Blender background mode."""

import hashlib
import json
import math
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cad_scene import evaluate_target
from cad_worker import canonical_bytes, output_path
from chunk_quality import quality_for
from validate_shot_pipeline import project_path, require


def node_math(nodes, links, operation, a, b):
    node = nodes.new("ShaderNodeMath")
    node.operation = operation
    for index, value in enumerate((a, b)):
        if isinstance(value, (int, float)):
            node.inputs[index].default_value = value
        else:
            links.new(value, node.inputs[index])
    return node.outputs[0]


class Materials:
    def __init__(self, root, chunk, final_size):
        self.root = root
        self.directory = chunk["sequence"]["directory"]
        self.pattern = chunk["sequence"]["filename_pattern"]
        self.final_size = final_size
        size = chunk["sequence"]["resolution"]
        self.pass_size = int(size["width"]), int(size["height"])
        self.raw = {}
        self.prepared = {}

    def image(self, path, color, store):
        key = (path, color)
        if key not in store:
            image = bpy.data.images.load(str(path))
            image.colorspace_settings.name = color
            store[key] = image
        return store[key]

    def material(self, part):
        material = bpy.data.materials.new("CAD material:" + part["id"])
        material.use_nodes = True
        nodes, links = material.node_tree.nodes, material.node_tree.links
        nodes.clear()
        output = nodes.new("ShaderNodeOutputMaterial")
        emission = nodes.new("ShaderNodeEmission")
        emission.inputs["Color"].default_value = (.22, .22, .22, 1)
        links.new(emission.outputs[0], output.inputs["Surface"])
        layers = []
        previous_alpha = 0
        previous_color = None
        for binding in part["textures"]:
            texture = nodes.new("ShaderNodeTexImage")
            texture.extension = "CLIP"
            uv = nodes.new("ShaderNodeTexCoord").outputs["UV"]
            mapping = nodes.new("ShaderNodeMapping")
            links.new(uv, mapping.inputs["Vector"])
            links.new(mapping.outputs[0], texture.inputs["Vector"])
            alpha = nodes.new("ShaderNodeValue")
            coverage = node_math(nodes, links, "MULTIPLY", texture.outputs["Alpha"], alpha.outputs[0])
            mask_texture = None
            if binding["mask_path"]:
                mask_texture = nodes.new("ShaderNodeTexImage")
                mask_texture.extension = "CLIP"
                links.new(uv, mask_texture.inputs["Vector"])
                if binding["mask_channel"] == "alpha":
                    mask = mask_texture.outputs["Alpha"]
                else:
                    luma = nodes.new("ShaderNodeRGBToBW")
                    links.new(mask_texture.outputs["Color"], luma.inputs[0])
                    mask = luma.outputs[0]
                # Baked raster alpha already contains the layer mask.
                gate = nodes.new("ShaderNodeValue")
                delta = node_math(nodes, links, "SUBTRACT", mask, 1)
                mask = node_math(nodes, links, "ADD", node_math(nodes, links, "MULTIPLY", delta, gate.outputs[0]), 1)
                coverage = node_math(nodes, links, "MULTIPLY", coverage, mask)
            else:
                gate = None
            source_color = texture.outputs["Color"]
            if previous_color is not None:
                remainder = node_math(nodes, links, "SUBTRACT", 1, coverage)
                combined = node_math(nodes, links, "ADD", coverage,
                                     node_math(nodes, links, "MULTIPLY", previous_alpha, remainder))
                mix = nodes.new("ShaderNodeMixRGB")
                links.new(node_math(nodes, links, "DIVIDE", coverage, combined), mix.inputs[0])
                links.new(previous_color, mix.inputs[1])
                links.new(source_color, mix.inputs[2])
                source_color, coverage = mix.outputs[0], combined
            previous_color, previous_alpha = source_color, coverage
            layers.append((binding, texture, mapping, alpha, mask_texture, gate))
        if layers:
            links.new(previous_color, emission.inputs["Color"])
            mix = nodes.new("ShaderNodeMixShader")
            links.new(previous_alpha, mix.inputs[0])
            links.new(nodes.new("ShaderNodeBsdfTransparent").outputs[0], mix.inputs[1])
            links.new(emission.outputs[0], mix.inputs[2])
            links.new(mix.outputs[0], output.inputs["Surface"])
        return material, layers

    def set_frame(self, layers, frame):
        stale, self.prepared = self.prepared, {}
        for binding, texture, mapping, alpha, mask_texture, gate in layers:
            filename = self.pattern % frame
            path = project_path(self.root, f'{self.directory}/raster/layers/{binding["layer_id"]}/{filename}')
            if binding["prepared_eligible"] and path.is_file():
                texture.image = self.image(path, "sRGB", self.prepared)
                require(tuple(texture.image.size) == self.pass_size, str(path.name),
                        "prepared raster pass has incorrect dimensions")
                alpha.outputs[0].default_value = 1
                placement = binding["placement"]
                if placement:
                    width, height = self.pass_size
                    sx, sy = width / self.final_size[0], height / self.final_size[1]
                    x = math.floor(placement["x"] * sx + .5)
                    y = math.floor(placement["y"] * sy + .5)
                    w = max(1, math.floor((placement["x"] + placement["width"]) * sx + .5) - x)
                    h = max(1, math.floor((placement["y"] + placement["height"]) * sy + .5) - y)
                    scale = w / width, h / height, 1
                    offset = x / width, 1 - (y + h) / height, 0
                else:
                    scale, offset = (1, 1, 1), (0, 0, 0)
                if gate:
                    gate.outputs[0].default_value = 0
            else:
                color = "sRGB" if binding["color_space"] == "srgb" else "Non-Color"
                texture.image = self.image(project_path(self.root, binding["color_path"]), color, self.raw)
                alpha.outputs[0].default_value = binding["opacity"]
                scale, offset = (1, 1, 1), (0, 0, 0)
                if gate:
                    mask_texture.image = self.image(project_path(self.root, binding["mask_path"]), "Non-Color", self.raw)
                    gate.outputs[0].default_value = 1
            mapping.inputs["Location"].default_value = offset
            mapping.inputs["Scale"].default_value = scale
        for image in stale.values():
            if image.users == 0:
                bpy.data.images.remove(image)


def meters(coords):
    return Vector([value / 1000 for value in coords])


def build_scene(payload, root, render_threads=2):
    scene = bpy.context.scene
    for item in list(scene.objects):
        bpy.data.objects.remove(item, do_unlink=True)
    scene["lightek_continuity_hash"] = payload["continuity_hash"]
    scene["lightek_continuity_state_id"] = payload["continuity_state_id"]
    scene.unit_settings.system = "METRIC"
    for name, anchor in payload["anchors"].items():
        obj = bpy.data.objects.new("anchor:" + name, None)
        scene.collection.objects.link(obj)
        obj.location = meters(anchor["world_position_mm"])
        obj.rotation_euler = Matrix(anchor["basis"]).to_euler()
        obj["lightek_anchor_id"] = name
        obj.empty_display_size = .08

    assemblies = {}

    def collection(name):
        if name not in assemblies:
            item = payload["assemblies"][name]
            parent = collection(item["parent_id"]) if item.get("parent_id") else scene.collection
            assemblies[name] = bpy.data.collections.new("assembly:" + name)
            assemblies[name]["lightek_anchor_id"] = item["anchor_id"]
            parent.children.link(assemblies[name])
        return assemblies[name]

    for name in payload["assemblies"]:
        collection(name)

    final = payload["final_resolution"]
    materials = Materials(root, payload["chunk"], (final["width"], final["height"]))
    objects, cameras, layers = {}, {}, []
    for name, part in payload["geometry"].items():
        mesh = bpy.data.meshes.new("CAD mesh:" + name)
        source = part["mesh"]
        mesh.from_pydata([meters(vertex) for vertex in source["vertices_mm"]], [], source["faces"])
        mesh.update()
        uv = mesh.uv_layers.new(name="CAD UV")
        for face, coords in zip(mesh.polygons, source["uv"]):
            for index, point in zip(face.loop_indices, coords):
                uv.data[index].uv = point
        objects[name] = bpy.data.objects.new("part:" + name, mesh)
        parent = assemblies.get(part.get("assembly_id"), scene.collection)
        parent.objects.link(objects[name])
        objects[name]["lightek_geometry_id"] = name
        material, material_layers = materials.material(part)
        mesh.materials.append(material)
        layers.extend(material_layers)
    for name, item in payload["cameras"].items():
        cameras[name] = bpy.data.objects.new("camera:" + name, bpy.data.cameras.new("CAD lens:" + name))
        scene.collection.objects.link(cameras[name])
        cameras[name]["lightek_camera_id"] = name
        cameras[name]["lightek_rig"] = item["rig"]
        if item.get("guide_anchor_id"):
            cameras[name]["lightek_guide_anchor_id"] = item["guide_anchor_id"]
    scene.camera = cameras[payload["active_camera_id"]]
    size = payload["chunk"]["sequence"]["resolution"]
    scene.render.resolution_x, scene.render.resolution_y = int(size["width"]), int(size["height"])
    scene.render.resolution_percentage = 100
    scene.render.fps = payload["fps"]
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = quality_for(payload["chunk"]).cycles_samples
    scene.cycles.use_denoising = False
    scene.render.threads_mode = "FIXED"
    scene.render.threads = render_threads
    scene.view_settings.view_transform = "Standard"
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    return scene, materials, objects, cameras, layers


def apply_frame(payload, stage, frame, evaluated=None):
    scene, materials, objects, cameras, layers = stage
    scene.frame_set(frame + 1)
    for name, obj in objects.items():
        current = evaluated["geometry"][name] if evaluated else evaluate_target(payload, "geometry", name, frame)
        obj.location = meters(current["position_mm"])
        pose = Matrix(current["basis"]) @ Matrix.Rotation(math.radians(current["rotation_deg"]), 3, "Z")
        obj.rotation_euler = pose.to_euler()
        obj.scale = (current["scale"],) * 3
    for name, obj in cameras.items():
        current = evaluated["cameras"][name] if evaluated else evaluate_target(payload, "camera", name, frame)
        obj.location = meters(current["position_mm"])
        direction = meters(current["target_mm"]) - obj.location
        require(direction.length > .000001, name, "animated camera coincides with its target")
        pose = direction.to_track_quat("-Z", "Y").to_matrix()
        obj.rotation_euler = (pose @ Matrix.Rotation(math.radians(current["rotation_deg"]), 3, "Z")).to_euler()
        obj.data.lens = current["focal_length_mm"]
        # Camera scale acts as an optical zoom multiplier.
        obj.data.lens *= current["scale"]
        obj.data.dof.use_dof = True
        obj.data.dof.focus_distance = direction.length * current.get("focus_scale", 1)
        obj.data.dof.aperture_fstop = current["aperture_f"]
    materials.set_frame(layers, frame)


def main():
    root_arg, relative, action, continuity, scene_hash, state_path, threads = sys.argv[sys.argv.index("--") + 1:]
    root = Path(root_arg).resolve()
    with project_path(root, relative).open(encoding="utf-8") as file:
        payload = json.load(file)
    require(payload["format"] == "lightek.cad-scene" and payload["version"] == 1, "CAD scene", "unknown scene format")
    scene_data = {key: value for key, value in payload.items() if key not in {"chunk", "final_resolution", "scene_hash"}}
    require(payload["continuity_hash"] == continuity and payload["scene_hash"] == scene_hash
            and hashlib.sha256(canonical_bytes(scene_data)).hexdigest() == scene_hash,
            "CAD scene", "artifact changed after dispatch")
    chunk = payload["chunk"]
    sequence = chunk["sequence"]
    directory = sequence["directory"]
    states = {}
    if state_path != "-":
        with project_path(root, state_path).open(encoding="utf-8") as source:
            rendered = json.load(source)
        expected = list(range(chunk["start_frame"], chunk["end_frame_exclusive"]))
        require(rendered["scene_hash"] == scene_hash and rendered["continuity_hash"] == continuity
                and [state["frame"] for state in rendered["frames"]] == expected,
                "CAD frame states", "evaluated frame range or hash does not match this chunk")
        states = {state["frame"]: state for state in rendered["frames"]}
    render_threads = int(threads)
    require(1 <= render_threads <= 4, "CAD scene", "invalid render thread count")
    stage = build_scene(payload, root, render_threads)
    scene = stage[0]
    scene.frame_start, scene.frame_end = chunk["start_frame"] + 1, chunk["end_frame_exclusive"]
    if action == "build":
        apply_frame(payload, stage, chunk["start_frame"], states.get(chunk["start_frame"]))
        for image in bpy.data.images:
            if image.source == "FILE" and image.users:
                image.pack()
        path = output_path(root, f"{directory}/cad/scene.blend")
        with TemporaryDirectory(dir=path.parent, prefix=".cad-blend-") as temporary:
            planned = Path(temporary) / "scene.blend"
            bpy.ops.wm.save_as_mainfile(filepath=str(planned), compress=True)
            planned.replace(path)
    else:
        require(action == "render", "CAD scene", "unsupported action")
        destination = output_path(root, directory)
        with TemporaryDirectory(dir=destination, prefix=".cad-frames-") as temporary:
            for frame in range(chunk["start_frame"], chunk["end_frame_exclusive"]):
                apply_frame(payload, stage, frame, states.get(frame))
                filename = sequence["filename_pattern"] % frame
                planned = Path(temporary) / filename
                scene.render.filepath = str(planned)
                bpy.ops.render.render(write_still=True)
                planned.replace(output_path(root, f"{directory}/{filename}"))
                print(f"LTK_CAD_FRAME {frame}", flush=True)


if __name__ == "__main__":
    main()
