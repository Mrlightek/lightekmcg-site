"""Native film regression: real optional-runtime calls, no mocked renders."""
import base64,copy,hashlib,json,os,sys,tempfile,time,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import film_scene, lom

class FilmTest(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.e=lom.Engine(Path(self.tmp.name)/"objects.sqlite3")
        x=self.e.action({"action":"filmPreset"})
        self.p=x["project"];self.doc=x["document"]
    def tearDown(self):self.tmp.cleanup()
    def call(self,action,**kw):
        return self.e.action({"action":action,"project":self.p["id"],"revision":self.p["revision"],**kw})
    def test_scene_round_trip_and_types(self):
        self.assertEqual(self.call("open")["document"],self.doc)
        self.assertGreater(self.call("query",type="Film.Geometry")["total"],25)
        self.assertEqual(self.call("query",type="Camera.Production")["total"],1)
        self.assertGreater(self.e.action({"action":"stats"})["assetBytes"],5_000_000)
        edited=copy.deepcopy(self.doc);edited["filmScene"]["filmCamera"]["fstop"]=8
        p=self.call("commit",document=edited)["project"]
        with self.assertRaises(ValueError):self.call("commit",document=self.doc)
        self.p=p
        self.assertEqual(self.call("undo")["document"],self.doc)
    def test_bad_asset_and_reference_rejected(self):
        bad=copy.deepcopy(self.doc);bad["filmScene"]["filmAssets"][0]["sha256"]="bad"
        with self.assertRaises(ValueError):self.call("commit",document=bad)
        bad=copy.deepcopy(self.doc);bad["filmScene"]["filmObjects"][0]["material"]="absent"
        with self.assertRaises(ValueError):self.call("commit",document=bad)
        with self.assertRaises(ValueError):self.e.action({"action":"filmArtifact","job":"../x","file":"input.json"})
    def test_actual_asset_library_and_material(self):
        catalog=self.e.action({"action":"filmAssetCatalog"})["project"]
        assert self.e.action({"action":"query","project":catalog["id"],"type":"Library.Anatomy"})["total"]>=1
        result=self.call("filmAddMaterial")
        self.assertEqual(result["document"]["filmScene"]["filmMaterials"][-1]["id"],"fabric030")
        self.assertEqual(result["project"]["revision"],self.p["revision"]+1)
    @unittest.skipUnless(os.getenv("LIGHTEK_FILM_NATIVE_TESTS"),"Native runtime not requested")
    def test_native_geometry_blend_physics_and_render(self):
        r=self.call("filmSubdivideAnatomy")
        self.assertGreater(r["refinedVertices"],r["vertices"]*2)
        b=self.call("filmBlendPose",a=[[0,0,0,0,0,0,1]],b=[[2,0,0,0,0,0,1]],weight=.25)
        self.assertAlmostEqual(b["poses"][0][0],.5,places=4)
        x=self.call("filmBakePhysics",object="dais",mass=1)
        self.p=x["project"];self.assertEqual(x["frames"],96)
        self.assertEqual(self.call("query",type="Motion.Key")["total"],96)
        job=self.call("filmStart",mode="still")
        for _ in range(120):
            time.sleep(.5);job=self.e.action({"action":"filmJob","job":job["job"]})
            if job["status"]!="rendering":break
        self.assertEqual(job["status"],"completed",job)
        self.assertEqual(job["commit"],self.p["head"])
        a=self.e.action({"action":"filmArtifact","job":job["job"],"file":"preview.png"})
        self.assertTrue(base64.b64decode(a["data"]).startswith(b"\x89PNG"))
        exr=self.e.action({"action":"filmArtifact","job":job["job"],"file":"master.exr"})
        self.assertTrue(base64.b64decode(exr["data"]).startswith(b"\x76\x2f\x31\x01"))
        with self.assertRaises(ValueError):self.e.action({"action":"filmArtifact","job":job["job"],"file":"input.json"})

if __name__=="__main__":unittest.main()
