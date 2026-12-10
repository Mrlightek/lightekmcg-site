"""Studio's headless adapter for the linked Lightek Character Creator."""
import json
from pathlib import Path
import sys
from math import radians
from zipfile import ZipFile

import bpy

job = Path.cwd()


def export(recipe, addon):
    sys.path.insert(0, str(addon.parent))
    from lightek_blender_tools import (body_measurements as body, character_creator as creator,
                                       character_mesh, character_shell, face_photo, generated_outfits, outfit_geometry,
                                       pbr_map_builder, stylized_human)

    import lightek_blender_tools
    lightek_blender_tools.register()
    context = bpy.context
    if context.object and context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    if bpy.data.libraries:
        raise ValueError("Use a self-contained character source with no linked libraries.")
    rig = next((obj for obj in context.scene.objects if obj.name == recipe["rig"]), None)
    if not recipe["existing"]:
        settings = context.scene.lightek_creator
        settings.human_profile = recipe["profile"]
        skin, human = creator.human_options(settings, recipe["profile"])
        rig = creator.build_character(context, recipe["name"], skin, "PBR", False, human=human)
    elif not rig and not recipe["rig"]:
        candidates = [obj for obj in context.scene.objects if body.body_for(obj)]
        if len(candidates) == 1:
            rig = candidates[0]
    mesh = body.ensure(rig)
    controls = dict(zip(body.CONTROLS, (recipe["body"][key] for key in ("waist", "hips", "chest", "bust"))))
    for key, value in controls.items():
        rig[key] = value
    rig.update_tag()
    context.view_layer.update()

    wardrobe = context.scene.lightek_character_wardrobe
    wardrobe.target_armature = rig
    if recipe["outfit"]["style"]:
        for key, value in recipe["outfit"].items():
            setattr(wardrobe, "outfit_" + ({"style": "preset", "waist": "waist_fit", "hips": "hip_fit"}.get(key, key)), value)
        wardrobe.outfit_fit_body = mesh
        # Character Creator 3.4.23 uses one torso deform bone for both garment landmarks.
        if rig.data.bones.get("torso"):
            for landmark in ("spine", "chest"):
                outfit_geometry.BONE_NAMES[landmark] += ("torso",)
        generated_outfits.generate(context, rig, wardrobe)

    hide = set()
    if recipe["photos"]:
        try:
            head = face_photo.find_head(context)
        except ValueError:
            shell = context.scene.lightek_exterior
            shell.style, shell.coverage, shell.hide_core = "SYNTH", "HEAD", False
            shell.face_profile = rig.get(stylized_human.PROFILE_TAG) or recipe["profile"]
            skin = mesh.material_slots[0].material if mesh.material_slots else None
            shader = skin.node_tree.nodes.get("Principled BSDF") if skin and skin.use_nodes else None
            if shader:
                shell.color = shader.inputs["Base Color"].default_value[:3]
            head, = character_shell.build(context, rig, shell)
        hide = {obj for obj in rig.children if obj.get(character_mesh.FACE_TAG)}
        settings = head.lightek_face_photo
        settings.resolution = "512"
        settings.mirror_missing_side = recipe["mirrorSide"]
        for key, value in recipe["pbr"].items():
            setattr(settings, key, value)
        for view, photo in recipe["photos"].items():
            view_settings = face_photo.view_settings(settings, view)
            view_settings.image = bpy.data.images.load(str(job / photo["filename"]), check_existing=False)
            view_settings.image.filepath = "//" + photo["filename"]
            for key in ("offset_x", "offset_y", "zoom", "mirror"):
                setattr(view_settings, key, photo[key])
            view_settings.rotation = radians(photo["rotation"])
        face_photo.bake(head)
        nodes = head.material_slots[0].material.node_tree.nodes
        with ZipFile(job / "face-pbr.zip", "w") as archive:
            for channel in pbr_map_builder.CHANNELS:
                packed = nodes[f"Face Map {channel}"].image.packed_file
                archive.writestr(channel + ".png", bytes(packed.data))

    for obj in hide:
        obj.hide_set(True)
        obj.hide_render = True
    # Keep the original rig, drivers, UVs, photo framing and packed maps in the editable copy.
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(job / "character.blend"), compress=True)

    # Studio's GLB renderer uses an ordinary skeleton. Freeze rest-shape values into this
    # disposable export while keeping the armature and the skin weights for Stage posing.
    points = body.rest_vertices(mesh, overrides=controls)
    if mesh.data.users > 1:
        mesh.data = mesh.data.copy()
    mesh.shape_key_clear()
    for vertex, point in zip(mesh.data.vertices, points):
        vertex.co = point
    mesh.data.update()
    bpy.ops.object.select_all(action="DESELECT")
    rig.hide_set(False)
    rig.select_set(True)
    visible = [obj for obj in rig.children_recursive if obj.type == "MESH" and not obj.hide_get()
               and not obj.hide_render and obj not in hide]
    for obj in visible:
        # Keep a bounded Stage mesh for Intel Iris. The .blend above retains full geometry.
        context.view_layer.objects.active = obj
        obj.select_set(True)
        if obj.data.shape_keys:
            obj.shape_key_clear()
        if obj.get(generated_outfits.TAG):
            for modifier in list(obj.modifiers):
                if modifier.type == "SOLIDIFY":
                    bpy.ops.object.modifier_apply(modifier=modifier.name)
        obj.data.calc_loop_triangles()
        triangles = len(obj.data.loop_triangles)
        budget = 3400 if obj.get(face_photo.HEAD) or obj.get(character_mesh.FACE_TAG) else 1300
        if obj == mesh:
            budget = 3300
        if triangles > budget:
            simplify = obj.modifiers.new("Studio Stage mesh budget", "DECIMATE")
            simplify.ratio = budget / triangles
            bpy.ops.object.modifier_apply(modifier=simplify.name)
    context.view_layer.objects.active = rig
    bpy.ops.export_scene.gltf(filepath=str(job / "character.glb"), export_format="GLB",
                              use_selection=True, export_animations=False, export_morph=False)


if __name__ == "__main__":
    try:
        export(json.loads((job / "recipe.json").read_text()), Path(sys.argv[sys.argv.index("--") + 1]))
    except ValueError as failure:
        # Only fixed diagnostics are sent to the caller. Blender paths and raw output stay private.
        message = str(failure)
        known = ("Select a Character Creator rig", "This head needs", "The photos miss", "The armature needs",
                 "Open at least one", "Open a", "Use an sRGB", "Use a self-contained", "Missing deform bones")
        if message.startswith(known):
            (job / "error.txt").write_text(message)
        raise
