"""The dedicated production workspace shipped with Lightek Studio."""
from pathlib import Path

import bpy

from . import bl_info

WORKSPACE_NAME = "Lightek Studio"
TEMPLATE_NAME = "Lightek Studio Template"
WORKSPACE_TAG = "lightek_studio_workspace"
TEMPLATE = Path(__file__).with_name("studio_workspace.blend")


class LTK_OT_open_studio_workspace(bpy.types.Operator):
    bl_idname = "lightek.open_studio_workspace"
    bl_label = "Open Lightek Studio Workspace"
    bl_description = "Open the Lightek production workspace for the current Blender project"

    @classmethod
    def poll(cls, context):
        return context.window is not None

    def execute(self, context):
        window = context.window
        workspace = next((item for item in bpy.data.workspaces if item.get(WORKSPACE_TAG) == 1), None)
        if workspace is None:
            if not TEMPLATE.is_file():
                self.report({"ERROR"}, "The Lightek Studio workspace template is missing. Reinstall the complete add-on ZIP.")
                return {"CANCELLED"}
            existing = set(bpy.data.workspaces)
            result = bpy.ops.workspace.append_activate(idname=TEMPLATE_NAME, filepath=str(TEMPLATE))
            workspace = next((item for item in bpy.data.workspaces
                              if item not in existing and item.get(WORKSPACE_TAG) == 1), None)
            if "FINISHED" not in result or workspace is None:
                self.report({"ERROR"}, "Blender could not open the Lightek Studio workspace template.")
                return {"CANCELLED"}
            workspace.name = WORKSPACE_NAME
        if window.workspace != workspace:
            window.workspace = workspace
        return {"FINISHED"}


class ProductionMenu:
    operations = ()

    def draw(self, _context):
        layout = self.layout
        layout.operator_context = "INVOKE_DEFAULT"
        for key in self.operations:
            if key is None:
                layout.separator()
            else:
                layout.operator("lightek." + key)


class LTK_MT_workspace_plan(ProductionMenu, bpy.types.Menu):
    bl_label = "Plan"
    operations = ("new_script", "open_script", "refresh_outline", None, "new_dialogue", "block_script_scene", "open_notes")


class LTK_MT_workspace_cast(ProductionMenu, bpy.types.Menu):
    bl_label = "Cast"
    operations = ("create_character", "build_illustrated_actor", "studio_build_character",
                  None, "portrait_canvas", "portrait_mark", "portrait_build", None, "apply_character_style")


class LTK_MT_workspace_stage(ProductionMenu, bpy.types.Menu):
    bl_label = "Stage"
    version = bl_info["version"]
    operations = (
        *(("production_set_new", "production_date_house", "production_room_shot", None)
          if version >= (3, 4, 8) else ()),
        *(("reference_showcase", "reference_build", "reference_update", None)
          if version >= (3, 4, 7) else ()),
        "cad_build",
        *(("sign_build", "sign_update") if version >= (3, 4, 6) else ()),
        None,
        *(("set_make_asset", "set_create_assembly", "set_place_asset", "set_open_assembly",
           "set_stage_scene", "set_export_assembly", None) if version >= (3, 4, 5) else ()),
        "build_set", "place_actor", "apply_blocking_facing",
        None, "build_camera",
        *(("apply_lens_kit",) if version >= (3, 4, 9) else ()),
        "build_lighting_look", "build_practical",
    )


class LTK_MT_workspace_animate(ProductionMenu, bpy.types.Menu):
    bl_label = "Animate"
    operations = ("key_pose", "key_blocking_move", "track_gaze_bone", "template_apply",
                  None, "add_dialogue", "generate_voice", "cutout_mouth")


class LTK_MT_workspace_finish(ProductionMenu, bpy.types.Menu):
    bl_label = "Finish"
    operations = ("camera_cut", "set_shot_range", "add_scene_strip", "add_lower_third",
                  None, "render_preview", "queue_exr_shot", "run_exr_queue")


MENUS = (LTK_MT_workspace_plan, LTK_MT_workspace_cast, LTK_MT_workspace_stage,
         LTK_MT_workspace_animate, LTK_MT_workspace_finish)


def is_studio(context):
    return context.workspace and context.workspace.get(WORKSPACE_TAG) == 1


def draw_viewport_menus(self, context):
    if is_studio(context):
        self.layout.separator()
        for menu in MENUS:
            self.layout.menu(menu.__name__)


def draw_window_menu(self, _context):
    self.layout.separator()
    self.layout.operator(LTK_OT_open_studio_workspace.bl_idname)


class LTK_PT_workspace_index(bpy.types.Panel):
    bl_label = "Production Workspaces"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Studio"

    def draw(self, context):
        if not is_studio(context):
            self.layout.operator(LTK_OT_open_studio_workspace.bl_idname)
            return
        for menu in MENUS:
            self.layout.menu(menu.__name__)
        self.layout.label(text="Detailed controls are in the Lightek tab.")


CLASSES = (LTK_OT_open_studio_workspace, *MENUS, LTK_PT_workspace_index)


def register():
    for cls in CLASSES:
        bpy.utils.register_class(cls)
    bpy.types.TOPBAR_MT_window.append(draw_window_menu)
    bpy.types.VIEW3D_MT_editor_menus.append(draw_viewport_menus)


def unregister():
    bpy.types.VIEW3D_MT_editor_menus.remove(draw_viewport_menus)
    bpy.types.TOPBAR_MT_window.remove(draw_window_menu)
    for cls in reversed(CLASSES):
        bpy.utils.unregister_class(cls)
