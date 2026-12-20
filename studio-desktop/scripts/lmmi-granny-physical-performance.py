"""Apply native performance nodes to an existing authored Studio stage.
Run with the local film runtime. A source .ltkstudio scene is required.
"""
import argparse,copy,json,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from film.human_author import build
import lom

def produce(d,folder):
    folder.mkdir(exist_ok=True,parents=True)
    o,c=build()
    previous=d["stage3d"]["objects"][0]
    blend,expr=previous["filmBlend"],previous["filmExpressions"]
    source,_=build(.65)
    clip=source["rig"]["clips"][0]
    motion={"format":"lightek.desktop.rig-motion","version":1,"name":"Quiet recognition · retargeted","channels":[]}
    for ch in clip["channels"]:
        ch=copy.deepcopy(ch);n=source["rig"]["nodes"][ch["node"]];ch["node"]=n["name"];ch["rest"]=n.get("translation",[0,0,0]);motion["channels"].append(ch)
    d["stage3d"]["objects"]=[o];atmo=d["filmScene"].pop("filmAtmosphere")
    e=lom.Engine(folder/"Granny-Recognition.sqlite3");rec=e.action({"action":"import","document":d})["project"]
    def j(v):return json.dumps(v,separators=(",",":"))
    program='workflow QuietRecognition {\n  let source = [LOM project: '+j({"project":rec["id"],"commit":rec["head"]})+'];\n  let stage = [source film: {"shot":"master"}];\n  let motion = [stage retarget: '+j({"object":o["id"],"motion":motion})+'];\n  let acting = [motion perform: '+j({"object":o["id"],"blend":blend,"expressions":expr,"cloth":c})+'];\n  let haze = [acting atmosphere: '+j({k:v for k,v in atmo.items() if k!="id"})+'];\n  let production = [haze output: {"title":"The Island That Dreamed — A Quiet Recognition"}];\n  return production;\n}'
    p=e.action({"action":"previewProgram","project":rec["id"],"revision":rec["revision"],"mode":"new","program":program})
    r=e.action({"action":"applyProgram","project":rec["id"],"revision":rec["revision"],"mode":"new","program":program,"receipt":p["receipt"]})
    (folder/"Granny-Recognition.ltkstudio").write_text(json.dumps(r["document"]))
    (folder/"Granny-Recognition.ltk").write_text(r["program"])
    (folder/"lom-receipt.json").write_text(json.dumps({"source":rec,"project":r["project"],"trace":r["trace"]},indent=2))
    return e,r["project"]

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("source",type=Path);p.add_argument("output",type=Path);a=p.parse_args()
    e,record=produce(json.loads(a.source.read_text()),a.output)
    print(json.dumps(record))
