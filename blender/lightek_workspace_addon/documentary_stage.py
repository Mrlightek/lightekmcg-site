"""Editable documentary shots, timing, and aspect-ratio composition in Blender."""
import json
from math import hypot
from pathlib import Path
import random
import textwrap

import bpy
from mathutils import Vector

from .documentary_plan import FORMATS, FPS

COAST = json.loads(Path(__file__).with_name("documentary_coast.json").read_text())
PALETTE = {
    "paper": (.89, .87, .73), "mint": (.18, .88, .76), "gold": (1, .56, .15),
    "ink": (.013, .026, .048), "blue": (.045, .17, .23), "steel": (.19, .30, .37),
    "ivory": (.65, .62, .52), "brick": (.33, .16, .09),
}
LAYOUT = {
    "landscape": {"span": 12, "stacked": False, "caption_y": .108, "label_y": .935},
    "vertical": {"span": 7, "stacked": True, "caption_y": .165, "label_y": .87},
    "square": {"span": 9, "stacked": True, "caption_y": .13, "label_y": .91},
}


def material(palette, name, graphic=False):
    key = name + (" graphic" if graphic else "")
    if key in palette:
        return palette[key]
    color = PALETTE[name]
    value = bpy.data.materials.new(key)
    value.diffuse_color = (*color, 1)
    value.use_nodes = True
    nodes = value.node_tree.nodes
    shader = nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = .68
    if graphic:
        nodes.remove(shader)
        emission = nodes.new("ShaderNodeEmission")
        emission.inputs["Color"].default_value = (*color, 1)
        value.node_tree.links.new(emission.outputs[0], nodes.get("Material Output").inputs[0])
    palette[key] = value
    return value


def mesh(scene, name, vertices, faces, surface):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    data.materials.append(surface)
    return obj


def block(scene, name, center, sizes, surface):
    vertices = [(x*sizes[0]/2, y*sizes[1]/2, z*sizes[2]/2)
                for z in (-1, 1) for x, y in ((-1,-1),(1,-1),(1,1),(-1,1))]
    obj = mesh(scene, name, vertices, [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)], surface)
    obj.location = center
    return obj


def curve(scene, name, points, surface, width=.013):
    data = bpy.data.curves.new(name, 'CURVE')
    data.dimensions = "3D"
    data.bevel_depth = width
    data.resolution_u = 1
    data.bevel_resolution = 0
    spline = data.splines.new('POLY')
    spline.points.add(len(points)-1)
    for point, coordinates in zip(spline.points, points):
        point.co = (*coordinates, 1)
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    data.materials.append(surface)
    return obj


def graphic_label(scene, name, value, x, y, size, surface):
    data = bpy.data.curves.new(name, "FONT")
    data.body = value
    data.size = size
    data.align_x = "CENTER"
    obj = bpy.data.objects.new(name, data)
    obj.location = (x,y,.13)
    scene.collection.objects.link(obj)
    data.materials.append(surface)
    return obj


def key(object, prop, frame):
    object.keyframe_insert(data_path=prop, frame=frame)


def stroke(scene, name, points, surface, start, end, width=.026):
    obj = curve(scene, name, points, surface, width)
    obj.data.bevel_factor_end = .015
    key(obj.data, "bevel_factor_end", start)
    obj.data.bevel_factor_end = 1
    key(obj.data, "bevel_factor_end", max(start+1, end))
    return obj


def chart(scene, shot, plan, palette, layout):
    width = layout["span"] * .86
    stacked = layout["stacked"]
    ink = material(palette, "ink", True)
    paper = material(palette, "paper", True)
    blue = material(palette, "blue", True)
    mint = material(palette, "mint", True)
    gold = material(palette, "gold", True)
    block(scene, "Chart background", (0,0,-.4), (40,40,.1), ink)
    last = scene.frame_end
    if shot["visual"] == "map":
        scale = width / 360

        def project(lon, lat, height=.01):
            return lon*scale, (lat-6)*scale, height

        for ring in COAST:
            curve(scene, "Natural Earth coastline", [project(*point) for point in ring], blue, .018)
        for latitude in (-60,-30,0,30,60):
            curve(scene, "Latitude", [project(-180,latitude,-.02),project(180,latitude,-.02)], blue, .004)
        locations = plan["locations"]
        for index, (lon, lat, label) in enumerate(locations):
            x,y,z = project(lon,lat,.08)
            block(scene, "Map pin", (x,y,z), (.075,.075,.02), gold)
            graphic_label(scene, "Map location", label, x, y + (.26 if index%2 else -.23), width*.023, paper)
        if len(locations)>1:
            stroke(scene, "Route", [project(lon,lat,.06) for lon,lat,_ in locations],
                   mint, 1, max(2,int(last*.8)))
        graphic_label(scene, "Map title", "GEOGRAPHICAL CONTEXT" if locations else "GEOGRAPHICAL CONTEXT / LOCATIONS UNSET",
                      0, width*.32, width*.047, paper)
        return
    stretch = width*.44
    dates = list(dict.fromkeys(c["date"] for c in plan["claims"] if c["date"] and c["status"] != "pending_review"))[:5]
    history = "DOCUMENTED TIMELINE" if dates else "HISTORICAL DATES PENDING"
    graphic_label(scene, "Timeline header", history, 0, width*.19, width*.044, paper)
    history_points = [(-stretch,0,0),(stretch,0,0)]
    stroke(scene, "Recorded events", history_points, mint, 1, max(2,last//2))
    for index, date in enumerate(dates):
        x = -stretch + 2*stretch*index/max(1,len(dates)-1)
        block(scene, "Timeline marker", (x,0,.08), (.07,.07,.03), mint)
        graphic_label(scene, "Event "+date, date, x, -.34 if index%2 else .25,
                      width * (.019 if len(dates)>3 else .026), paper)
    if shot["visual"] in {"branch","compare"}:
        offset = width*(.29 if stacked else .19)
        graphic_label(scene, "Alternate branch caption", "HYPOTHETICAL BRANCH", 0, -offset-.55, width*.039, gold)
        stroke(scene, "Alternate branch", [(0,0,.04),(.23*stretch,-offset,.04),(stretch,-offset,.04)],
               gold,last//3,max(2,int(last*.83)))


def lamp(scene, name, type_, location, energy, color, target=(0,0,0)):
    data = bpy.data.lights.new(name, type_)
    data.energy, data.color = energy, color
    if type_ == "AREA":
        data.shape, data.size = "DISK", 6
    obj = bpy.data.objects.new(name,data)
    scene.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = (Vector(target)-obj.location).to_track_quat("-Z","Y").to_euler()
    return obj


def volume(scene, palette, future):
    name = "Future atmosphere" if future else "Historical haze"
    if name not in palette:
        value = bpy.data.materials.new(name)
        value.use_nodes = True
        nodes = value.node_tree.nodes
        nodes.remove(nodes.get("Principled BSDF"))
        scatter = nodes.new("ShaderNodeVolumeScatter")
        scatter.inputs["Density"].default_value = .017 if future else .009
        scatter.inputs["Color"].default_value = (.42,.63,.78,1) if future else (.75,.61,.46,1)
        value.node_tree.links.new(scatter.outputs[0], nodes.get("Material Output").inputs["Volume"])
        palette[name] = value
    block(scene, "Atmospheric volume", (0,3,3), (22,26,7), palette[name])


def world_set(scene, shot, plan, palette, layout, index, draft):
    rng = random.Random(plan["seed"] + index)
    future = shot["visual"] in {"future","closing"}
    topic = plan["topic"].lower()
    lunar = "apollo" in topic and not future and shot["date"] not in {"1969-07-16","1969-07-24"}
    maritime = "apollo" in topic and shot["date"] == "1969-07-24"
    launch = "apollo" in topic and shot["date"] == "1969-07-16"
    masonry = not future and any(word in topic for word in ("rome", "egypt", "ancient", "medieval"))
    stacked = layout["stacked"]
    grid = layout["span"]
    wall = material(palette, "steel" if future else "brick")
    roof = material(palette, "blue" if future else "ivory")
    window = material(palette, "mint" if future else "gold", True)
    ground = material(palette, "blue" if maritime else "ink" if future else "ivory")
    block(scene, "Terrain", (0,0,-.22), (50,55,.42), ground)
    if lunar:
        for col in range(14):
            x,y,height = rng.uniform(-13,13), rng.uniform(-2,14), rng.uniform(.12,.65)
            block(scene, "Terrain relief", (x,y,height/2-.08), (rng.uniform(.7,2.6),rng.uniform(.9,2.8),height), wall)
        block(scene, "Lunar module reconstruction", (0,1,1.25), (1.45,1.35,1.35), roof)
        for x in (-1,1):
            for y in (-1,1):
                block(scene, "Landing leg", (x*.85,1+y*.72,.37), (.09,.09,.73), window)
    elif launch:
        block(scene,"Launch tower",(1,2,2.5),(.45,.45,5),wall)
        block(scene,"Launch vehicle",(0,1,1.9),(.65,.65,3.8),roof)
        block(scene,"Launch platform",(0,1,.13),(3,3,.26),wall)
    elif maritime:
        block(scene,"Recovery ship",(1,3,.3),(3.3,1.1,.6),wall)
        block(scene,"Ship bridge",(1.1,3,.85),(1,.7,.6),roof)
        capsule = block(scene,"Recovery capsule",(0,-.35,.04),(.5,.5,.4),window)
        key(capsule,"location",1)
        capsule.location.z += .09
        key(capsule,"location",scene.frame_end)
    else:
        for row in range(3):
            for side in (-1,1):
                for i in range(2 if stacked else 3):
                    x = side*(grid*.19+i*1.25)+rng.uniform(-.2,.2)
                    y = 2+row*2.5
                    height = rng.uniform(1.55,5.8 if future else 3.2)
                    facade = block(scene, "Period facade" if not future else "Future tower",
                                   (x,y,height/2), (1.05,1.3,height), wall)
                    block(scene, "Roof", (x,y,height+.09), (1.18,1.50,.16), roof)
                    for floor in range(1,int(height)+1):
                        block(scene, "Lit window", (x,y-.66,floor-.25), (.47,.02,.24), window)
                    if masonry:
                        for pier in (-.34, 0, .34):
                            block(scene,"Stone pier",(x+pier,y-.69,height*.5),(.13,.14,height),roof)
                    if shot["dimension"] == "2.5D":
                        facade.scale.y = .16
        volume(scene, palette, future)
    body_surface = material(palette, "steel" if lunar else "ivory")
    head_surface = material(palette, "ivory")
    occupied = []
    for i in range(3 if lunar else 9 if draft else 16):
        x,y = rng.uniform(-grid*.31,grid*.31), rng.uniform(-.9,4.2)
        if any(hypot(px-x,py-y)<.4 for px,py in occupied):
            continue
        occupied.append((x,y))
        body = block(scene, "Crowd performer %02d" % i, (x,y,.44), (.23,.17,.56), body_surface)
        for name, pos, dims in (("Head",(0,0,.39),(.15,.14,.17)),
                                ("Arm L",(-.16,0,-.04),(.07,.075,.29)),("Arm R",(.16,0,-.04),(.07,.075,.29)),
                                ("Leg L",(-.06,0,-.35),(.07,.1,.28)),("Leg R",(.06,0,-.35),(.07,.1,.28))):
            part = block(scene, name, pos, dims, head_surface if name=="Head" else body_surface)
            part.parent = body
            if name != "Head":
                part.rotation_euler.x = -.28 if name.endswith("L") else .28
                key(part,"rotation_euler",1)
                part.rotation_euler.x *= -1
                key(part,"rotation_euler",max(2,scene.frame_end//2))
                part.rotation_euler.x *= -1
                key(part,"rotation_euler",scene.frame_end)
        key(body,"location",1)
        proposed = (x+rng.uniform(-.55,.55),y+rng.uniform(-.6,.9))
        if all(hypot(px-proposed[0],py-proposed[1])>.45 for px,py in occupied[:-1]):
            body.location.x,body.location.y = proposed
            occupied.append(proposed)
        key(body,"location",scene.frame_end)
    if future:
        for i in range(10):
            x,y,z = rng.uniform(-5,5), rng.uniform(0,8), rng.uniform(1,5)
            mist = block(scene, "Windborne weather", (x,y,z), (.026,.026,.14), window)
            key(mist,"location",1)
            mist.location.x += .7
            mist.location.z -= .85
            key(mist,"location",scene.frame_end)
    lamp(scene,"Key", "AREA", (-5,-4,7), 1250, (1,.76,.52))
    lamp(scene,"Rim", "AREA", (4,5,7), 2000, (.34,.64,1))
    lamp(scene,"Fill", "AREA", (5,-6,3), 650, (.76,.86,1))


def camera(scene, shot, layout):
    data = bpy.data.cameras.new("Documentary camera")
    obj = bpy.data.objects.new("Documentary camera", data)
    scene.collection.objects.link(obj)
    scene.camera = obj
    kind = shot["camera"]
    if shot["dimension"]=="2D":
        data.type = "ORTHO"
        data.ortho_scale = layout["span"] * max(1, scene.render.resolution_y/scene.render.resolution_x)
        obj.location = (0,0,10)
        key(obj,"location",1)
        obj.location.x = layout["span"]*.025
        key(obj,"location",scene.frame_end)
        return
    width = layout["span"]
    moves = {"dolly": ((0,-width*.74,2.2),(0,-width*.62,2.2)),
             "tracking": ((-1.25,-width*.71,2.4),(1.05,-width*.71,2.4)),
             "crane": ((0,-width*.76,1.9),(.45,-width*.68,4.2)),
             "aerial": ((-1.6,-width*.71,7.8),(1.6,-width*.75,6.2)),
             "establishing": ((-.5,-width*.84,3.4),(.6,-width*.81,3.15))}
    data.sensor_fit = "HORIZONTAL"
    data.lens = 31 if layout["stacked"] else 37
    data.dof.use_dof = True
    data.dof.focus_distance = width*.84
    data.dof.aperture_fstop = 5.6
    for frame, position in zip((1,scene.frame_end),moves[kind]):
        obj.location = position
        obj.rotation_euler = (Vector((0,1,1.3))-obj.location).to_track_quat("-Z","Y").to_euler()
        key(obj,"location",frame)
        key(obj,"rotation_euler",frame)


def setup(scene, width, height, final):
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 24 if final else 2
    scene.cycles.use_denoising = final
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 2
    scene.render.resolution_x, scene.render.resolution_y = width, height
    scene.render.fps = FPS
    scene.render.image_settings.file_format = "PNG"
    scene.world = bpy.data.worlds.new(scene.name + " World")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (.027,.041,.065,1)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = .45


def titles(sequences, name, words, first, end, loc, size, channel, color, wrap=None):
    strip = sequences.new_effect(name, type="TEXT", channel=channel, frame_start=first, frame_end=end)
    strip.text = textwrap.fill(words, wrap, break_long_words=False) if wrap else words
    strip.location = loc
    strip.font_size = size
    strip.align_x = 'CENTER'
    strip.align_y = 'CENTER'
    strip.color = (*color,1)
    strip.use_shadow = True
    strip.blend_type = "ALPHA_OVER"
    return strip


def build(plan, root, quality):
    palette = {}
    videos = {}
    final = quality == "FINAL"
    for ratio, (width,height) in FORMATS.items():
        layout = LAYOUT[ratio]
        if not final:
            factor = .25 if quality == "DRAFT" else .10
            width,height = (max(2,int(n*factor)//2*2) for n in (width,height))
        timeline = bpy.data.scenes.new("Documentary_" + ratio)
        setup(timeline,width,height,final)
        timeline.frame_start = 1
        timeline.frame_end = plan["duration"] * FPS
        editor = timeline.sequence_editor_create()
        sequences = editor.strips if hasattr(editor,"strips") else editor.sequences
        for index, shot in enumerate(plan["shots"]):
            scene = bpy.data.scenes.new(ratio + " " + shot["id"] + " " + shot["visual"])
            scene["lightek_documentary_shot"] = shot["id"]
            scene["continuity"] = shot["label"]
            setup(scene,width,height,final)
            scene.frame_start = 1
            scene.frame_end = shot["end"] - shot["start"]
            if shot["dimension"] == "2D":
                chart(scene,shot,plan,palette,layout)
            else:
                world_set(scene,shot,plan,palette,layout,index,not final)
            camera(scene,shot,layout)
            if ratio == "landscape":
                for obj in scene.objects:
                    if obj.type == "MESH" and (obj.name.startswith(("Lunar module", "Period facade", "Future tower"))
                                               or obj.name.startswith("Crowd performer 00")):
                        obj.asset_mark()
                        obj.asset_data.description = "Lightek Originals procedural documentary asset"
                        break
            scene.frame_set(1)
            start,end = 1+shot["start"],1+shot["end"]
            strip = sequences.new_scene(shot["id"] + " " + shot["camera"],scene,1,start)
            strip.frame_final_duration = end-start
            timeline.timeline_markers.new(shot["id"] + " " + shot["camera"],frame=start)
            tag = shot["label"] if shot["dimension"]=="2D" else shot["label"] + " / ILLUSTRATIVE VISUAL"
            titles(sequences,"Editorial label",tag,start,end,(.5,layout["label_y"]),width*.024,5,PALETTE["mint"])
        for cue in plan["captions"]:
            titles(sequences,"Caption",cue["text"],1+cue["start"],1+cue["end"],(.5,layout["caption_y"]),
                   width*(.043 if layout["stacked"] else .032),6,PALETTE["paper"],29 if layout["stacked"] else 53)
        for filename, level, channel in (("narration.wav",1,2),("score.wav",.34,3),("transitions.wav",.55,4)):
            strip = sequences.new_sound(filename,str(root / "audio" / filename),channel,1)
            strip.volume = level
        opener = plan["shots"][0]
        titles(sequences,"Series branding",plan["series"],1,1+opener["end"],(.5,.72),width*.076,7,PALETTE["gold"])
        titles(sequences,"Opening title",plan["topic"],1,1+opener["end"],(.5,.60),width*.046,8,PALETTE["paper"],
               21 if layout["stacked"] else 44)
        timeline.frame_set(1)
        videos[ratio] = timeline
    return videos
