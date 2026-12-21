"""Run independent production-library exercises. A native crash fails one test."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve()
sys.path.insert(0, str(HERE.parents[1]))
ENGINES = ("OpenImageIO", "OpenEXR", "OpenColorIO", "MaterialX", "OpenTimelineIO",
           "Mitsuba", "OIDN", "Bullet", "OpenMesh", "OpenSubdiv", "Ozz Animation",
           "OpenVDB", "Cycles", "Cycles Standalone")


def exercise(name, root):
    import numpy as np
    from film import native_ops as ops, native_worker as worker
    rgb = np.random.default_rng(9).random((64, 64, 3), dtype=np.float32)
    png = str(root / "test.png")
    exr = str(root / "test.exr")
    if name == "OpenImageIO":
        import OpenImageIO as io
        im = io.ImageOutput.create(png)
        a = (255 * rgb).astype(np.uint8)
        return (im.open(png, io.ImageSpec(64, 64, 3, io.UINT8)) and im.write_image(a)
                and im.close() and np.array_equal(io.ImageBuf(png).get_pixels(io.UINT8), a))
    if name == "OpenEXR":
        import OpenEXR as io
        io.File({}, {"RGB": rgb}).write(exr)
        return np.array_equal(io.File(exr).channels()["RGB"].pixels, rgb)
    if name == "OpenColorIO":
        import PyOpenColorIO as oc
        proc = oc.Config.CreateRaw().getProcessor(oc.ExponentTransform(value=[2,2,2,1]))
        return np.allclose(proc.getDefaultCPUProcessor().applyRGB([.5]*3), .25, atol=1e-5)
    if name == "MaterialX":
        import MaterialX as mx
        m = dict(id="test", color=[.2,.3,.4], roughness=.4, metalness=.5)
        worker.material_document(dict(filmMaterials=[m]), {}, root, mx)
        doc = mx.createDocument()
        mx.readFromXmlFile(doc, str(root / "materials.mtlx"))
        return np.isclose(doc.getNode("surface_test").getInputValue("metalness"), .5)
    if name == "OpenTimelineIO":
        import opentimelineio as ot
        from importlib.metadata import version
        print("OpenTimelineIO", version("opentimelineio"), flush=True)
        t = ot.schema.Timeline(name="Studio")
        track = ot.schema.Track(name="Picture", kind=ot.schema.TrackKind.Video)
        span = ot.opentime.TimeRange(ot.opentime.RationalTime(0,24), ot.opentime.RationalTime(48,24))
        clip = ot.schema.Clip(name="frame", source_range=span)
        clip.media_reference = ot.schema.ExternalReference(target_url="master.mp4")
        track.append(clip)
        t.tracks.append(track)
        path = str(root/"timeline.otio")
        ot.adapters.write_to_file(t, path)
        restored = ot.adapters.read_from_file(path)
        item = restored.tracks[0][0]
        return (item.name == "frame" and item.media_reference.target_url == "master.mp4"
                and item.source_range.duration == span.duration)
    if name == "Mitsuba":
        import mitsuba as mi
        mi.set_variant("llvm_ad_rgb")
        scene = mi.load_dict(dict(type="scene", integrator=dict(type="path"), env=dict(type="constant"),
                                  sensor=dict(type="perspective",film=dict(type="hdrfilm",width=8,height=8))))
        a = np.array(mi.render(scene, spp=1))
        return np.isfinite(a).all() and a.mean() > 0
    if name == "OIDN":
        dn = worker.denoiser(np)
        if not dn:
            raise RuntimeError("OIDN CPU library missing")
        try:
            a = dn[0](rgb)
            return np.isfinite(a).all() and a.mean() > 0 and not np.array_equal(a, rgb)
        finally:
            dn[1]()
    if name == "Bullet":
        cube = dict(shape="cube", position=[0,2,0], rotation=[0]*3, size=[1]*3)
        keys = ops.physics(dict(object=cube, duration=2))["keys"]
        return abs(keys[-1]["position"][1] - .5) < .02
    if name == "OpenMesh":
        m = ops.mesh(b"v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n")
        return (m["vertices"], m["edges"], m["faces"]) == (3,3,1)
    if name == "OpenSubdiv":
        obj = ops.native("subdivide", "4 1 1\n0 0 0\n1 0 0\n1 1 0\n0 1 0\n4 0 1 2 3\n")
        rows = [s.split()[0] for s in obj.splitlines() if s.strip()]
        return rows.count("v") == 9 and rows.count("f") == 4
    if name == "Ozz Animation":
        a = ops.blend(dict(a=[[0,0,0,0,0,0,1]], b=[[0,1,0,0,0,0,1]], weight=.5))
        return np.isclose(a["poses"][0][1], .5)
    if name == "OpenVDB":
        from film.openvdb_runtime import run
        r = run(root, dict(resolution=16,seed=1,variation=.25))
        return r["roundTrip"] and r["activeVoxels"] > 0
    if name == "Cycles":
        from film.cycles_runtime import host
        code = """import bpy
s=bpy.context.scene
s.render.engine='CYCLES'
s.cycles.device='CPU'
s.cycles.samples=1
s.cycles.use_denoising=False
s.render.resolution_x=s.render.resolution_y=32
s.render.resolution_percentage=100
s.render.filepath=%r
bpy.ops.render.render(write_still=True)""" % png
        subprocess.run([host(), "-b","--factory-startup","--python-exit-code","1","--python-expr",code], check=True)
        import OpenImageIO as io
        return io.ImageBuf(png).get_pixels(io.UINT8)[:,:,:3].std() > 0
    if name == "Cycles Standalone":
        from film.cycles_standalone import binary
        import OpenEXR
        xml = root / "scene.xml"
        xml.write_text('<cycles><camera type="perspective"/><background><background name="bg" color="0.2 0.3 0.4" strength="1"/><connect from="bg background" to="output surface"/></background></cycles>')
        subprocess.run([binary(),"--device","CPU","--threads","1","--width","16","--height","16",
                        "--samples","1","--output",exr,str(xml)], check=True)
        channels = OpenEXR.File(exr).channels()
        key = next(k for k in channels if k in ("RGB", "RGBA") or k.endswith((".RGB", ".RGBA")))
        a = channels[key].pixels[:,:,:3]
        return np.isfinite(a).all() and a.mean() > 0
    raise ValueError(name)


def verify(python=sys.executable, engines=ENGINES):
    result = {}
    for name in engines:
        with tempfile.TemporaryDirectory() as folder:
            try:
                p = subprocess.Popen([python,"-X","faulthandler",str(HERE),name,folder], start_new_session=True,
                                     stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
                try:
                    output = p.communicate(timeout=120)[0].decode(errors="replace")
                except subprocess.TimeoutExpired:
                    import signal
                    os.killpg(p.pid, signal.SIGKILL)
                    p.wait()
                    raise RuntimeError("120 second timeout")
                if p.returncode or "LIGHTEK_PASS" not in output.splitlines():
                    raise RuntimeError(f"Exit {p.returncode} {output.strip()[:1200]}")
                result[name] = dict(status="available", verified=True)
                print(name, "PASS", flush=True)
            except (OSError,RuntimeError) as e:
                result[name] = dict(status="unavailable", verified=False, reason=str(e))
                print(name, "FAIL", e, flush=True)
    return result


if __name__ == "__main__":
    if len(sys.argv) == 3:
        if not exercise(sys.argv[1], Path(sys.argv[2])):
            raise RuntimeError("Incorrect result from " + sys.argv[1])
        print("LIGHTEK_PASS")
    else:
        results = verify()
        sys.exit(int(not all(r["verified"] for r in results.values())))
