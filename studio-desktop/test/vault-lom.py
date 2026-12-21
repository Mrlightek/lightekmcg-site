"""Verify the editable native cut and media deduplication in a real LOM database."""
from pathlib import Path
import sys, json, tempfile, hashlib, base64
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import lom

def verify(path,db):
    doc=json.loads(path.read_text());engine=lom.Engine(db)
    row=engine.action({"action":"import","document":doc})["project"]
    restored=engine.action({"action":"open","project":row["id"]})["document"]
    assert restored==doc
    offsets=[c["scene"]["musicSession"]["pictureOffset"] for c in restored["clips"]]
    assert offsets==[0,10,40,71,91,111,131,162]
    data=doc["clips"][0]["scene"]["musicSession"]["sources"][0]["data"]
    master=hashlib.sha256(base64.b64decode(data.split(",",1)[1])).hexdigest()
    with engine.connect() as sql:
        assert sql.execute("SELECT COUNT(*) FROM assets WHERE digest=?",(master,)).fetchone()[0]==1
        assert sql.execute("SELECT COUNT(*) FROM objects WHERE type='Production.MusicVideoDirection'").fetchone()[0]==8
        if doc["clips"][0]["scene"]["musicVideoDirection"]["version"]==2:
            for kind in ("Composition.ImagePlane","Rig.Character","VFX.PlaneDeformation","Camera.OpticalRig","Camera.FocusKey","VFX.LightCue","Music.TransientCue","Music.VocalHookCue"):
                assert sql.execute("SELECT COUNT(*) FROM objects WHERE type=?",(kind,)).fetchone()[0]>0,kind

    original=doc["clips"][0]["scene"]["motionGraphics"]["cards"][0]["planes"][0]["depth"]
    doc["clips"][0]["scene"]["motionGraphics"]["cards"][0]["planes"][0]["depth"]=.7
    # Copy/pin the original project, then verify changes and undo independently.
    updated=engine.action({"action":"commit","project":row["id"],"revision":row["revision"],"document":doc})["project"]
    assert updated["revision"]>row["revision"]
    undo=engine.action({"action":"undo","project":row["id"],"revision":updated["revision"]})
    assert undo["document"]["clips"][0]["scene"]["motionGraphics"]["cards"][0]["planes"][0]["depth"]==original
    redo=engine.action({"action":"redo","project":row["id"],"revision":undo["project"]["revision"]})
    assert redo["document"]==doc
    print("Eight editable direction objects; one SHA-256 master; save/reopen, edit, undo and redo verified.")
if __name__=='__main__':
    with tempfile.TemporaryDirectory() as d:verify(Path(sys.argv[1]),Path(d)/'objects.sqlite3')
