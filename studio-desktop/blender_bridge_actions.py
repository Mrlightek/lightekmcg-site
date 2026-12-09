"""Headless finishing operations for Studio bridge jobs."""

from array import array
import math

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Matrix, Vector

from blender_bridge import project_file
from cad_scene import resolve_anchors
from png_verify import verify_png


class ActionFailure(ValueError):
    """A fixed diagnostic safe to return across the bridge."""


def save_scene(output):
    if bpy.ops.wm.save_as_mainfile(filepath=str(output), copy=True, relative_remap=True) != {"FINISHED"}:
        raise ActionFailure("invalid_artifacts")


def anchors(job):
    return resolve_anchors(job["continuity_state"]["anchors"])


def unit_mm(scene):
    return scene.unit_settings.scale_length * 1000


def camera_metrics(scene, job):
    options = job.get("action_options", {})
    origin = options.get("camera_anchor_id")
    if origin is None:
        return {}
    camera = scene.camera.evaluated_get(bpy.context.evaluated_depsgraph_get())
    position = camera.matrix_world.translation * unit_mm(scene)
    points = anchors(job)
    error = (position - Vector(points[origin]["world_position_mm"])).length
    if not math.isfinite(error) or error > 1:
        raise ActionFailure("camera_anchor_mismatch")
    metrics = {"camera_error_mm": round(error), "camera_focal_um": round(camera.data.lens * 1000)}
    frame_anchor = options.get("camera_frame_anchor_id")
    if frame_anchor:
        world = Vector(points[frame_anchor]["world_position_mm"]) / unit_mm(scene)
        view = world_to_camera_view(scene, camera, world)
        if view.z <= 0 or not all(math.isfinite(value) and abs(value) <= 100 for value in (view.x, view.y)):
            raise ActionFailure("camera_anchor_mismatch")
        metrics["camera_frame_ppm"] = [round(value * 1000000) for value in (view.x, view.y)]
    target = options.get("camera_target_anchor_id")
    if target:
        aim = Vector(points[target]["world_position_mm"]) - position
        forward = camera.matrix_world.to_quaternion() @ Vector((0, 0, -1))
        angle = math.degrees(forward.angle(aim, math.pi))
        if angle > .5:
            raise ActionFailure("camera_anchor_mismatch")
        metrics["camera_aim_error_mdeg"] = round(angle * 1000)
    return metrics


def subject_bounds(scene, subject):
    obj = subject.evaluated_get(bpy.context.evaluated_depsgraph_get())
    if not obj.bound_box or all(tuple(point) == (-1, -1, -1) for point in obj.bound_box):
        return {}
    corners = [obj.matrix_world @ Vector(point) * unit_mm(scene) for point in obj.bound_box]
    low = [round(min(p[i] for p in corners)) for i in range(3)]
    high = [round(max(p[i] for p in corners)) for i in range(3)]
    return {"subject_bounds_mm": low + high}


def retarget(scene, job, output):
    options = job["action_options"]
    source = scene.objects.get(options["source_armature"])
    target = scene.objects.get(options["target_armature"])
    if (source is None or target is None or source == target
            or source.type != "ARMATURE" or target.type != "ARMATURE"):
        raise ActionFailure("invalid_rig")
    bones = []
    for pair in options["bone_map"]:
        origin = source.pose.bones.get(pair["source"])
        destination = target.pose.bones.get(pair["target"])
        if origin is None or destination is None or destination.constraints:
            raise ActionFailure("invalid_rig")
        source_axes = (source.matrix_world @ origin.bone.matrix_local).to_quaternion()
        target_axes = (target.matrix_world @ destination.bone.matrix_local).to_quaternion()
        bones.append((origin.name, destination, target_axes.inverted() @ source_axes))

    previous = {}
    for frame in range(scene.frame_start, scene.frame_end + 1):
        scene.frame_set(frame)
        evaluated = source.evaluated_get(bpy.context.evaluated_depsgraph_get())
        for name, destination, axes in bones:
            bone = evaluated.pose.bones[name]
            basis = bone.bone.convert_local_to_pose(
                bone.matrix, bone.bone.matrix_local,
                **({"parent_matrix": bone.parent.matrix, "parent_matrix_local": bone.parent.bone.matrix_local}
                   if bone.parent else {}), invert=True)
            rotation = (axes @ basis.to_quaternion() @ axes.inverted()).normalized()
            if destination.name in previous:
                rotation.make_compatible(previous[destination.name])
            previous[destination.name] = rotation.copy()
            destination.rotation_mode = "QUATERNION"
            destination.rotation_quaternion = rotation
            if not destination.keyframe_insert(data_path="rotation_quaternion", frame=frame):
                raise ActionFailure("invalid_rig")
    scene.frame_set(scene.frame_start)
    save_scene(output / "retarget.blend")
    return {"retargeted_bones": len(bones)}


def isolate_lookdev(scene, job, mode):
    subject = scene.objects.get(job["action_options"]["lookdev_subject"])
    if subject is None or subject.hide_render:
        raise ActionFailure("invalid_lookdev")
    if mode == "groom":
        has_hair = any(system.settings.type == "HAIR" for system in subject.particle_systems)
        if subject.type not in {"CURVES", "CURVE"} and not has_hair:
            raise ActionFailure("invalid_lookdev")
    elif subject.type != "MESH" or not subject.material_slots:
        raise ActionFailure("invalid_lookdev")
    if mode == "sss":
        for slot in subject.material_slots:
            material = slot.material
            if material and material.use_nodes:
                for node in material.node_tree.nodes:
                    if node.type == "BSDF_PRINCIPLED":
                        weight = node.inputs.get("Subsurface Weight") or node.inputs.get("Subsurface")
                        if weight is not None and (weight.is_linked or weight.default_value > 0):
                            break
                else:
                    continue
                break
        else:
            raise ActionFailure("invalid_lookdev")
    for obj in scene.objects:
        if obj != subject and obj.type not in {"CAMERA", "LIGHT"}:
            obj.hide_render = True
    scene.render.film_transparent = True
    scene.render.use_compositing = False
    return subject_bounds(scene, subject)


def extract_photo(scene, job, root, output, strip_png_metadata):
    path = project_file(root, job["action_options"]["photo_path"])
    width, height = verify_png(path)
    if width * height > 4194304:
        raise ActionFailure("invalid_photo")
    image = bpy.data.images.load(str(path), check_existing=False)
    rgba = array("f", [0]) * (width * height * 4)
    image.pixels.foreach_get(rgba)
    bounds = [width, height, 0, 0]
    transparent = False
    for i in range(3, len(rgba), 4):
        alpha = rgba[i]
        transparent |= alpha < 1
        if alpha > 0:
            x, row = (i // 4) % width, (i // 4) // width
            y = height - row - 1
            bounds = [min(bounds[0], x), min(bounds[1], y), max(bounds[2], x + 1), max(bounds[3], y + 1)]
    if not transparent or bounds[2] == 0:
        raise ActionFailure("invalid_photo")
    photo = bpy.data.images.new("Studio photo layer", width, height, alpha=True)
    photo.colorspace_settings.name = image.colorspace_settings.name
    for name in ("photo-layer.png", "photo-mask.png"):
        if name == "photo-mask.png":
            for i in range(3, len(rgba), 4):
                rgba[i - 3] = rgba[i - 2] = rgba[i - 1] = 1
        photo.pixels.foreach_set(rgba)
        photo.filepath_raw = str(output / name)
        photo.file_format = "PNG"
        photo.save()
        strip_png_metadata(output / name)
    return {"photo_bounds_px": bounds}


def assemble_sign(scene, job, output):
    options = job["action_options"]
    mount = anchors(job)[options["sign_anchor_id"]]
    width, height, colors = {
        "wall_plate": (360, 120, ((.025, .045, .07), (.9, .86, .65))),
        "wayfinding": (600, 180, ((.02, .15, .11), (.95, .95, .95))),
    }[options["sign_recipe"]]
    if bpy.data.objects.get("Lightek Sign"):
        raise ActionFailure("invalid_sign")
    position = Vector(mount["world_position_mm"]) / unit_mm(scene)
    transform = Matrix(mount["basis"]).to_4x4()
    transform.translation = position
    bpy.ops.mesh.primitive_cube_add(size=1)
    plate = bpy.context.object
    plate.name = "Lightek Sign"
    plate.matrix_world = transform
    plate.dimensions = Vector((width, height, 8)) / unit_mm(scene)
    bpy.context.view_layer.update()
    # Apply dimensions so the lettering can share the anchor transform.
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    font = bpy.data.curves.new("Lightek Sign Face", "FONT")
    font.body = options["sign_label"].replace("_", " ")
    font.align_x, font.align_y = "CENTER", "CENTER"
    font.size = min(height * .46, width / max(len(font.body), 1) * 1.45) / unit_mm(scene)
    text = bpy.data.objects.new("Lightek Sign Face", font)
    scene.collection.objects.link(text)
    text.parent = plate
    text.location.z = 4.1 / unit_mm(scene)
    for obj, color in zip((plate, text), colors):
        material = bpy.data.materials.new(obj.name)
        material.diffuse_color = (*color, 1)
        material.use_nodes = True
        material.node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value = (*color, 1)
        obj.data.materials.append(material)
    bpy.context.view_layer.update()
    save_scene(output / "sign-assembly.blend")
    return subject_bounds(scene, plate)
