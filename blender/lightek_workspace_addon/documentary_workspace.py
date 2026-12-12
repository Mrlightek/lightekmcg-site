"""Lightek Studio Documentary workspace and Nevaeh operator entry points."""
import json
from pathlib import Path
import os
import shutil
import subprocess
import tempfile

import bpy

from .documentary_plan import SERIES, text, write_json

_worker = None
_folder = None
_message = ""

SERIES_OPTIONS = tuple((key, value, "") for key, value in SERIES.items())


def settings(context):
    return context.scene.lightek_documentary


def output_folder(settings):
    if not settings.output:
        raise ValueError("Choose a Documentary output folder in Blender.")
    path = Path(bpy.path.abspath(settings.output)).expanduser()
    if not path.is_absolute() or not path.is_dir():
        raise ValueError("Choose an existing local Documentary output folder.")
    return path


def start(directory, render_only=False):
    global _worker, _folder, _message
    if _worker and _worker.poll() is None:
        raise ValueError("Wait for the active documentary production.")
    path = Path(__file__).with_name("documentary_worker.py")
    command = [bpy.app.binary_path, "--background", "--factory-startup", "--disable-autoexec",
               "--threads", "2", "--python-exit-code", "1", "--python", str(path), "--", str(directory)]
    if render_only:
        command.append("--render-only")
    write_json(directory / "status.json", {"phase": "starting", "message": "Starting the local Blender worker"})
    _worker = subprocess.Popen(command, cwd=directory, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                               stderr=subprocess.DEVNULL, start_new_session=os.name == "posix")
    _folder, _message = directory, "Production started"
    if not bpy.app.timers.is_registered(refresh):
        bpy.app.timers.register(refresh, first_interval=.5)


def refresh():
    global _message
    try:
        value = json.loads((_folder / "status.json").read_text(encoding="utf-8"))
        _message = value["message"]
        if _worker.poll() not in (None, 0) and value["phase"] != "failed":
            _message = "The local worker stopped. See the episode's worker log."
    except (OSError, ValueError, KeyError):
        pass
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type in {"VIEW_3D", "SEQUENCE_EDITOR"}:
                area.tag_redraw()
    return .75 if _worker.poll() is None else None


def receipt():
    return _message + (f" · {_folder.name}" if _folder else "")


class LTK_DocumentarySettings(bpy.types.PropertyGroup):
    topic: bpy.props.StringProperty(name="Topic", maxlen=180)
    premise: bpy.props.StringProperty(name="Point of divergence", maxlen=320)
    series: bpy.props.EnumProperty(name="Series", items=SERIES_OPTIONS)
    duration: bpy.props.IntProperty(name="Duration (seconds)", default=64, min=12, max=600)
    dossier: bpy.props.StringProperty(name="Research dossier", subtype="FILE_PATH")
    model: bpy.props.StringProperty(name="Local Ollama model (optional)", maxlen=79)
    narrator: bpy.props.StringProperty(name="Voice Studio system voice", default="lower", maxlen=80)
    output: bpy.props.StringProperty(name="Output folder", subtype="DIR_PATH")
    quality: bpy.props.EnumProperty(name="Quality", items=(("DRAFT","Draft",""),("FINAL","Final","")),default="DRAFT")
    render: bpy.props.BoolProperty(name="Render all formats after generation", default=True)
    last_episode: bpy.props.StringProperty(options={"HIDDEN"})


class LTK_OT_open_documentary_workspace(bpy.types.Operator):
    bl_idname = "lightek.open_documentary_workspace"
    bl_label = "Open Documentary Workspace"

    def execute(self, context):
        workspace = bpy.data.workspaces.get("Lightek Documentary")
        if workspace:
            context.window.workspace = workspace
        else:
            before = set(bpy.data.workspaces)
            bpy.ops.workspace.duplicate()
            workspace = next((item for item in bpy.data.workspaces if item not in before), None)
            if not workspace:
                self.report({"ERROR"}, "Blender could not create the Documentary workspace.")
                return {"CANCELLED"}
            workspace.name = "Lightek Documentary"
            for screen in workspace.screens:
                for area in screen.areas:
                    if area.type == "VIEW_3D":
                        area.spaces.active.show_region_ui = True
        return {"FINISHED"}


class LTK_OT_documentary_generate(bpy.types.Operator):
    bl_idname = "lightek.documentary_generate"
    bl_label = "Generate Documentary"
    bl_description = "Build an editable Lightek Originals production using local tools"
    topic: bpy.props.StringProperty(maxlen=180)
    premise: bpy.props.StringProperty(maxlen=256)
    series: bpy.props.EnumProperty(items=SERIES_OPTIONS)
    duration: bpy.props.IntProperty(min=0,max=600,default=0)
    render: bpy.props.BoolProperty(default=True)

    def execute(self, context):
        value = settings(context)
        directory = None
        try:
            if _worker and _worker.poll() is None:
                raise ValueError("Wait for the active documentary production.")
            source = None
            if value.dossier:
                source = Path(bpy.path.abspath(value.dossier))
                if not source.is_file() or source.stat().st_size > 2_000_000:
                    raise ValueError("Choose a local research dossier up to 2 MB.")
            request = {"topic": text(self.topic or value.topic,180), "duration": self.duration or value.duration,
                       "series": self.series if self.properties.is_property_set("series") else value.series,
                       "premise": self.premise if self.properties.is_property_set("premise") else value.premise,
                       "model": value.model, "quality": value.quality, "narrator": text(value.narrator,80),
                       "render": self.render if self.properties.is_property_set("render") else value.render}
            directory = Path(tempfile.mkdtemp(prefix="documentary-", dir=output_folder(value)))
            if source:
                shutil.copyfile(source, directory / "research-input.json")
            write_json(directory / "request.json", request)
            start(directory)
            value.last_episode = str(directory)
        except (OSError, ValueError) as error:
            if directory and _folder != directory:
                shutil.rmtree(directory,ignore_errors=True)
            self.report({"ERROR"}, str(error))
            return {"CANCELLED"}
        self.report({"INFO"}, receipt())
        return {"FINISHED"}


class LTK_OT_documentary_render(bpy.types.Operator):
    bl_idname = "lightek.documentary_render"
    bl_label = "Render Latest Documentary"

    def execute(self, context):
        try:
            value = settings(context)
            directory = Path(value.last_episode).resolve()
            if (directory.parent != output_folder(value).resolve() or not directory.name.startswith("documentary-")
                    or not (directory / "production.blend").is_file()):
                raise ValueError("Generate an editable Documentary episode first.")
            start(directory, render_only=True)
        except (ValueError, OSError) as error:
            self.report({"ERROR"}, str(error))
            return {"CANCELLED"}
        return {"FINISHED"}


class LTK_OT_documentary_status(bpy.types.Operator):
    bl_idname = "lightek.documentary_status"
    bl_label = "Documentary Production Status"

    def execute(self, context):
        self.report({"INFO"}, receipt() or "No Documentary production has started in this session.")
        return {"FINISHED"}


class LTK_PT_documentary(bpy.types.Panel):
    bl_label = "Lightek Originals"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Documentary"

    def draw(self, context):
        value = settings(context)
        layout = self.layout
        for field in ("series","topic","premise","duration","dossier","model","narrator","output","quality","render"):
            layout.prop(value, field)
        row = layout.row()
        row.enabled = not _worker or _worker.poll() is not None
        row.operator("lightek.documentary_generate")
        row.operator("lightek.documentary_render")
        if _message:
            layout.label(text=_message[:100])
        if _folder:
            layout.label(text=_folder.name)
            if (_folder / "production.blend").is_file():
                layout.operator("wm.open_mainfile", text="Open Editable Episode").filepath = str(_folder / "production.blend")


CLASSES = (LTK_DocumentarySettings, LTK_OT_open_documentary_workspace,
           LTK_OT_documentary_generate, LTK_OT_documentary_render, LTK_OT_documentary_status, LTK_PT_documentary)


def window_menu(self, _context):
    self.layout.operator("lightek.open_documentary_workspace")


def register():
    for cls in CLASSES:
        bpy.utils.register_class(cls)
    bpy.types.Scene.lightek_documentary = bpy.props.PointerProperty(type=LTK_DocumentarySettings)
    bpy.types.TOPBAR_MT_window.append(window_menu)


def unregister():
    if bpy.app.timers.is_registered(refresh):
        bpy.app.timers.unregister(refresh)
    bpy.types.TOPBAR_MT_window.remove(window_menu)
    del bpy.types.Scene.lightek_documentary
    for cls in reversed(CLASSES):
        bpy.utils.unregister_class(cls)
