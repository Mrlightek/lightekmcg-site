#!/usr/bin/env python3
"""Exercise the packaged macOS Model I/O reader with an aligned USDZ package."""
import json
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
from zipfile import ZipFile, ZipInfo

SCENE = b"""#usda 1.0
(
    defaultPrim = "Probe"
    upAxis = "Y"
    metersPerUnit = 1
)
def Xform "Probe"
{
    double3 xformOp:translate = (2, 3, 0)
    uniform token[] xformOpOrder = ["xformOp:translate"]
    def Mesh "Triangle"
    {
        int[] faceVertexCounts = [3]
        int[] faceVertexIndices = [0, 1, 2]
        point3f[] points = [(0,0,0), (1,0,0), (0,1,0)]
        uniform token subdivisionScheme = "none"
    }
}
"""


def fixture(path):
    info = ZipInfo("probe.usda")
    padding = (-(30 + len(info.filename) + 4)) % 64
    info.extra = struct.pack("<HH", 0xcafe, padding) + bytes(padding)
    with ZipFile(path, "w") as package:
        package.writestr(info, SCENE)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as folder:
        file = Path(folder) / "probe.usdz"
        fixture(file)
        result = subprocess.run([sys.argv[1], "--read-usdz", str(file)], capture_output=True, check=False, timeout=25)
        if result.returncode:
            raise SystemExit(result.stderr.decode() or "The packaged USDZ reader failed.")
        rig = json.loads(result.stdout)["rig"]
        assert len(rig["parts"]) == 1 and len(rig["parts"][0]["indices"]) == 3, rig
        assert rig["fit"]["center"] == [2.5, 3.5, 0], rig
        print("Model I/O read the packaged USDZ and preserved its world transform.")
