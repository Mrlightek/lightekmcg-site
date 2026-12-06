"""Lens choices for existing Studio shot cameras."""
from math import atan, degrees

import bpy
from bpy.props import BoolProperty, EnumProperty, FloatProperty, IntProperty, PointerProperty

from .grip import GATES

# Focal length, starting aperture, squeeze, aperture blades, optional zoom range.
LENSES = {
    "14": ("14 mm Extreme Wide", 14, 5.6, 1, 9, None),
    "18": ("18 mm Interior Wide", 18, 4, 1, 9, None),
    "24": ("24 mm Wide Prime", 24, 4, 1, 9, None),
    "35": ("35 mm Narrative Prime", 35, 2.8, 1, 9, None),
    "50": ("50 mm Standard Prime", 50, 2, 1, 9, None),
    "65": ("65 mm Dialogue Prime", 65, 2.8, 1, 9, None),
    "85": ("85 mm Portrait Prime", 85, 2, 1, 11, None),
    "100": ("100 mm Detail Prime", 100, 4, 1, 9, None),
    "135": ("135 mm Long Prime", 135, 2.8, 1, 11, None),
    "ANAM40": ("40 mm Anamorphic 1.5×", 40, 2.8, 1.5, 9, None),
    "ANAM50": ("50 mm Anamorphic 2×", 50, 2.8, 2, 9, None),
    "ANAM75": ("75 mm Anamorphic 2×", 75, 2.8, 2, 9, None),
    "ZOOM24": ("24–70 mm Standard Zoom", 35, 2.8, 1, 9, (24, 70)),
    "ZOOM70": ("70–200 mm Telephoto Zoom", 100, 2.8, 1, 9, (70, 200)),
}
SENSORS = {
    "FULL": ("Full Frame · 36 × 24", 36, 24),
    **GATES,
}


def choose_profile(settings, _context):
    _, settings.focal, settings.fstop, settings.squeeze, settings.blades, _ = LENSES[settings.profile]


def camera_for(context):
    active = context.active_object
    if active and active.type == "CAMERA" and active.name in context.scene.objects:
        return active
    return context.scene.camera


class LTK_LensKit(bpy.types.PropertyGroup):
    profile: EnumProperty(name="Lens", items=[(key, entry[0], "") for key,entry in LENSES.items()],
                          default="35", update=choose_profile)
    focal: FloatProperty(name="Focal Length (mm)", default=35, min=8, max=600)
    fstop: FloatProperty(name="F-stop", default=2.8, min=.7, max=32)
    squeeze: FloatProperty(name="Anamorphic Squeeze", default=1, min=1, max=2.2)
    blades: IntProperty(name="Aperture Blades", default=9, min=0, max=16)
    sensor: EnumProperty(name="Sensor Format", items=[("CURRENT","Keep Camera Sensor","")] + [
        (key, entry[0], "") for key,entry in SENSORS.items()], default="CURRENT")
    enable_dof: BoolProperty(name="Depth of Field", default=True)
    focus: EnumProperty(name="Focus", items=[
        ("CURRENT","Keep Shot Focus",""),("CURSOR","3D Cursor",""),
        ("OBJECT","Track Object",""),("DISTANCE","Manual Distance","")], default="CURRENT")
    object: PointerProperty(name="Focus Target", type=bpy.types.Object)
    distance: FloatProperty(name="Focus Distance", default=3, min=.002, unit="LENGTH")
    key_lens: BoolProperty(name="Key Focal Length at Playhead", default=False)


def lens_keyed(data):
    anim = data.animation_data
    if not anim:
        return False
    action = anim.action
    if any(track.strips and not track.mute for track in anim.nla_tracks):
        return True
    if not action:
        return False
    if any(curve.data_path == "lens" for curve in getattr(action,"fcurves",())):
        return True
    slot = getattr(anim,"action_slot",None)
    if slot:
        for layer in getattr(action,"layers",()):
            for strip in layer.strips:
                bag = strip.channelbag(slot)
                if bag and any(curve.data_path == "lens" for curve in bag.fcurves):
                    return True
    return False


def apply(context, camera, settings):
    if not camera or camera.type != "CAMERA" or camera.data.type != "PERSP" or camera.library:
        raise ValueError("Select a local perspective camera or make one active in the scene.")
    _, _, _, _, _, zoom = LENSES[settings.profile]
    if zoom and not zoom[0] <= settings.focal <= zoom[1]:
        raise ValueError(f"Set a focal length between {zoom[0]} and {zoom[1]} mm for this zoom.")
    if settings.focus == "OBJECT" and (not settings.object or settings.object == camera
                                      or settings.object.name not in context.scene.objects):
        raise ValueError("Choose a focus object from this scene other than the camera.")
    distance = settings.distance
    if settings.focus == "CURSOR":
        distance = -(camera.matrix_world.inverted() @ context.scene.cursor.location).z
        if distance < .002:
            raise ValueError("Place the 3D cursor in front of the camera to focus on it.")
    if settings.blades in {1,2}:
        raise ValueError("Choose 0 for a round aperture, or at least 3 blades.")
    data = camera.data
    if data.animation_data and any(curve.data_path == "lens" for curve in data.animation_data.drivers):
        raise ValueError("This lens is driven. Edit the focal length in the driver's control.")
    if lens_keyed(data) and not settings.key_lens:
        raise ValueError("This camera has an animated lens. Enable Key Focal Length at Playhead to edit it.")
    if data.users > 1 or data.library:
        camera.data = data = data.copy()
    # Preserve physical dimensions when switching between spherical and anamorphic lenses.
    prior_squeeze = data.get("lightek_anamorphic_squeeze",1.0)
    original_width = data.get("lightek_gate_width_mm",data.sensor_width/max(1,prior_squeeze))
    original_height = data.get("lightek_gate_height_mm",data.sensor_height)
    if settings.sensor == "CURRENT":
        width,height = original_width,original_height
    else:
        gate,width,height = SENSORS[settings.sensor]
        data["lightek_gate"] = gate
    if settings.sensor != "CURRENT" or settings.squeeze != prior_squeeze:
        data.sensor_fit = "HORIZONTAL"
    data.sensor_width,data.sensor_height = width*settings.squeeze,height
    data["lightek_gate_width_mm"],data["lightek_gate_height_mm"] = width,height
    data["lightek_anamorphic_squeeze"] = settings.squeeze
    data["lightek_lens_kit"] = LENSES[settings.profile][0]
    data.lens = settings.focal
    data.dof.use_dof = settings.enable_dof
    data.dof.aperture_fstop = settings.fstop
    data.dof.aperture_blades = settings.blades
    data.dof.aperture_ratio = settings.squeeze
    if settings.focus == "OBJECT":
        data.dof.focus_object = settings.object
    elif settings.focus in {"CURSOR","DISTANCE"}:
        data.dof.focus_object = None
        data.dof.focus_distance = distance
    if settings.key_lens:
        anim = data.animation_data
        if anim and anim.action and (anim.action.users > 1 or anim.action.library):
            anim.action = anim.action.copy()
        data.keyframe_insert(data_path="lens",frame=context.scene.frame_current,group="Lens Kit")
    return data


class LTK_OT_apply_lens_kit(bpy.types.Operator):
    bl_idname = "lightek.apply_lens_kit"
    bl_label = "Apply Lens to Shot"
    bl_description = "Change shot optics while preserving camera placement and movement"
    bl_options = {"UNDO"}

    @classmethod
    def poll(cls, context):
        return camera_for(context) is not None

    def execute(self,context):
        try:
            apply(context,camera_for(context),context.scene.lightek_lens_kit)
        except (ValueError,RuntimeError) as error:
            self.report({"ERROR"},str(error))
            return {"CANCELLED"}
        return {"FINISHED"}


class LTK_PT_lens_kit(bpy.types.Panel):
    bl_label = "Camera Lenses"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Studio"

    def draw(self,context):
        panel = self.layout
        camera = camera_for(context)
        if not camera:
            panel.label(text="Create a shot camera first.")
            return
        settings = context.scene.lightek_lens_kit
        panel.label(text=camera.name)
        for key in ("profile","focal","sensor","squeeze","enable_dof"):
            panel.prop(settings,key)
        if settings.enable_dof:
            for key in ("fstop","blades","focus"):
                panel.prop(settings,key)
            if settings.focus == "OBJECT":
                panel.prop_search(settings,"object",context.scene,"objects")
            elif settings.focus == "DISTANCE":
                panel.prop(settings,"distance")
        if camera.data.type == "PERSP":
            as_is = camera.data
            width = (as_is.get("lightek_gate_width_mm",as_is.sensor_width)
                     if settings.sensor == "CURRENT" else SENSORS[settings.sensor][1])
            angle = degrees(2*atan(width*settings.squeeze/(2*settings.focal)))
            panel.label(text=f"Gate-based horizontal field: {angle:.1f}°")
        panel.prop(settings,"key_lens")
        panel.operator("lightek.apply_lens_kit")


CLASSES = (LTK_LensKit, LTK_OT_apply_lens_kit, LTK_PT_lens_kit)


def register():
    for cls in CLASSES:
        bpy.utils.register_class(cls)
    bpy.types.Scene.lightek_lens_kit = PointerProperty(type=LTK_LensKit)


def unregister():
    del bpy.types.Scene.lightek_lens_kit
    for cls in reversed(CLASSES):
        bpy.utils.unregister_class(cls)
