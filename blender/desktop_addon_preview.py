"""Run the pinned desktop add-on preview operator on a disposable scene copy."""

from pathlib import Path
import shutil
import sys
from zipfile import ZipFile

import bpy


def main():
    archive, source, work = (Path(value) for value in sys.argv[sys.argv.index("--") + 1:])
    with ZipFile(archive) as package:
        package.extractall(work / "addon")  # Rails verifies the exact archive hash.
    sys.path.insert(0, str(work / "addon"))

    bpy.ops.wm.open_mainfile(filepath=str(source), use_scripts=False)
    import lightek_blender_tools

    lightek_blender_tools.register()
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 4
    scene.cycles.use_denoising = False
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 2
    frame = min(max(scene.frame_current, scene.frame_start), scene.frame_end)
    scene.frame_set(frame)
    scene.frame_end = min(scene.frame_end, frame + 47)
    scale = min(1, 640 / max(scene.render.resolution_x, scene.render.resolution_y))
    scene.render.resolution_x = max(16, round(scene.render.resolution_x * scale))
    scene.render.resolution_y = max(16, round(scene.render.resolution_y * scale))
    scene.lightek.preview_dir = str(work / "renders")
    scene.lightek.preview_seconds = 2

    if not bpy.ops.lightek.render_preview.poll():
        raise ValueError("The Blender scene needs a camera or a picture track.")
    if bpy.ops.lightek.render_preview() != {"FINISHED"}:
        raise RuntimeError("The Lightek add-on did not finish the preview.")
    movie, = (work / "renders").glob("preview-*/*.mp4")
    shutil.move(movie, work / "preview.mp4")


if __name__ == "__main__":
    main()
