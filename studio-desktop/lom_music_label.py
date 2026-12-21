"""Existing music-label calls backed by LOM objects and SHA-256 media."""
import base64
import uuid
import lom
import music_label_library as legacy

def identifier(key):
    return str(uuid.uuid5(uuid.NAMESPACE_URL,"lightek:label:"+key))

def document(master,data):
    return {"format":"lightek.music-label","version":1,"title":master["title"],"master":master,"data":data}

def seed(engine,db):
    # Migration is idempotent per source recording. Original files and
    # repository masters remain untouched and continue to be valid backups.
    for master in legacy.act({"action":"list"})["masters"]:
        ident=identifier(master["id"])
        if not db.execute("SELECT 1 FROM projects WHERE id=?",(ident,)).fetchone():
            loaded=legacy.act({"action":"get","id":master["id"]})
            engine.create(db,document(loaded["master"],loaded["data"]),"Import verified label recording",ident=ident)

def act(request,path=None):
    lom.require(type(request) is dict,"Invalid label request.")
    engine=lom.Engine(path)
    action=request.get("action")
    lom.require(action in ("list","get","save","performance","savePerformance","printPerformance","lookStudy"),"Unknown music label operation.")
    if action=='printPerformance':
        import tempfile
        from pathlib import Path
        from film.perform_song import render
        snapshot=act(dict(action='performance',id=request.get('id')),path)
        lom.require(request.get('revision')==snapshot['revision'],'Reload before rendering')
        with tempfile.TemporaryDirectory() as folder:
            out=Path(folder)/'performance.mp4'
            review=render(snapshot['film'],out)
            return dict(review=review,movie=base64.b64encode(out.read_bytes()).decode('ascii'),revision=snapshot['revision'])
    with engine.connect(True) as db:
        seed(engine,db)
        if action in ("performance","savePerformance","printPerformance","lookStudy"):
            import lom_stage_song
            lom.require(request.get('id')=='bundled-empire-grace','Unknown label performance')
            return lom_stage_song.session(engine,db,identifier('empire-stage'),identifier(request['id']),request)
        if action=="save":
            master,raw=legacy.prepare_recording(request)
            data="data:"+master["mime"]+";base64,"+base64.b64encode(raw).decode("ascii")
            ident=identifier(master["id"])
            doc=document(master,data)
            if db.execute("SELECT 1 FROM projects WHERE id=?",(ident,)).fetchone():
                engine.save(db,engine.project(db,ident),doc,"Update local label recording")
            else:engine.create(db,doc,"Save local label recording",ident=ident)
            return {"master":master}
        if action=="get":
            key=request.get("id")
            lom.require(type(key) is str and len(key)<=80,"Invalid label master ID.")
            row=engine.project(db,identifier(key))
            d=engine.materialize(db,row)
            return {"master":d["master"],"data":d["data"]}
        masters=[]
        for record in db.execute("SELECT * FROM projects WHERE kind='Music.Label'"):
            row=dict(record)
            body=db.execute("""SELECT v.body FROM members m JOIN versions v ON v.id=m.version
                WHERE m.commit_id=? AND m.object_id=?""",(row["head"],row["root"])).fetchone()[0]
            import json
            master_id=json.loads(body)["master"][1]
            masters.append(engine.materialize(db,row,object_id=master_id))
        return {"masters":sorted(masters,key=lambda x:x["title"].casefold())}
