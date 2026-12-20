"""Exercise authored character identity, local compiler, and canonical LOM lifecycle."""
import base64,copy,json,sqlite3,sys,tempfile,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import lom
from artistry.service import source,edit,compile
from artistry.contract import validate
class Artistry(unittest.TestCase):
    def test_sculpt(self):
        from artistry.render import compile_character
        src=source("granny")
        src["surfaces"]=[dict(next(l for l in src["surfaces"] if l["id"]=="nose"),parent="root")]
        src["canvas"]=[560,450]
        def sculpt(n):
            return edit(src,[{"surface":"nose","shape":"bridge","field":"lift","value":n}])
        for bad in (True,61,float("nan")):
            with self.assertRaises(ValueError):sculpt(bad)
        def preview(d):return compile_character(d,True)["art"]
        self.assertNotEqual(preview(sculpt(-10)),preview(sculpt(10)))
        flat=sculpt(0)
        for shape in flat["surfaces"][0]["shapes"]:shape.pop("lift",None)
        self.assertEqual(preview(flat),preview(edit(flat,[{"surface":"nose","shape":"bridge","field":"lift","value":0}])))
    def test_source_validation(self):
        s=source("granny")
        self.assertEqual(len(validate(s)["surfaces"]),26)
        self.assertEqual(len(source("blank")["surfaces"]),0)
        broken=copy.deepcopy(s);broken["surfaces"][0]["parent"]=broken["surfaces"][0]["id"]
        with self.assertRaises(ValueError):validate(broken)
        with self.assertRaises(ValueError):edit(s,[{"surface":"nose","shape":next(x for x in s["surfaces"] if x["id"]=="nose")["shapes"][0]["id"],"field":"d","value":"M 20 20 <script>"}])
    def test_language_evaluate_reopen(self):
        with tempfile.TemporaryDirectory() as td:
            db=Path(td)/"object.sqlite3"
            def act(action,**fields):return lom.act({"action":action,**fields},db)
            original={"format":"lightek.studio","version":1,"title":"Granny art","show":"The Island That Dreamed","scene":"Look development","bpm":90,"duration":12,"actors":[],"shots":[{"id":"master","name":"Master","focal":50,"target":"both","start":0}],"lines":[]}
            p=act("import",document=original)["project"]
            from lom_procedure import MESSAGES
            program='workflow GrannyArt { let src = [LOM project: '+json.dumps({"project":p["id"],"commit":p["head"]})+']; let character = [src artistry: {"object":"granny","name":"Granny","preset":"granny"}]; let variant = [character artistry: {"object":"granny","name":"Granny","edits":[{"surface":"headwrap","field":"rotation","value":1.5}]}]; let output = [variant output: {"title":"Granny art study"}]; return output; }'
            preview=act("previewProgram",project=p["id"],revision=1,program=program,mode="new")
            result=act("applyProgram",project=p["id"],revision=1,program=program,mode="new",receipt=preview["receipt"])
            a=result["document"]["actors"][0]
            self.assertEqual(a["id"],"granny");self.assertEqual(len(a["chibiRig"]["parts"]),26)
            original_art=source("granny")
            variant=a["chibiRig"]["meta"]["artistry"]
            self.assertEqual(variant,edit(original_art,[{"surface":"headwrap","field":"rotation","value":1.5}]))
            self.assertEqual(set(next(x for x in a["chibiRig"]["parts"] if x["name"]=="mouth")["variants"]),{"smile","frown","open","rounded","teeth","pressed"})
            self.assertEqual(act("open",project=result["project"]["id"])["document"],result["document"])
            self.assertEqual(act("open",project=p["id"])["document"],original)
            qs=act("query",project=result["project"]["id"],type="Artistry.Surface")["objects"]
            self.assertEqual(len(qs),26)
            self.assertGreater(len(act("query",project=result["project"]["id"],type="Artistry.PaintPath",limit=500)["objects"]),150)
            self.assertTrue(any(any(x["relation"]=="attachesToSurface" for x in act("inspect",project=result["project"]["id"],object=q["id"])["relationships"]) for q in qs))
            with sqlite3.connect(db) as c:self.assertEqual(c.execute("PRAGMA integrity_check").fetchone()[0],"ok")
if __name__=="__main__":unittest.main(verbosity=2)
