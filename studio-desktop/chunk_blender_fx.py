"""Small, seeded Blender-side recipes. Canvas overlays remain separate."""
import math
import random
import zlib

import bpy
from mathutils import Vector

from chunk_proxy import curves, set_interpolation


def range_of(fx):
    first = fx["at"] + 1
    return first, first+fx["frames"]-1


def envelopes(events):
    ranges = [range_of(fx) for fx in events]
    frames = sorted({max(0, f) for a, b in ranges for f in (a-1, a, b, b+1)})
    return [(frame, any(a<=frame<=b for a,b in ranges)) for frame in frames]


def shake(camera, events, seed):
    if not events:
        return
    rotations = [curve for curve in curves(camera) if curve.data_path == "rotation_euler"]
    if not rotations:
        for frame in (1, max(range_of(fx)[1] for fx in events)+1):
            camera.keyframe_insert("rotation_euler", frame=frame)
        rotations = [curve for curve in curves(camera) if curve.data_path == "rotation_euler"]
    for fx in events:
        first, last = range_of(fx)
        heavy = fx["name"] == "shake_heavy"
        for curve in rotations:
            noise = curve.modifiers.new("NOISE")
            noise.strength = math.radians(2.0 if heavy else .7)
            noise.scale = 2.1 if heavy else 3.8
            noise.phase = seed%90 + curve.array_index*13
            noise.use_restricted_range = True
            noise.frame_start, noise.frame_end = first, max(first+1, last)
            taper = min(3, fx["frames"]//4)
            noise.blend_in, noise.blend_out = taper, taper


def bloom(scene, events):
    if not events:
        return
    scene.use_nodes = True
    tree = scene.node_tree
    tree.nodes.clear()
    original = tree.nodes.new("CompositorNodeRLayers")
    glare = tree.nodes.new("CompositorNodeGlare")
    glare.glare_type = "FOG_GLOW"
    glare.quality = "MEDIUM"
    if hasattr(glare, "threshold"):
        glare.threshold = .65
    if hasattr(glare, "size"):
        glare.size = 6
    threshold = glare.inputs.get("Threshold")
    if threshold:
        threshold.default_value = .65
    mixer = tree.nodes.new("CompositorNodeMixRGB")
    output = tree.nodes.new("CompositorNodeComposite")
    tree.links.new(original.outputs["Image"], glare.inputs["Image"])
    tree.links.new(original.outputs["Image"], mixer.inputs[1])
    tree.links.new(glare.outputs["Image"], mixer.inputs[2])
    tree.links.new(mixer.outputs[0], output.inputs[0])
    for frame, enabled in envelopes(events):
        mixer.inputs[0].default_value = .64 if enabled else 0
        mixer.inputs[0].keyframe_insert("default_value", frame=frame)
    set_interpolation(tree, default="LINEAR")


def focus(camera, events, distance):
    if not events:
        return
    dof = camera.data.dof
    original = dof.aperture_fstop if dof.use_dof else 32
    far = dof.focus_distance if dof.use_dof else distance
    dof.use_dof = True
    for frame, enabled in envelopes(events):
        dof.aperture_fstop = min(2.4, original) if enabled else original
        dof.focus_distance = max(.2, far*.83) if enabled else far
        camera.data.keyframe_insert("dof.aperture_fstop", frame=frame)
        camera.data.keyframe_insert("dof.focus_distance", frame=frame)
    set_interpolation(camera.data)


def particle_mesh(sparks):
    name = "Spark" if sparks else "Dust"
    material = bpy.data.materials.get(name)
    if material is None:
        material = bpy.data.materials.new(name)
        material.use_nodes = True
        nodes = material.node_tree.nodes
        glow = nodes.new("ShaderNodeEmission")
        glow.inputs[0].default_value = (1, .45, .10, 1) if sparks else (.63, .57, .46, 1)
        glow.inputs[1].default_value = 2 if sparks else .75
        material.node_tree.links.new(glow.outputs[0], nodes.get("Material Output").inputs["Surface"])
    size = .014 if sparks else .009
    mesh = bpy.data.meshes.get(name+" billboard")
    if mesh is None:
        mesh = bpy.data.meshes.new(name+" billboard")
        mesh.from_pydata([(-size, 0, 0), (0, 0, size), (size, 0, 0), (0, 0, -size)], [], [(0,1,2,3)])
        mesh.materials.append(material)
    return mesh


def particles(events, seed, scene, divisor):
    for fx in events[:12]:
        sparks = fx["name"] == "particles_sparks"
        first, last = range_of(fx)
        if last < scene.frame_start or first > scene.frame_end:
            continue
        rng = random.Random(seed + first*61 + sparks)
        mesh = particle_mesh(sparks)
        for index in range((12 if sparks else 8) // divisor):
            obj = bpy.data.objects.new(mesh.name+" "+str(index+1), mesh)
            bpy.context.collection.objects.link(obj)
            origin = Vector((rng.uniform(-1.6, 1.6), rng.uniform(-.5, .4), rng.uniform(.45, 1.5)))
            travel = Vector((rng.uniform(-.42, .42), -.25, rng.uniform(.18, .8) if sparks else .21))
            for frame, blend, size in ((first-1, 0, 0), (first, 0, 1), (last+1, 1, 0)):
                obj.location = origin+travel*blend
                obj.scale = (size, size, size)
                obj.keyframe_insert("location", frame=frame)
                obj.keyframe_insert("scale", frame=frame)
            set_interpolation(obj, default="LINEAR")


def apply_effects(scene, camera, job, distance, quality):
    # Use the same seed for every chunk of a storyboard block.
    seed = zlib.crc32(job["blockId"].encode())
    events = [fx for fx in job.get("effects", []) if fx.get("layer") == "blender"]
    active = [fx for fx in events if range_of(fx)[0]<=scene.frame_end and range_of(fx)[1]>=scene.frame_start]
    shake(camera, [fx for fx in active if fx["name"].startswith("shake_")], seed)
    if quality.full_effects:
        bloom(scene, [fx for fx in active if fx["name"] == "bloom_dramatic"])
        focus(camera, [fx for fx in active if fx["name"] == "dof_focus"], distance)
    particles([fx for fx in events if fx["name"].startswith("particles_")], seed, scene, quality.particle_divisor)
