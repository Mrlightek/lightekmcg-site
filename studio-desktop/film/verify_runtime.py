"""Run independent production-library exercises. A native crash fails one test."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve()
sys.path.insert(0, str(HERE.parents[1]))
from film.engine_registry import ENGINES, TOOLS


def exercise(name, root):
    import numpy as np
    from film import native_ops as ops, native_worker as worker
    rgb = np.random.default_rng(9).random((64, 64, 3), dtype=np.float32)
    png = str(root / "test.png")
    exr = str(root / "test.exr")

    def probe_image_io():
        import OpenImageIO as io
        im = io.ImageOutput.create(png)
        a = (255 * rgb).astype(np.uint8)
        return (im.open(png, io.ImageSpec(64, 64, 3, io.UINT8)) and im.write_image(a)
                and im.close() and np.array_equal(io.ImageBuf(png).get_pixels(io.UINT8), a))

    def probe_exr():
        import OpenEXR as io
        io.File({}, {"RGB": rgb}).write(exr)
        return np.array_equal(io.File(exr).channels()["RGB"].pixels, rgb)

    def probe_color():
        import PyOpenColorIO as oc
        proc = oc.Config.CreateRaw().getProcessor(oc.ExponentTransform(value=[2,2,2,1]))
        return np.allclose(proc.getDefaultCPUProcessor().applyRGB([.5]*3), .25, atol=1e-5)

    def probe_material():
        import MaterialX as mx
        m = dict(id="test", color=[.2,.3,.4], roughness=.4, metalness=.5)
        op=dict(m,id="pbr",openPBR=dict(specular_ior=1.5,coat_weight=.3,coat_roughness=.2,fuzz_weight=.1,transmission_weight=0))
        worker.material_document(dict(filmMaterials=[m,op]), {}, root, mx)
        doc = mx.createDocument()
        mx.readFromXmlFile(doc, str(root / "materials.mtlx"))
        if not np.isclose(doc.getNode("surface_pbr").getInputValue("coat_weight"),.3):return False
        return np.isclose(doc.getNode("surface_test").getInputValue("metalness"), .5)

    def probe_timeline():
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

    def probe_lighting():
        import mitsuba as mi
        mi.set_variant("llvm_ad_rgb")
        scene = mi.load_dict(dict(type="scene", integrator=dict(type="path"), env=dict(type="constant"),
                                  sensor=dict(type="perspective",film=dict(type="hdrfilm",width=8,height=8))))
        a = np.array(mi.render(scene, spp=1))
        return np.isfinite(a).all() and a.mean() > 0

    def probe_denoise():
        dn = worker.denoiser(np)
        if not dn:
            raise RuntimeError("OIDN CPU library missing")
        try:
            a = dn[0](rgb)
            return np.isfinite(a).all() and a.mean() > 0 and not np.array_equal(a, rgb)
        finally:
            dn[1]()

    def probe_physics():
        cube = dict(shape="cube", position=[0,2,0], rotation=[0]*3, size=[1]*3)
        keys = ops.physics(dict(object=cube, duration=2))["keys"]
        return abs(keys[-1]["position"][1] - .5) < .02

    def probe_topology():
        m = ops.mesh(b"v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n")
        return (m["vertices"], m["edges"], m["faces"]) == (3,3,1)

    def probe_subdivision():
        obj = ops.native("subdivide", "4 1 1\n0 0 0\n1 0 0\n1 1 0\n0 1 0\n4 0 1 2 3\n")
        rows = [s.split()[0] for s in obj.splitlines() if s.strip()]
        return rows.count("v") == 9 and rows.count("f") == 4

    def probe_blend():
        a = ops.blend(dict(a=[[0,0,0,0,0,0,1]], b=[[0,1,0,0,0,0,1]], weight=.5))
        return np.isclose(a["poses"][0][1], .5)

    def probe_volume():
        from film.openvdb_runtime import run
        r = run(root, dict(resolution=16,seed=1,variation=.25))
        return r["roundTrip"] and r["activeVoxels"] > 0

    def probe_core():
        from film.cycles_runtime import core_binary
        import OpenEXR
        xml=root/"core.xml"
        # Independent native Session API executable: render two scene colors,
        # decode EXR and require the pixel response, not merely a version string.
        frames=[]
        for i,color in enumerate(("0.15 0.25 0.35","0.65 0.1 0.05")):
            xml.write_text(f'<cycles><camera camera_type="perspective"/><background><background name="bg" color="{color}" strength="1"/><connect from="bg background" to="output surface"/></background></cycles>')
            dest=root/f"core-{i}.exr"
            subprocess.run([core_binary(),str(xml),str(dest),"16","16","4","1"],check=True)
            channels=OpenEXR.File(str(dest)).channels()
            key=next(k for k in channels if k in ("RGB","RGBA") or k.endswith((".RGB",".RGBA")))
            pixels=channels[key].pixels[:,:,:3]
            if pixels.shape!=(16,16,3) or not np.isfinite(pixels).all():return False
            frames.append(pixels)
        return frames[0].mean()>0 and np.abs(frames[0]-frames[1]).mean()>.05

    def probe_standalone():
        from film.cycles_standalone import binary, write_light
        import OpenEXR
        from xml.etree import ElementTree as ET
        xml = root / "scene.xml"
        scene=ET.fromstring('<cycles><camera camera_type="perspective"/><background><background name="bg" color="0.2 0.3 0.4" strength="1"/><connect from="bg background" to="output surface"/></background></cycles>')
        def render(name):
            out=str(root/(name+'.exr'))
            ET.ElementTree(scene).write(xml,encoding='utf-8')
            subprocess.run([binary(),"--background","--device","CPU","--threads","1","--width","16","--height","16",
                            "--samples","4","--output",out,str(xml)], check=True)
            channels=OpenEXR.File(out).channels()
            key=next(k for k in channels if k in ("RGB","RGBA") or k.endswith((".RGB",".RGBA")))
            a=channels[key].pixels[:,:,:3]
            if a.shape!=(16,16,3) or not np.isfinite(a).all():raise RuntimeError('Invalid Cycles probe image')
            return a
        baseline=render('baseline')
        # A real area emitter placed directly in front of the camera. The
        # production exporter must hide the fixture, while the positive control
        # proves a visible fixture would actually change the photographed plate.
        light=write_light(scene,dict(id='fixture',position=[0,0,2],target=[0,0,0],size=4,color=[1,1,1],power=40))
        hidden=render('hidden')
        light.set('use_camera','true')
        visible=render('visible')
        return (baseline.mean()>0 and np.allclose(baseline,hidden,atol=.001,rtol=.001)
                and np.abs(visible-baseline).mean()>.01)
    probes = {k[6:]:v for k,v in locals().items() if k.startswith("probe_")}
    return probes[TOOLS[name]["probe"]]()



def observation(name,folder):
    """Collect probe evidence inside the exercised interpreter before cleanup."""
    from importlib import metadata
    import hashlib
    from film.engine_registry import COMPONENTS
    item=TOOLS[name]
    packages=COMPONENTS[item['component']].get('wheels',[]) or [item.get('module','')]
    version=None
    for package in packages:
        if not package:continue
        try:
            version=metadata.version(package)
            break
        except metadata.PackageNotFoundError:pass
    files={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in folder.iterdir() if p.is_file()}
    if item['probe'] in ('blend','subdivision','core','standalone'):
        key={'blend':'GEOMETRY','subdivision':'GEOMETRY','core':'CORE','standalone':'BINARY'}[item['probe']]
        env='LIGHTEK_FILM_GEOMETRY' if key=='GEOMETRY' else 'LIGHTEK_CYCLES_'+key
        binary=Path(os.getenv(env,''))
        if binary.is_file():
            h=hashlib.sha256()
            with binary.open('rb') as stream:
                for block in iter(lambda:stream.read(1048576),b''):h.update(block)
            version='sha256:'+h.hexdigest()
    if not version:
        module=sys.modules.get(item.get('module'))
        if getattr(module,'__version__',None):
            version=str(module.__version__)
    if not version:
        from film import oidn_native
        if item['probe']=='volume':
            from film.openvdb_runtime import run
            version=run('--probe').get('version')
        elif item['probe']=='denoise' and oidn_native.LIB.is_file():
            version='sha256:'+hashlib.sha256(oidn_native.LIB.read_bytes()).hexdigest()
        elif getattr(module,'__file__',None):
            version='sha256:'+hashlib.sha256(Path(module.__file__).read_bytes()).hexdigest()
    return dict(componentVersion=version,outputs=files,probe=item['probe'],
                probeHash=hashlib.sha256(HERE.read_bytes()).hexdigest())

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
                evidence=next((json.loads(line[11:]) for line in output.splitlines() if line.startswith("LPI_RESULT ")),None)
                result[name] = dict(status="available", verified=True, observation=evidence)
                print(name, "PASS", flush=True)
            except (OSError,RuntimeError) as e:
                result[name] = dict(status="unavailable", verified=False, reason=str(e))
                print(name, "FAIL", e, flush=True)
    return result


if __name__ == "__main__":
    if len(sys.argv) == 3:
        if not exercise(sys.argv[1], Path(sys.argv[2])):
            raise RuntimeError("Incorrect result from " + sys.argv[1])
        print("LPI_RESULT "+json.dumps(observation(sys.argv[1],Path(sys.argv[2]))))
        print("LIGHTEK_PASS")
    else:
        results = verify()
        sys.exit(int(not all(r["verified"] for r in results.values())))
