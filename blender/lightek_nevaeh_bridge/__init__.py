bl_info = {
    "name": "Lightek Nevaeh Bridge",
    "author": "LightekMCG",
    "version": (1, 2, 2),
    "blender": (3, 6, 0),
    "location": "3D Viewport or Image Editor > Sidebar > Nevaeh",
    "description": "Run Lightek Shot Tools requests from local Nevaeh",
    "category": "Animation",
}

import fcntl
import json
import os
from pathlib import Path
import re
import stat
import tempfile
import time
from uuid import uuid4

import bpy
from bpy.app.handlers import persistent

CATALOG = json.loads(Path(__file__).with_name("operators.json").read_text(encoding="utf-8"))
PREVIOUS_CATALOG = json.loads(Path(__file__).with_name("operators-3.4.3.json").read_text(encoding="utf-8"))
DOCUMENTARY_CATALOG = json.loads(Path(__file__).with_name("operators-3.4.24.json").read_text(encoding="utf-8"))
CATALOGS = {tuple(catalog["version"]): catalog for catalog in (CATALOG, PREVIOUS_CATALOG, DOCUMENTARY_CATALOG)}
OPERATORS = CATALOG["operators"]
TOKEN = re.compile("[0-9a-f]{32}", re.ASCII)
MAX_MESSAGE = 8192
# These tools operate on selected scene objects, without opening a picker,
# running a subprocess, exporting files, or changing the current document.
AUTO_RUN = frozenset({
    "apply_blocking_facing", "apply_gate", "build_camera", "build_grip",
    "build_lighting_look", "build_practical", "cad_load_defaults",
    "cad_snap", "cad_snap_angle", "camera_cut", "check_clearance",
    "check_screen_direction", "key_blocking_move", "key_pose", "place_actor",
    "rack_focus", "set_shot_range", "swap_blocking_roles", "track_gaze_bone",
    "weather_preset", "world_air_preset", "world_earth_gravity", "world_sightline",
})
_session = None
_lock = None
_window = None
_pending = None
_status = ""
_active_catalog = CATALOG


def private_dir(path):
    path.mkdir(mode=0o700, exist_ok=True)
    info = path.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise ValueError("The Blender bridge directory must be owned by you and private.")
    return path


def root():
    return private_dir(Path.home() / ".lightek-nevaeh-blender")


def read_json(path):
    try:
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, "rb") as stream:
            info = os.fstat(fd)
            if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
                return None
            data = stream.read(MAX_MESSAGE + 1)
        if len(data) <= MAX_MESSAGE:
            value = json.loads(data)
            if isinstance(value, dict):
                return value
    except (OSError, ValueError):
        return None
    return None


def publish(path, value):
    fd, temporary = tempfile.mkstemp(dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as stream:
            json.dump(value, stream)
            stream.flush()
        os.replace(temporary, path)
    finally:
        Path(temporary).unlink(missing_ok=True)


def heartbeat():
    publish(root() / "session.json", {
        "id": _session, "version": _active_catalog["version"], "heartbeat": int(time.time())
    })


def installed_catalog():
    if bpy.context.preferences.addons.get("lightek_blender_tools") is None:
        return None
    import lightek_blender_tools
    return CATALOGS.get(tuple(lightek_blender_tools.bl_info["version"]))


def addon_ready():
    catalog = installed_catalog()
    return catalog is not None and (not _session or catalog is _active_catalog)


def connect(window):
    global _session, _lock, _window, _status, _active_catalog, OPERATORS
    catalog = installed_catalog()
    if catalog is None:
        raise ValueError("Enable Lightek Studio 3.4.24, 3.4.4 or 3.4.3 before connecting.")
    if _session:
        return
    path = root() / "connection.lock"
    fd = os.open(path, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        os.close(fd)
        raise ValueError("A Blender window is already connected.") from None
    _lock, _session, _window = fd, uuid4().hex, window.as_pointer()
    _active_catalog, OPERATORS = catalog, catalog["operators"]
    try:
        bpy.context.window_manager.lightek_nevaeh_auto = False
        heartbeat()
        bpy.app.timers.register(poll_requests)
    except Exception:
        disconnect()
        raise
    _status = "Connected. Waiting for Nevaeh."


def disconnect():
    global _session, _lock, _window, _pending, _status, _active_catalog, OPERATORS
    if _lock is not None:
        try:
            (root() / "session.json").unlink(missing_ok=True)
        finally:
            os.close(_lock)
            _lock = None
    _session = _window = _pending = None
    _active_catalog, OPERATORS = CATALOG, CATALOG["operators"]
    _status = "Disconnected."


@persistent
def before_load(_dummy):
    disconnect()


def requests(directory, session, now):
    entries = []
    for folder in directory.iterdir():
        if not TOKEN.fullmatch(folder.name) or folder.is_symlink() or not folder.is_dir():
            continue
        path = folder / "request.json"
        if (folder / "started").exists() or (folder / "result.json").exists():
            continue
        item = read_json(path)
        if (item and item.get("id") == folder.name and item.get("session") == session
                and item.get("operator") in OPERATORS and isinstance(item.get("expires_at"), int)
                and now <= item["expires_at"]):
            entries.append(item)
    return sorted(entries, key=lambda entry: (entry.get("queued_at", entry["expires_at"]), entry["id"]))


def operator_options(operator, values):
    if not isinstance(values, dict) or len(values) > 16:
        raise ValueError("Use a JSON object of operator properties.")
    properties = operator.get_rna_type().properties
    for key, value in values.items():
        prop = properties.get(key)
        if (prop is None or prop.is_readonly or getattr(prop, "is_array", False)
                or prop.subtype in {"FILE_PATH", "DIR_PATH", "FILE_NAME"}
                or any(part in key for part in ("path", "file", "directory", "binary", "command", "url"))):
            raise ValueError(f"Set {key} in the Blender tool’s own controls.")
        allowed = {
            "BOOLEAN": (bool,), "INT": (int,), "FLOAT": (int, float), "ENUM": (str,), "STRING": (str,)
        }.get(prop.type, ())
        if type(value) not in allowed or type(value) is str and (len(value) > 256 or "\0" in value):
            raise ValueError(f"Invalid value for Blender property {key}.")
        if type(value) in (int, float) and not max(-1_000_000, prop.hard_min) <= value <= min(1_000_000, prop.hard_max):
            raise ValueError(f"Blender property {key} is outside its allowed range.")
    return values


def invoke(item):
    key = item["operator"]
    entry = OPERATORS[key]
    operator = getattr(bpy.ops.lightek, key)
    options = dict(item["options"])
    prompt = options.pop("prompt", None) if key == "portrait_generate" else None
    options = operator_options(operator, options)
    if prompt is not None and (
        not isinstance(prompt, str) or not prompt.strip() or len(prompt.encode("utf-8")) > 256
        or "\0" in prompt or options.get("mode") not in {"TEXT", "PHOTO"}
    ):
        raise ValueError("Use a short artwork prompt with mode TEXT or PHOTO.")
    if not operator.poll():
        raise ValueError(f"{entry['label']} needs a different Blender selection, editor, or mode. Check its Lightek panel.")
    mode = "INVOKE_DEFAULT" if entry["invoke"] else "EXEC_DEFAULT"
    if prompt is None:
        result = operator(mode, **options)
    else:
        settings = bpy.context.scene.ltk_portrait
        previous = settings.prompt
        try:
            settings.prompt = prompt.strip()
            result = operator(mode, **options)
        finally:
            settings.prompt = previous
    if "RUNNING_MODAL" in result or "INTERFACE" in result:
        return "opened", f"{entry['label']} opened in Blender. Finish it in Blender and check the result there."
    if result == {"FINISHED"}:
        if key in {"documentary_generate", "documentary_render", "documentary_status"}:
            from lightek_blender_tools import documentary_workspace
            state = "completed" if key == "documentary_status" else "opened"
            return state, documentary_workspace.receipt() or "No Documentary production has started in this session."
        if key == "portrait_generate":
            return "opened", "Blender started artwork generation. Check progress in Photo to Portrait Rig."
        if key == "artwork_setup":
            return "opened", "Blender started Artwork Engine setup. Check progress in Photo to Portrait Rig."
        if key == "portrait_auto_trace":
            return "opened", "Blender started Auto Trace. Check the saved guides on the Artwork Canvas when it finishes."
        if key == "artwork_cancel":
            return "opened", "Blender requested cancellation. Check the job status in Photo to Portrait Rig."
        return "completed", f"{entry['label']} finished in Blender."
    return "failed", f"{entry['label']} did not finish. Check Blender’s tool message."


def settle(item, run):
    global _pending, _status
    if item["session"] != _session or time.time() >= item["expires_at"] + 1:
        raise ValueError("This request expired. Send it again from Nevaeh.")
    directory = private_dir(root() / item["id"])
    try:
        fd = os.open(directory / "started", os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        os.close(fd)
    except FileExistsError:
        raise ValueError("Blender already handled this request.") from None
    try:
        status, text = invoke(item) if run else ("cancelled", "Cancelled in Blender.")
    except (AttributeError, KeyError, OSError, RuntimeError, TypeError, ValueError) as error:
        status, text = "failed", " ".join(str(error).split())[:450] or "Blender could not run the tool."
    publish(directory / "result.json", {"id": item["id"], "status": status, "text": text})
    _pending, _status = None, text


def connected_window():
    return next((window for window in bpy.context.window_manager.windows if window.as_pointer() == _window), None)


def poll_requests():
    global _pending, _status
    if not _session:
        return None
    try:
        window = connected_window()
        if window is None or not addon_ready():
            disconnect()
            return None
        heartbeat()
        entries = requests(root(), _session, int(time.time()))
        _pending = entries[0] if entries else None
        if _pending and _pending["operator"] in AUTO_RUN and bpy.context.window_manager.lightek_nevaeh_auto:
            area = next((area for area in window.screen.areas if area.type == "VIEW_3D"), None)
            region = next((region for region in area.regions if region.type == "WINDOW"), None) if area else None
            if region:
                with bpy.context.temp_override(window=window, area=area, region=region):
                    settle(_pending, run=True)
                # Long Blender operations block the heartbeat until control returns.
                heartbeat()
        for area in window.screen.areas:
            if area.type in {"VIEW_3D", "IMAGE_EDITOR", "TEXT_EDITOR", "SEQUENCE_EDITOR"}:
                area.tag_redraw()
    except (OSError, RuntimeError, ValueError) as error:
        _status = str(error)[:450]
    return 2.0


class LTKBRIDGE_OT_control(bpy.types.Operator):
    bl_idname = "lightek_nevaeh_bridge.control"
    bl_label = "Manage Nevaeh Connection"
    operation: bpy.props.EnumProperty(items=[(op, op.title(), "") for op in ("connect", "disconnect", "run", "skip")])
    request_id: bpy.props.StringProperty()

    def execute(self, context):
        try:
            if self.operation == "connect":
                connect(context.window)
            elif context.window.as_pointer() != _window:
                raise ValueError("Use the Blender window you connected to Nevaeh.")
            elif self.operation == "disconnect":
                disconnect()
                if bpy.app.timers.is_registered(poll_requests):
                    bpy.app.timers.unregister(poll_requests)
            else:
                if not _pending or _pending["id"] != self.request_id:
                    raise ValueError("This request is no longer pending.")
                region = next(region for region in context.area.regions if region.type == "WINDOW")
                with context.temp_override(region=region):
                    settle(_pending, run=self.operation == "run")
        except (OSError, RuntimeError, ValueError) as error:
            self.report({"ERROR"}, str(error))
            return {"CANCELLED"}
        return {"FINISHED"}


class BridgePanel:
    bl_label = "Nevaeh Bridge"
    bl_region_type = "UI"
    bl_category = "Nevaeh"

    def draw(self, context):
        layout = self.layout
        if not _session:
            layout.operator(LTKBRIDGE_OT_control.bl_idname, text="Connect This Window").operation = "connect"
            return
        if context.window.as_pointer() != _window:
            layout.label(text="Nevaeh is connected in another Blender window.")
            return
        layout.operator(LTKBRIDGE_OT_control.bl_idname, text="Disconnect").operation = "disconnect"
        layout.prop(context.window_manager, "lightek_nevaeh_auto")
        if _pending:
            layout.label(text=OPERATORS[_pending["operator"]]["label"])
            row = layout.row(align=True)
            for op, label in (("run", "Run Tool"), ("skip", "Skip")):
                button = row.operator(LTKBRIDGE_OT_control.bl_idname, text=label)
                button.operation, button.request_id = op, _pending["id"]
        elif _status:
            layout.label(text=_status[:90])


class LTKBRIDGE_PT_view(BridgePanel, bpy.types.Panel):
    bl_space_type = "VIEW_3D"


class LTKBRIDGE_PT_image(BridgePanel, bpy.types.Panel):
    bl_space_type = "IMAGE_EDITOR"


class LTKBRIDGE_PT_text(BridgePanel, bpy.types.Panel):
    bl_space_type = "TEXT_EDITOR"


class LTKBRIDGE_PT_sequence(BridgePanel, bpy.types.Panel):
    bl_space_type = "SEQUENCE_EDITOR"


CLASSES = (LTKBRIDGE_OT_control, LTKBRIDGE_PT_view, LTKBRIDGE_PT_image, LTKBRIDGE_PT_text, LTKBRIDGE_PT_sequence)


def register():
    bpy.types.WindowManager.lightek_nevaeh_auto = bpy.props.BoolProperty(
        name="Run Supported Scene Edits Automatically", default=False, options={"SKIP_SAVE"}
    )
    for cls in CLASSES:
        bpy.utils.register_class(cls)
    bpy.app.handlers.load_pre.append(before_load)


def unregister():
    if bpy.app.timers.is_registered(poll_requests):
        bpy.app.timers.unregister(poll_requests)
    bpy.app.handlers.load_pre.remove(before_load)
    disconnect()
    for cls in reversed(CLASSES):
        bpy.utils.unregister_class(cls)
    del bpy.types.WindowManager.lightek_nevaeh_auto
