"""Send the dashboard's source image through the installed local Artwork Engine."""
import secrets
import sys
import threading
from pathlib import Path
from zipfile import ZipFile

import bpy


def main():
    work, addon = map(Path, sys.argv[sys.argv.index("--") + 1:])
    if addon.is_file():
        with ZipFile(addon) as archive:
            archive.extractall(work / "addon")  # Rails verifies the exact release hash.
        addon = work / "addon" / "lightek_blender_tools"
    sys.path.insert(0, str(addon.parent))
    from lightek_blender_tools import portrait_cpu

    source = work / "reference.png"
    image = bpy.data.images.load(str(source))
    direction = (work / "direction.txt").read_text().strip()
    prompt = ("Original cinematic animated-film character portrait. Preserve the reference person's facial "
              "proportions, skin tone, hairline, hairstyle, hair color, expression, pose, clothing, and accessories. "
              "Use clean illustrated rendering and natural color. " + direction)
    strength_file = work / "strength.txt"
    strength = float(strength_file.read_text()) if strength_file.exists() else 0.37
    engine = Path(bpy.utils.user_resource("DATAFILES")) / "lightek_artwork"
    result, _ = portrait_cpu.generate(engine, source.read_bytes(), ".png", tuple(image.size), prompt,
                                     secrets.randbelow(2**31), strength, threading.Event(), print)
    (work / "illustration.png").write_bytes(result)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, RuntimeError, ImportError) as error:
        print(str(error), file=sys.stderr)
        raise
