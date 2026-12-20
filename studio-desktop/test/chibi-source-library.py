import json, tempfile, unittest, sys, os, base64
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import lom, lom_character_library as library, lom_resource_library as resources

class SourceLibrary(unittest.TestCase):
    def test_original_catalog_and_versioned_derivatives(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);db=root/"lom.sqlite3";engine=lom.Engine(db)
            cat=resources.act({"action":"characterCatalog"},root/"library",db)
            again=resources.act({"action":"characterCatalog"},root/"library",db)
            self.assertEqual(cat,again)
            source=json.loads((library.ROOT/library.SOURCE).read_text())
            records=[r for r in cat["resources"] if "prompt" in r["data"]]
            self.assertEqual(len(records),sum(len(v) for k,v in source.items() if not k.startswith("_")))
            for r in records:
                data=r["data"]
                self.assertEqual(data["prompt"],source[data["category"]][data["key"]])
                actual=engine.action({"action":"inspect","project":cat["project"]["id"],"object":r["lomSource"]["object"]})
                self.assertEqual(actual["version"],r["lomSource"]["version"])
            with self.assertRaises(ValueError):
                resources.act({"action":"characterRigTemplate","id":"chibi:character:original-sample"},root/"library",db)
            archive=os.environ.get("CHIBI_SOURCE_ZIP")
            if archive:
                imported=library.import_original(engine,{"archive":base64.b64encode(Path(archive).read_bytes()).decode()})["resource"]
                template=resources.act({"action":"characterRigTemplate","id":"chibi:character:original-sample"},root/"library",db)["resource"]
                self.assertEqual(template,imported)
                self.assertEqual(len(template["data"]["chibiRig"]["parts"]),8)
                self.assertTrue(template["data"]["reliefMesh"].startswith("data:application/octet-stream;base64,"))
                with engine.connect() as sql:
                    self.assertGreaterEqual(sql.execute("SELECT COUNT(*) FROM assets").fetchone()[0],13)
                self.assertEqual(len(resources.act({"action":"characterCatalog"},root/"library",db)["resources"]),len(records)+3)
                with self.assertRaises(ValueError):library.import_original(engine,{"archive":"not a ZIP"})
            selected=next(r for r in records if r["data"]["key"]=="natural_afro")
            pin={"id":selected["id"],"category":"hair","key":"natural_afro","prompt":selected["data"]["prompt"],"source":selected["lomSource"],"fidelity":"native-adaptation"}
            doc={"format":"lightek.studio","version":1,"title":"Test","duration":10,
                "actors":[{"name":"A","id":"a","chibiRig":{"meta":{"characterComposition":{"librarySelections":[pin]}}}}],"shots":[{"id":"s","target":"both","focal":35}],"lines":[]}
            row=engine.action({"action":"import","document":doc})["project"]
            with engine.connect() as sql:
                self.assertEqual(sql.execute("SELECT COUNT(*) FROM edges WHERE relation='derivedFrom' AND target=?",(selected["lomSource"]["object"],)).fetchone()[0],1)
                self.assertEqual(sql.execute("SELECT COUNT(*) FROM objects WHERE project=? AND type='Library.SourceSelection'",(row["id"],)).fetchone()[0],1)
            self.assertEqual(engine.action({"action":"open","project":row["id"]})["document"],doc)
            # A portable file can still open in an entirely new database.
            other=lom.Engine(root/"clean.sqlite3");r=other.action({"action":"import","document":doc})["project"]
            self.assertEqual(other.action({"action":"open","project":r["id"]})["document"],doc)
            recipe=resources.act({"action":"put","name":"Test CPU recipe","kind":"recipe","data":{"options":{"seed":31057,"hair":"natural_afro"},"sources":[pin]}},root/"library",db)
            self.assertEqual(recipe["resource"]["data"]["options"]["hair"],"natural_afro")
if __name__=="__main__":unittest.main()
