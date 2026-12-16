"""Five story locations in a shared house, with one shot per room."""
from math import pi
from types import SimpleNamespace

import bmesh
import bpy
from mathutils import Vector

from . import production_sets as sets, reference_assets, furniture_materials
from .set_workflow import collection_instance
from .set_builder import meters_per_unit

BEATS = (
    ("01 · Pool Hall", "POOL", (-6.6, -4.05, 0), "BACK",
     "First date. A low shot over the pool table. Establish the room with the cue-ball break."),
    ("02A · Medieval Times", "ARENA", (-6.6, 4.05, 0), "FRONT",
     "Second date. Cut from the pool break to activity in the arena. Tables face the tournament space."),
    ("02B · Dinner After the Show", "DINNER", (0, 4.05, 0), "FRONT",
     "Still the second date. Change from arena scale to a two-person table and warmer light."),
    ("03 · Movie Theater", "CINEMA", (0, -4.05, 0), "BACK",
     "Third date. Start with the screen glow, then frame the seats for a reaction shot."),
    ("04 · Bahama Breeze", "TROPICAL", (6.6, 4.05, 0), "FRONT",
     "Fourth date. Finish in a tropical dining room with a warm evening look."),
)


def surface(name, color, glow=0, metal=0):
    return sets.color_material(f"Date House · {name}", (*color, 1), glow, metal)


def box(room, name, position, size, material):
    from . import add_box

    obj = add_box(room, name, position, size, material)
    obj.parent = sets.room_origin(room)
    if material.get("lightek_furniture_finish"):
        uv = obj.data.uv_layers.new(name="Furniture Surface").data
        for face in obj.data.polygons:
            vertices = [obj.data.vertices[index].co for index in face.vertices]
            axes = sorted(range(3), key=lambda i: max(v[i] for v in vertices)-min(v[i] for v in vertices))[-2:]
            for index, vertex in zip(face.loop_indices, vertices):
                uv[index].uv = vertex[axes[1]],vertex[axes[0]]
    if min(size) > .025:
        bevel = obj.modifiers.new("Soft edges", "BEVEL")
        bevel.width = min(.025, min(size)*.19)
        bevel.segments = 2
    return obj


def sphere(room, name, position, size, material):
    mesh = bpy.data.meshes.new(name)
    geo = bmesh.new()
    try:
        bmesh.ops.create_uvsphere(geo, u_segments=12, v_segments=8, radius=1)
        a, b, c = size
        for vertex in geo.verts:
            vertex.co.x *= a
            vertex.co.y *= b
            vertex.co.z *= c
        geo.to_mesh(mesh)
    finally:
        geo.free()
    mesh.materials.append(material)
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    room.objects.link(obj)
    obj.parent = sets.room_origin(room)
    obj.location = position
    return obj


def table(room, position, size, wood):
    x, y, z = position
    w, d = size
    box(room, "Tabletop", (x, y, z+.74), (w, d, .075), wood)
    for dx in (-w*.38, w*.38):
        for dy in (-d*.38, d*.38):
            box(room, "Table leg", (x+dx, y+dy, z+.37), (.065, .065, .70), wood)


def chair_asset(scene, style):
    draft = scene.lightek_reference_draft
    draft.kind = "CHAIR"
    draft.chair_style = style
    draft.title = {"DINING": "Date House Dining Chair", "CINEMA": "Date House Cinema Seat",
                   "PATIO": "Date House Patio Chair"}[style]
    if style == "CINEMA":
        draft.width, draft.depth, draft.height = .67, .76, 1.12
        draft.back_recline = 12
    elif style == "PATIO":
        draft.width, draft.depth, draft.height = .56, .55, .90
        draft.back_recline = 7
    else:
        draft.width, draft.depth, draft.height = .53, .52, .89
        draft.back_recline = 9
    draft.seat_height = .46
    return reference_assets.create_asset(scene, draft, scene.lightek_asset_reference, (0,0,0))


def seat(room, position, chairs, style, facing=1):
    asset, units = chairs[style]
    obj = collection_instance(asset, room, asset.name, position)
    obj.parent = sets.room_origin(room)
    obj.scale = (units,) * 3
    obj.rotation_euler.z = 0 if facing == 1 else pi
    return obj


def pool_room(room, _chairs):
    wood = furniture_materials.material("WALNUT_FINE")
    felt = surface("Pool felt", (.031, .20, .105))
    rubber = surface("Pocket rubber", (.013, .015, .017))
    table(room, (0, .25, 0), (2.61, 1.44), wood)
    box(room, "Pool bed", (0, .25, .788), (2.56, 1.40, .035), felt)
    for sign in (-1, 1):
        for x in (-.68, .68):
            box(room, "Side cushion", (x, .25+sign*.73, .828), (1.12, .14, .094), wood)
        box(room, "End cushion", (sign*1.32, .25, .828), (.14, 1.18, .094), wood)
    for x in (-1.28, 0, 1.28):
        for y in (-.47, .97):
            sphere(room, "Rubber pocket", (x, y, .797), (.10, .095, .014), rubber)
    ivory = surface("Cue ball", (.94, .83, .66))
    for row in range(4):
        for ball in range(row + 1):
            tones = ((.70, .10, .045), (.87, .57, .07), (.045, .16, .58), (.09, .09, .095))
            shade = surface(f"Pool ball {row}", tones[row])
            sphere(room, "Racked ball", (.49+.062*row, .25+(ball-row/2)*.065, .834), (.031,)*3, shade)
    sphere(room, "Cue ball", (-.85, .22, .834), (.031,)*3, ivory)
    for i in range(3):
        cue = box(room, "Stored cue", (-2.65+i*.15, 2.34, .81), (.024, .024, 1.58), wood)
        cue.rotation_euler.y = -.055


def arena_room(room, chairs):
    wood = furniture_materials.material("OAK")
    sand = surface("Arena sand", (.46, .28, .12))
    red = surface("Arena garnet", (.31, .026, .035))
    gold = surface("Arena brass", (.52, .25, .067), metal=.45)
    box(room, "Tournament lane", (0, .65, .012), (4.30, 2.12, .028), sand)
    for x in (-2.23, 2.23):
        box(room, "Arena railing", (x, .65, .34), (.12, 2.40, .15), wood)
    for x in (-1.65, 1.65):
        box(room, "Hanging banner", (x, 2.49, 2.13), (.88, .055, 1.65), red)
        box(room, "Banner pole", (x, 2.43, 3), (1.03, .085, .065), gold)
        table(room, (x, -1.13, 0), (1.85, .70), wood)
        seat(room, (x, -1.85, 0), chairs, "DINING", -1)


def dinner_room(room, chairs, tropical=False):
    wood = furniture_materials.material("OAK" if tropical else "WALNUT_FINE")
    cloth = surface("Ivory ceramic", (.74, .63, .47))
    glow = surface("Dinner pendants", (.87, .33, .105), 2.1)
    centers = [(0, .38), (-1.84, -.94), (1.86, 1.4)] if tropical else [(0, .42), (-1.85, 1.45)]
    for x, y in centers:
        table(room, (x, y, 0), (1.25, .92), wood)
        for sign in (-1, 1):
            seat(room, (x, y+sign*.72, 0), chairs, "PATIO" if tropical else "DINING", sign)
            sphere(room, "Plate", (x, y+sign*.25, .797), (.13, .13, .017), cloth)
        box(room, "Pendant shade", (x, y, 2.44), (.36, .36, .20), glow)
        box(room, "Pendant drop", (x, y, 2.94), (.025, .025, .97), wood)
    if tropical:
        plant = surface("Broad leaves", (.11, .31, .106))
        for x, y in ((-2.72, 1.82), (2.70, -.92)):
            box(room, "Terracotta planter", (x, y, .23), (.52, .52, .45), wood)
            for i in range(5):
                leaf = sphere(room, "Plant leaf", (x, y, .78+.088*i), (.49, .17, .037), plant)
                leaf.rotation_euler.y = (i-2)*.29
                leaf.rotation_euler.z = i*1.24
    else:
        for x in (-1.64, 0, 1.64):
            box(room, "Wood room screen", (x, 2.47, 1.64), (1.18, .10, 2.15), wood)


def movie_room(room, chairs):
    matte = surface("Cinema trim", (.022, .023, .038))
    white = surface("Cinema screen", (.52, .68, .91), 1.4)
    box(room, "Screen surround", (0, -2.43, 1.90), (4.76, .16, 2.24), matte)
    box(room, "Projection surface", (0, -2.33, 1.90), (4.50, .034, 1.91), white)
    for j in range(2):
        y = .10+j*1.13
        z = .15*j
        if j:
            box(room, "Back-row platform", (0, y, .072), (4.15, 1.03, .144), matte)
        for x in (-1.53, -.76, .76, 1.53):
            seat(room, (x, y, z), chairs, "CINEMA", 1)


DRESS = {"POOL": pool_room, "ARENA": arena_room, "DINNER": dinner_room,
         "CINEMA": movie_room, "TROPICAL": lambda room, chairs: dinner_room(room, chairs, tropical=True)}


def build(context):
    assembly, house = sets.create_house(context, "Date Night House")
    units = meters_per_unit(assembly)
    rooms = []
    chairs = {style: (chair_asset(assembly, style), units) for style in ("DINING", "CINEMA", "PATIO")}
    for title, style, center, side, beat in BEATS:
        recipe = SimpleNamespace(title=title, style=style, width=6.4, depth=5.2, height=3.4,
                                 open_side="NONE", doorway=side, doorway_width=1.45, doorway_height=2.45,
                                 wall_material=None, floor_material=None)
        room = sets.add_room(house, recipe, tuple(value/units for value in center), units, assembly.view_layers[0])
        room.lightek_asset_reference.direction = beat
        DRESS[style](room, chairs)
        rooms.append(room)
    hall = bpy.data.collections.new("Connecting Gallery")
    house.children.link(hall)
    from . import add_box
    corridor = surface("Gallery oak", (.36, .19, .080))
    add_box(hall, "Gallery floor", (0, 0, -.113/units), (20/units, 2.8/units, .20/units), corridor)
    notes = bpy.data.texts.new(f"{house.name} · Story Outline")
    notes.write("DATE NIGHT HOUSE\nFour dates across five rooms\n\n")
    for title, _style, _center, _side, beat in BEATS:
        notes.write(f"{title}\n{beat}\n\n")
    for room in rooms:
        context.window.scene = assembly
        assembly.lightek_production_room = room
        shot = sets.room_shot(context, f"{room.name} · Wide", room, True)
        shot["lightek_story_beat"] = room.lightek_asset_reference.direction
        if room.lightek_room_recipe.style == "CINEMA":
            # Aim the wide along the aisle so the screen and seats read together.
            origin = sets.room_origin(room)
            shot.camera.location = origin.location + Vector((-2.62, 2.12, 1.93)) / units
            sets.aim(shot.camera, origin.location + Vector((.30, -1.25, 1.26)) / units)
    context.window.scene = assembly
    assembly.lightek_production_room = rooms[0]
    return assembly
