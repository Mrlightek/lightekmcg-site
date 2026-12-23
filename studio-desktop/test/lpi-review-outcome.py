"""Run every non-Cycles, non-realtime recipe through actual local review media.

The producer of the selected dialogue take is LMMI, not a fabricated receipt.
Full host-rendered recipes remain the separate native film acceptance suite.
"""
from pathlib import Path
import base64
import io
import json
import math
import runpy
import sys
import tempfile
import wave

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import lom_lpi as lpi
from film.lpi_audio import synthesize_dialogue
from film.lpi_review import execute

suite=runpy.run_path(str(ROOT/"test/lpi-recipes.py"))

def check():
    source=suite["source"]()
    brief=source["portraitBrief"]
    take=synthesize_dialogue(source,round(source["duration"]*24))
    pcm=base64.b64decode(take["pcm"],validate=True)
    assert len(pcm)>2 and any(pcm)
    seconds=len(pcm)/2/take["rate"]
    audio=io.BytesIO()
    with wave.open(audio,"wb") as f:
        f.setparams((1,2,take["rate"],0,"NONE",""))
        f.writeframes(pcm)
    source["duration"]=max(1,math.ceil((.12+seconds)*24)/24)
    source["lines"]=[dict(id="voice",actor="granny",text=brief["text"],start=.12,active="take",takes=[
        dict(id="take",duration=seconds,audio="data:audio/wav;base64,"+base64.b64encode(audio.getvalue()).decode())])]
    verified=[]
    with tempfile.TemporaryDirectory() as tmp:
        folder=Path(tmp)
        portrait=folder/"source.ltkstudio"
        portrait.write_text(json.dumps(source))
        for key,recipe in lpi.REC.items():
            ops={s["capability"][8:] for s in recipe["stages"]}
            if "render.cycles_host" in ops or ("render.realtime_preview" in ops and "composite.multiplane" not in ops):
                continue
            doc=suite["example"](recipe,portrait)
            before=lpi.digest(doc)
            assert not lpi.source_plan(doc,recipe)["blockers"],(key,lpi.source_plan(doc,recipe)["blockers"])
            out=folder/key
            out.mkdir()
            receipt=execute(doc,out,dict(registry=lpi.SHA,lpiRecipe=key,master=False))["recipeReview"]
            artifact=out/receipt["output"]["file"]
            assert artifact.stat().st_size==receipt["output"]["bytes"]>0
            assert lpi.digest(doc)==before and receipt["source"]==before
            assert len(receipt["stages"])==len(recipe["stages"]) and not receipt["finalApproved"]
            assert all(stage["state"]=="reviewEvidence" or stage["operation"] in {
                "review.human","rights.lineage","dialogue.script_authorize","dialogue.dialect_review","publish.release"
            } for stage in receipt["stages"]),receipt["pending"]
            verified.append(key)
            print(key,"decoded",artifact.suffix,flush=True)
    assert len(verified)==17,verified
    print("17 actual review recipes rendered and verified; artistic and rights gates remain separate.")

if __name__=="__main__":
    check()
