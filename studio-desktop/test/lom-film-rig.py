"""Native skinning, expression, retarget, Ozz and Bullet regression."""
import copy,json,os,sys,tempfile,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import lom,film_binding,lom_procedure

class FilmRig(unittest.TestCase):
    @unittest.skipUnless(os.getenv("LIGHTEK_FILM_NATIVE_TESTS"),"Native film runtime required.")
    def test_anatomical_motion_and_cloth(self):
        import numpy as np
        from film.human_author import build
        from film.rig_runtime import skin,world_poses,Cloth
        o,c=build()
        self.assertGreater(len(o["rig"]["nodes"]),150)
        self.assertGreater(len(o["rig"]["parts"]),5)
        self.assertLess(sum(len(p["indices"])//3 for p in o["rig"]["parts"]),60001)
        o["filmCloth"]=c;o["filmBlend"]={"clip":1,"keys":[{"time":0,"value":0},{"time":3,"value":1}]}
        start=skin(o,0);end=skin(o,2.5)
        self.assertTrue(all(np.isfinite(v).all() for v in end))
        self.assertGreater(np.max(np.abs(start[1]-end[1])),.01)
        base=skin(o,1)
        o["filmExpressions"]={"mouth-corner-puller":[{"time":0,"value":1},{"time":3,"value":1}]}
        self.assertGreater(np.max(np.abs(base[1]-skin(o,1)[1])),.0005)
        with tempfile.TemporaryDirectory() as tmp:
            w=world_poses(o,0);cloth=Cloth(o,c["part"],w,Path(tmp))
            try:
                v0=cloth.step(o,0,w,start[c["part"]])
                w=world_poses(o,.4);v1=cloth.step(o,.4,w,skin(o,.4,w)[c["part"]])
                self.assertGreater(np.max(np.abs(v1-v0)),.001)
                self.assertTrue(np.isfinite(v1).all())
            finally:cloth.close()
        # Real source data is transferable through the same named joint maps.
        src,_=build(.65)
        motion={"format":"lightek.desktop.rig-motion","version":1,"name":"Source motion","channels":[]}
        for ch in src["rig"]["clips"][0]["channels"]:
            ch=copy.deepcopy(ch);n=src["rig"]["nodes"][ch["node"]];ch.update(node=n["name"],rest=n.get("translation",[0,0,0]));motion["channels"].append(ch)
        import film_scene
        source=film_scene.preset();source.pop("filmScene");source.update(duration=3,stage3d={"objects":[o],"floor":"#333333","sky":"#222222","light":75},use3D=True)
        d=film_binding.bind_stage(source)
        result=film_binding.retarget(d,{"object":o["id"],"motion":motion})
        self.assertEqual(len(result["stage3d"]["objects"][0]["rig"]["clips"]),3)
        self.assertEqual(result["stage3d"]["objects"][0]["clip"],2)
        with tempfile.TemporaryDirectory() as tmp:
            e=lom.Engine(Path(tmp)/"db.sqlite3");p=e.action({"action":"import","document":source})["project"]
            code="workflow Review { let base = [LOM project: "+json.dumps({"project":p["id"],"commit":p["head"]})+"]; let stage = [base film: {}]; let motion = [stage retarget: "+json.dumps({"object":o["id"],"motion":motion})+"]; let final = [motion output: {\"title\":\"Review\"}]; return final; }"
            req={"project":p["id"],"revision":p["revision"],"mode":"new","program":code}
            preview=e.action({"action":"previewProgram",**req})
            applied=e.action({"action":"applyProgram","receipt":preview["receipt"],**req})
            self.assertEqual(applied["document"],e.action({"action":"open","project":applied["project"]["id"]})["document"])
            self.assertEqual([x["type"] for x in preview["trace"]],["Project.Source","Film.Bind","Film.Retarget","Production.Output"])
            bad=copy.deepcopy(applied["document"]);bad["stage3d"]["objects"][0]["filmCloth"]["pins"]=[-1]
            with self.assertRaises(ValueError):e.action({"action":"commit","project":applied["project"]["id"],"revision":1,"document":bad})
    def test_language_parser(self):
        p=lom_procedure.Parser('workflow Film {let p=[LOM project: {"project":"p","commit":"c"}];let h=[p human: {"object":"o","name":"Human","age":1}];let s=[h film: {}];let a=[s atmosphere: {"center":[0,1,0],"size":[4,4,4],"color":[1,1,1],"density":0.04}];let m=[a output: {"title":"Test"}];return m;}').parse()
        self.assertEqual([x["type"] for x in p["nodes"]],["Project.Source","Film.Human","Film.Bind","Film.Atmosphere","Production.Output"])
        self.assertEqual(lom_procedure.Parser(lom_procedure.source_code(p)).parse(),p)

if __name__=="__main__":unittest.main()
