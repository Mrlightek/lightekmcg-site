"""Output-driven rejection before job allocation, plus real mux duration evidence."""
from pathlib import Path
import json, sys, runpy, subprocess, tempfile
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import lom_lpi as lpi
import film_jobs
from film.lpi_inputs import review_renderer,runtime_modules,portrait_renderer

art=(ROOT/"examples/Granny-Artistry.ltkcharacter").read_text()
def recipe(name):return lpi.REC["lpi.recipe."+name]
def blocked(name,doc,expected):
    blockers=lpi.source_plan(doc,recipe(name))["blockers"]
    assert any(expected.lower() in item.lower() for item in blockers),(name,blockers)
    with patch.object(film_jobs,"direct",side_effect=AssertionError("worker allocated")) as direct:
        try:lpi.run_recipe({"doc":doc},recipe(name)["id"])
        except ValueError as error:assert expected.lower() in str(error).lower(),str(error)
        else:raise AssertionError("Missing source accepted")
        direct.assert_not_called()

doc=dict(title="Outcome",duration=1,shots=[dict(id="s",name="One",start=0,focal=35)],lines=[])
blocked("vector_illustration",dict(doc,artistrySource="not a character"),"Artistry")
assert not lpi.source_plan(dict(doc,artistrySource=art),recipe("vector_illustration"))["blockers"]
blocked("interactive_scene",doc,"two")
blocked("editorial_master",doc,"plate")
blocked("procedural_motion",dict(doc,filmScene=dict(stageBinding=True),stage3d=dict(objects=[])),"garment")
blocked("character_performance",dict(doc,filmScene=dict(stageBinding=True),stage3d=dict(objects=[])),"dialogue")
blocked("dialogue",doc,"brief")
blocked("score_spatial",dict(doc,scoreNotes=[999],bpm=120),"note")
blocked("traditional_2d",dict(doc,artistrySource=art,shots=[dict(doc["shots"][0],start=.5)]),"first shot")
stage=runpy.run_path(str(ROOT/"test/film-direction.py"))["fixture"]()
product=recipe("product_3d")
assert not lpi.source_plan(stage,product)["blockers"]
assert review_renderer(stage)=="cycles"
assert review_renderer(dict(stage,filmScene=dict(stage["filmScene"],renderer="cycles")))=="cycles"
hosted=dict(stage,filmScene=dict(stage["filmScene"],renderer="cycles-host"))
assert review_renderer(hosted)=="cycles-core"
cap=lpi.CAP["lpi.cap.render.cycles_host"]
assert lpi.stage_providers(cap,product,stage)==["lpi.lib.cycles_standalone"]
assert lpi.stage_providers(cap,product,hosted)==["lpi.lib.cycles"]
with patch.object(lpi,"latest",return_value={"Cycles":{"outcome":"pass"}}):
    states=lpi.readiness(None,product,stage)
    render=next(s for s in states.values() if s["providers"]==["Cycles Standalone"])
    assert render["status"]=="probeRequired" and render["adapter"]=="film.standaloneFrame"
    states=lpi.readiness(None,product,hosted)
    render=next(s for s in states.values() if s["providers"]==["Cycles"])
    assert render["status"]=="providerProbed"
bad=dict(stage,stage3d=dict(objects=[]))
blocked("product_3d",bad,"3D stage")
unsupported=dict(stage,filmScene=dict(stage["filmScene"],filmObjects=[dict(stage["filmScene"]["filmObjects"][0],shape="sphere")]))
blocked("product_3d",unsupported,"Cycles stage")
ops={"render.cycles_host","light.reference_check"}
assert {"MaterialX","OpenImageIO","OpenEXR","mitsuba","opentimelineio","PyOpenColorIO"}<=set(runtime_modules(ops,{"container":"png"},False))
# Simulate a provider test reporting unavailable, and verify the worker would receive the chosen renderer.
for source,provider in ((stage,"cycles"),(hosted,"cycles-core")):
    def fail(cmd,**kwargs):
        assert json.loads(cmd[-1])["renderer"]==provider
        raise subprocess.CalledProcessError(1,cmd,stderr="RuntimeError: selected provider absent")
    with patch.object(lpi.shutil,"which",return_value="/trusted/bin/tool"),patch.object(lpi.subprocess,"run",side_effect=fail),patch.object(film_jobs,"direct",side_effect=AssertionError("worker allocated")) as direct:
        try:lpi.run_recipe({"doc":source},product["id"])
        except ValueError as exc:assert "selected provider absent" in str(exc)
        else:raise AssertionError("Missing provider accepted")
        direct.assert_not_called()
import lom_lbi
from film.portrait_landmarks import from_bytes
from film import human_author
portrait=json.loads((ROOT/"examples/Granny-Veranda.ltkstudio").read_text())
portrait["artistrySource"]=art
portrait["portraitBrief"]["artistry"]=from_bytes(art.encode())
assert portrait_renderer(portrait)=="cycles"
for choice in ("cycles","cycles-core","cycles-host"):
    portrait["portraitBrief"]["renderer"]=choice
    expected="cycles-core" if choice=="cycles-host" else choice
    assert portrait_renderer(portrait)==expected
    lom_lbi.context_for_document(portrait)
    with patch.object(lpi,"plan",return_value={"recipe":"lpi.recipe.granny_2_5d_to_3d","hardware":{"freeMiB":7000,"ceilingMiB":4000}}),patch.object(lpi,"check_recipe_runtime",side_effect=ValueError("selected renderer absent")) as runtime,patch.object(lom_lbi,"direct",side_effect=AssertionError("voice synthesis should not start")) as voice,patch.object(film_jobs,"direct",side_effect=AssertionError("worker allocated")) as worker:
        try:lpi.portrait_job({"doc":portrait},False)
        except ValueError as exc:assert "selected renderer absent" in str(exc)
        else:raise AssertionError("Missing portrait renderer accepted")
        assert runtime.call_args.kwargs["selected_renderer"]==expected
        voice.assert_not_called();worker.assert_not_called()
portrait["portraitBrief"]["renderer"]="external"
try:lom_lbi.context_for_document(portrait)
except ValueError:pass
else:raise AssertionError("Unknown portrait renderer accepted")
with tempfile.TemporaryDirectory() as tmp,patch.object(human_author,"ROOT",Path(tmp)),patch.object(human_author,"DATA",Path(tmp)):
    try:human_author.verify_sources()
    except ValueError as exc:assert "human.obj" in str(exc) and "default.mhskel.gz" in str(exc)
    else:raise AssertionError("Missing anatomy library accepted")
print("LPI authoring requirements rejected incomplete sources before film job allocation.")
