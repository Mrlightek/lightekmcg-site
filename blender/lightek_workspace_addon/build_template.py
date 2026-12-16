"""Run in a factory-started Blender to create the bundled workspace layout."""
import sys

import bpy


def main(output):
    workspace = bpy.data.workspaces["Layout"]
    workspace.name = "Lightek Studio Template"
    workspace["lightek_studio_workspace"] = 1
    workspace.use_pin_scene = False
    screen = workspace.screens[0]
    for area in screen.areas:
        if area.type == "DOPESHEET_EDITOR":
            area.spaces.active.mode = "DOPESHEET"
        elif area.type == "VIEW_3D":
            area.spaces.active.show_region_ui = True
    for item in list(bpy.data.objects):
        bpy.data.objects.remove(item, do_unlink=True)
    bpy.ops.wm.save_as_mainfile(filepath=output, compress=True)


if __name__ == "__main__":
    main(sys.argv[sys.argv.index("--") + 1])
