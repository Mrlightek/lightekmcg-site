"""CPU-only synthetic EXR lifecycle acceptance; never a production approval."""
import json
import os
import resource
import struct
import tempfile
import unittest
from pathlib import Path

# Run as a dedicated capped worker; avoid thread allocations by numerical libraries.
CAP = 5120 * 1024**2
soft, hard = resource.getrlimit(resource.RLIMIT_AS)


from film.lai_v1 import fixture_quality as q
from film.lai_v1.lai import core
import numpy as np


def inputs():
    rev = {"assetId":"lai:asset/fixture-acescg-character","revision":1,"type":"character",
           "schemaVersion":"1.0.0","payload":{"kind":"human","stylization":"cinematic_stylized",
           "units":"m","skeleton":[{"name":"root","parent":None,"restTranslationM":[0,0,0]}],
           "components":[{"id":"head","region":"head","side":"centre","visibility":"visible"}]},
           "parents":[],"dependencies":[],"representations":[],"createdAt":q.now(),"createdBy":"fixture-author"}
    rev["digest"] = core.digest(rev)
    preset = {"schema_version":"1.0.0","preset_id":"fixture-only","color_management":{
        "ocio_config":"fixture/unused.ocio","working_space":"ACEScg","swatch_space":"ACEScg"},
        "proportion_sliders":{},"materialx_bindings":{"document_path":"fixture/unused.mtlx","bindings":[]},
        "ozz_animation":{"skeleton_path":"fixture/unused.ozz","rest_pose_clip":"fixture/unused-rest.ozz"}}
    return rev,preset


def write_exr(path, values, metadata):
    h,w,_ = values.shape
    def attr(name,typ,value):
        return name.encode()+b"\0"+typ.encode()+b"\0"+struct.pack("<I",len(value))+value
    window = struct.pack("<4i",0,0,w-1,h-1)
    header = struct.pack("<II",20000630,2)
    for n,t,v in [("channels","chlist",q.CHANNELS),("compression","compression",b"\0"),
                  ("dataWindow","box2i",window),("displayWindow","box2i",window),
                  ("lineOrder","lineOrder",b"\0"),("pixelAspectRatio","float",struct.pack("<f",1)),
                  ("screenWindowCenter","v2f",struct.pack("<2f",0,0)),
                  ("screenWindowWidth","float",struct.pack("<f",1)),
                  ("chromaticities","chromaticities",struct.pack("<8f",*q.AP1))]:
        header += attr(n,t,v)
    for name,value in metadata.items():
        header += attr(name,"string",str(value).encode())
    header += b"\0"
    start = len(header)+8*h
    data = b"".join(struct.pack("<Q",start+i*(8+12*w)) for i in range(h))
    for i,row in enumerate(values):
        data += struct.pack("<ii",i,12*w)+row.T.astype("<f4").tobytes()
    path.write_bytes(header+data)


def make_matrix(root, rev, preset):
    pairs = {}
    profile = q.load_registry("quality-profiles")
    for i,lighting in enumerate(profile["lighting"]):
        for j,obj in enumerate(profile["objects"]):
            name = lighting["id"]
            metadata = {"oiio:ColorSpace":"ACEScg","lightekViewTransform":"none",
              "lightekCamera":"fixture-camera","lightekSeed":17,"lightekSamples":8,
              "lightekLighting":name,"lightekObject":obj,
              "lightekRevision":rev["digest"],"lightekPreset":q.sha(core.canonical(preset))}
            a = np.linspace(.05,2,8*8*3).reshape(8,8,3)*(1+i*.1+j*.1)
            ref,cand = root/("%s-%d-reference.exr"%(name,j)),root/("%s-%d-candidate.exr"%(name,j))
            write_exr(ref,a,metadata)
            write_exr(cand,a*1.02,metadata)
            pairs[(name,obj)] = (ref,cand,"fixture-camera",17,8)
    return pairs


class FixtureTests(unittest.TestCase):
    def test_matrix_and_lifecycle(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(os.getenv("LAI_FIXTURE_OUTPUT",tmp))
            root.mkdir(parents=True,exist_ok=True)
            rev,preset = inputs()
            pairs = make_matrix(root,rev,preset)
            receipt, ledger = q.compile_lifecycle(rev,preset,pairs,root/"quality-receipt.json",
                root/"compiled-lifecycle.json",[
                    ("tested","nevaeh_assisted","fixture-ai",{}),
                    ("tested","nevaeh_autonomous","fixture-ai",{"scoped":True}),
                    ("approved","reviewer","fixture-reviewer",{"visual_signoff":True})])
            self.assertEqual(ledger["state"],"approved")
            self.assertFalse(ledger["actualHumanSignoff"])
            self.assertEqual(receipt["outcome"],"succeeded")
            self.assertEqual(len(receipt["outputs"]),30)
            self.assertEqual(len(receipt["metrics"]),4)
            step = q._fixture_transition
            self.assertTrue(step(rev,"draft","tested","nevaeh_assisted","fixture-ai",receipt)["dryRun"])
            with self.assertRaises(ValueError):
                step(rev,"draft","tested","nevaeh_autonomous","fixture-ai",receipt)
            tested = step(rev,"draft","tested","nevaeh_autonomous","fixture-ai",receipt,scoped=True)
            with self.assertRaises(core.LAIError):
                step(rev,"tested","approved","nevaeh_autonomous","fixture-ai",receipt,scoped=True,visual_signoff=True)
            with self.assertRaises(core.LAIError):
                step(rev,"tested","approved","reviewer","fixture-author",receipt,visual_signoff=True)
            with self.assertRaises(core.LAIError):
                step(rev,"tested","approved","reviewer","fixture-reviewer",receipt)
            approved = step(rev,"tested","approved","reviewer","fixture-reviewer",receipt,visual_signoff=True)
            rejected = step(rev,"tested","rejected","reviewer","fixture-reviewer",receipt)
            quarantined = step(rev,"tested","quarantined","rights_officer","fixture-rights",receipt)
            with self.assertRaises(core.LAIError):
                step(rev,"tested","quarantined","nevaeh_autonomous","fixture-ai",receipt,scoped=True)
            (root/"lifecycle-events.json").write_bytes(core.canonical({
                "fixtureOnly":True,"actualHumanSignoff":False,"riggingBlocked":True,
                "events":[tested,approved],"alternativeEvents":[rejected,quarantined]}))
            (root/"fixture-revision.json").write_bytes(core.canonical(rev))
            (root/"fixture-preset.json").write_bytes(core.canonical(preset))

    def test_missing_and_metadata(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            rev,preset=inputs()
            pairs=make_matrix(root,rev,preset)
            missing=pairs.pop(next(iter(pairs)))
            receipt=q.verify(rev,preset,pairs,root/"missing.json")
            self.assertEqual(receipt["outcome"],"failed")
            self.assertEqual(receipt["metrics"][0]["result"],"not_run")
            with self.assertRaises(ValueError):
                q._fixture_transition(rev,"draft","tested","artist","fixture-artist",receipt)
            path=missing[0]
            path.write_bytes(path.read_bytes().replace(b"ACEScg",b"Rec709"))
            with self.assertRaises(ValueError):
                q.read_exr(path,{"oiio:ColorSpace":"ACEScg"},512)

    def test_fixture_failure_receipts_and_lock(self):
        from film.managed import acquire_production
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            rev,preset=inputs()
            pairs=make_matrix(root,rev,preset)
            (lighting,obj), (ref,cand,camera,seed,samples)=next(iter(pairs.items()))
            metadata={"oiio:ColorSpace":"ACEScg","lightekViewTransform":"none",
                      "lightekCamera":camera,"lightekSeed":seed,"lightekSamples":samples,
                      "lightekLighting":lighting,"lightekObject":obj,
                      "lightekRevision":rev["digest"],"lightekPreset":q.sha(core.canonical(preset))}
            pixels,_=q.read_exr(ref,metadata,512)
            write_exr(cand,pixels*1.5,metadata)
            r=q.verify(rev,preset,pairs,root/"high-error.json")
            self.assertEqual([m["result"] for m in r["metrics"]][:3],["fail","fail","pass"])
            pixels[0,0,:]=np.nan
            write_exr(cand,pixels,metadata)
            r=q.verify(rev,preset,pairs,root/"nonfinite.json")
            self.assertEqual([m["result"] for m in r["metrics"]][:3],["not_run","not_run","fail"])
            self.assertEqual(r["metrics"][2]["value"],1)
            lease=acquire_production()
            try:
                with self.assertRaises(ValueError):
                    q.verify(rev,preset,pairs,root/"blocked.json")
                self.assertFalse((root/"blocked.json").exists())
            finally:
                lease.close()

    def test_error_and_nonfinite(self):
        a=np.ones((8,8,3))
        self.assertEqual(q.metrics_for(a,a), (0,0,0))
        mean,p99,n=q.metrics_for(a,a*1.5)
        self.assertEqual((mean,p99,n),(.5,.5,0))
        a[0,0,0]=np.nan
        a[0,0,1]=np.inf
        self.assertEqual(q.metrics_for(a,a),(None,None,1))


if __name__=="__main__":
    if not (0 < soft <= hard <= CAP):
        raise SystemExit("Run test under 5120 MiB hard and soft RLIMIT_AS")
    unittest.main()
