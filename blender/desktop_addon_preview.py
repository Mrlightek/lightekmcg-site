"""Run the pinned desktop add-on preview operator on a disposable scene copy."""

from pathlib import Path
import shutil
import sys
from zipfile import ZipFile

import bpy


def main():
    addon_path, source, work_path = sys.argv[sys.argv.index("--") + 1:]
    addon, work = Path(addon_path), Path(work_path)
    if addon.is_file():
        with ZipFile(addon) as package:
            package.extractall(work / "addon")  # Rails verifies the exact archive hash.
        addon = work / "addon" / "lightek_blender_tools"
    sys.path.insert(0, str(addon.parent))

    if source:
        bpy.ops.wm.open_mainfile(filepath=source, use_scripts=False)

    import lightek_blender_tools

    lightek_blender_tools.register()
    scene = bpy.context.scene
    if not source:
        scene.lightek_template_library.lesson = "CAMERAS"
        if bpy.ops.lightek.template_lesson() != {"FINISHED"}:
            raise RuntimeError("The Lightek practice scene could not be created.")
        scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 4 if source else 1
    scene.cycles.use_denoising = False
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 2
    frame = min(max(scene.frame_current, scene.frame_start), scene.frame_end)
    scene.frame_set(frame)
    scene.frame_end = min(scene.frame_end, frame + (47 if source else 23))
    max_edge = 640 if source else 320
    scale = min(1, max_edge / max(scene.render.resolution_x, scene.render.resolution_y))
    scene.render.resolution_x = max(16, round(scene.render.resolution_x * scale))
    scene.render.resolution_y = max(16, round(scene.render.resolution_y * scale))
    scene.lightek.preview_dir = str(work / "renders")
    scene.lightek.preview_seconds = 2 if source else 1

    if not bpy.ops.lightek.render_preview.poll():
        raise ValueError("The Blender scene needs a camera or a picture track.")
    if bpy.ops.lightek.render_preview() != {"FINISHED"}:
        raise RuntimeError("The Lightek add-on did not finish the preview.")
    movie, = (work / "renders").glob("preview-*/*.mp4")
    shutil.move(movie, work / "preview.mp4")


if __name__ == "__main__":
    main()
