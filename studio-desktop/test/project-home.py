"""Exercise project creation, navigation and persistent recents through Studio."""

import os
from pathlib import Path
import subprocess
import sys
import tempfile

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import json
import lom

with (
    tempfile.TemporaryDirectory(dir=os.getenv("LPI_TEST_SCRATCH")) as tmp,
    sync_playwright() as pw,
):
    db = Path(tmp) / "lom.db"
    engine = lom.Engine(db)
    doc = json.loads((ROOT / "examples/Granny-Veranda.ltkstudio").read_text())

    server = subprocess.Popen(
        [sys.executable, "studio.py", "--no-browser"],
        cwd=ROOT,
        stdout=subprocess.PIPE,
        env=dict(os.environ, HOME=tmp, LIGHTEK_OBJECT_DB=str(db)),
    )
    try:
        browser = pw.chromium.launch(
            executable_path=os.environ.get("CHROMIUM"), headless=True
        )
        page = browser.new_page()
        page.on(
            "response",
            lambda r: print(r.text()[:400], flush=True) if r.status == 400 else None,
        )
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.set_default_timeout(14000)
        page.goto(server.stdout.readline().decode().strip())
        page.get_by_role("button", name="New Project", exact=True).wait_for()
        page.get_by_text(
            "Your recent projects will appear here.", exact=True
        ).wait_for()
        engine.action(dict(action="import", document=doc))
        page.reload()
        root = page.locator("#creative-workspace")

        def click(name):
            root.get_by_role("button", name=name, exact=True).click()

        root.locator("[data-creative=resume-project]").first.wait_for()
        assert root.locator('[data-creative="resume-project"]').count() == 1
        click("New Project")
        assert root.locator(".starter-workflows button").count() == 8
        click("Back to Projects")
        click("New Project")
        click("Film & Television")
        root.locator(".film-route").wait_for()

        root.locator('[data-format="Start from Scratch"]').wait_for()
        assert root.locator("[data-format]").count() == 9
        gallery = root.locator(".film-gallery")
        gallery.locator("[data-ready=true]").nth(7).wait_for()
        assert gallery.evaluate("""g => {
          const frames = [...g.querySelectorAll('canvas')].map(c=>c.toDataURL());
          return new Set(frames).size === 8 && frames.every(f=>f.length>5000);
        }""")
        page.set_viewport_size({"width": 1024, "height": 640})
        assert root.locator(".production-form").evaluate(
            "(f)=>f.scrollWidth<=f.clientWidth"
        )
        assert root.get_by_role("button",name="Next",exact=True).is_disabled()
        root.locator('[data-format="Feature Film"]').click()
        click("Next")
        assert root.locator('[name=seasons]').is_visible()
        root.locator('[name=seasons]').fill('3')
        assert root.locator('[name=episodes]').is_visible()
        root.locator('[name=episodes]').fill('6')
        root.locator('[name=genre]').select_option("__custom")
        root.locator("[data-other=genre]").fill("Mystery drama")
        click("← Formats")
        root.locator('[data-format="Start from Scratch"]').click()
        assert not root.locator(".film-assistant").is_visible()
        assert not root.locator('button[value="save"]').is_visible()
        click("Next")
        assert root.locator(".film-gallery").is_hidden()
        assert root.locator('[name=seasons]').input_value()=="3"
        assert root.locator('[name=episodes]').input_value()=="6"
        assert root.locator(".brief input[type=number]").count()==0
        assert root.get_by_label("Project name").evaluate("(el)=>el===document.activeElement")
        root.get_by_label("Project name").fill("First Feature")
        click("Create Project")
        rail = root.locator('nav[aria-label="Film & Television"]')
        rail.wait_for()

        for name in [
            "Create",
            "Write",
            "Design",
            "Direct",
            "Edit",
            "Review",
            "Deliver",
        ]:
            rail.get_by_text(name, exact=True).click()
            root.get_by_role("heading", name=name, exact=True, level=1).wait_for()
        click("New production")
        click("Back to Projects")
        root.get_by_text("First Feature", exact=True).click()
        rail.wait_for()
        page.reload()
        root.get_by_text("First Feature", exact=True).wait_for()
        assert root.locator('[data-creative="resume-project"]').count() == 2
        click("New Project")
        click("Start from scratch")
        root.get_by_label("Project name").fill("Empty Studio")
        click("Create blank project")
        root.wait_for(state="hidden")
        page.reload()
        root.get_by_text("Empty Studio", exact=True).wait_for()
        root.get_by_text("First Feature", exact=True).click()
        rail.wait_for()
        page.reload()
        root.get_by_text("First Feature", exact=True).wait_for()
        assert (
            root.locator('[data-creative="resume-project"]')
            .first.locator("strong")
            .inner_text()
            == "First Feature"
        )
        assert root.locator('[data-creative="resume-project"]').count() == 3
        click("New Project")
        click("Music & Audio")
        root.get_by_text("Back to workflows", exact=True).wait_for()
        assert not root.locator(".film-route").count()
        click("Back to workflows")
        click("Film & Television")
        click("Browse production packs")
        click("Use Harbour Light")
        click("Next")
        click("Create Project")
        rail.wait_for()
        page.reload()
        root.get_by_text("Harbour Light", exact=True).first.click()
        rail.wait_for()
        # Exercise the local Nevaeh setup without requiring a running model.
        report = Path(tmp) / ".lightek-studio/film-managed/last-attempt.json"
        report.parent.mkdir(parents=True, exist_ok=True)
        report.write_text(
            json.dumps(
                {
                    "repairs": [{"error":"Test SDK diagnostic"}],
                    "engines": {
                        "Cycles": {"verified": True},
                        "Cycles Standalone": {"verified": False},
                    }
                }
            )
        )
        rail.get_by_text("Create", exact=True).click()
        form = root.locator(".production-form")

        def field(name):
            return form.locator('[name="' + name + '"]')

        field("mode").wait_for()
        form.get_by_text("Repair details",exact=True).click()
        assert "Test SDK diagnostic" in form.locator("[data-health]").inner_text()
        assert field("mode").input_value() == "Assisted"
        field("language").select_option("Trinidadian English Creole")
        field("duration").fill("00:00:00")
        assert not field("duration").evaluate("x=>x.checkValidity()")
        field("duration").fill("00:03:15")
        assert field("seconds").input_value()=="195"
        click("← Formats")
        click("Next")
        assert field("language").input_value()=="Trinidadian English Creole"
        for width,height in [(1440,900),(1024,640)]:
            page.set_viewport_size({"width":width,"height":height})
            for key,limit in {"title":320,"vision":320,"genre":180,"language":180,"episodes":76,"seasons":76,"duration":115}.items():
                assert field(key).bounding_box()["width"] <= limit, key
            assert form.evaluate("el=>el.scrollWidth<=el.clientWidth")
        field("mode").select_option("Manual")
        field("vision").fill(
            "An animated series set in Tobago, ten episodes, 22 minutes of fantasy in cinematic parallax. UHD 4K."
        )
        assert field("episodes").input_value() == "8"
        field("mode").select_option("Assisted")
        form.locator('[data-change="genre"]').uncheck()
        click("Apply recommendations")
        assert field("genre").input_value() == ""
        assert field("episodes").input_value() == "10"
        assert field("seconds").input_value() == "195"
        assert field("style").input_value() == "Cinematic parallax"
        field("genre").select_option("Folklore")
        field("mode").select_option("Autonomous")
        field("vision").fill(
            "A fantasy series for children, spoken in English. Vertical 4K. Use Granny from my character library.\nCreate human Sora: silver curls, green eyes, body.height=1.77\nCreate robot Ion: angular utility #395534 #e4aa44"
        )
        assert field("audience").input_value() == "Children"
        assert field("genre").input_value() == "Folklore"
        click("Undo automatic changes")
        assert field("audience").input_value() == ""
        click("Look & Cast")
        form.locator("[data-offers] button").first.wait_for()
        assert not form.locator("[data-shelf]").get_by_text("Granny",exact=True).count()
        field("mode").select_option("Manual")
        assert not form.locator("[data-offers] button").count()
        click("Delivery")
        field("mode").select_option("Autonomous")
        form.locator("[data-choices=frame] button",has_text="portrait").click()
        assert "9:16" in form.locator(".delivery-frame").inner_text()
        form.locator("[data-choices=frame] button",has_text="landscape").click()
        assert "16:9" in form.locator(".delivery-frame").inner_text()
        choice=form.locator("[data-choices=resolution] button").last
        choice.click()
        assert field("resolution").input_value()==choice.get_attribute("value")
        click("Script")
        field("file").set_input_files(
            {
                "name": "pilot.fountain",
                "mimeType": "text/plain",
                "buffer": b"EXT. BEACH - DAWN\n\nGRANNY\nWelcome home.\n",
            }
        )
        form.get_by_text("Imported into draft.").wait_for()
        assert "GRANNY" in form.locator("[data-breakdown]").inner_text()
        click("Look & Cast")
        form.locator("[data-shelf]").get_by_text("Granny",exact=True).wait_for(timeout=150000)
        assert form.locator("[data-field=role]").input_value()=="Supporting"
        if os.getenv("LS_TEST_NATIVE")=="1":
            form.locator("[data-shelf]").get_by_text("Ion",exact=True).wait_for()
            form.locator("[data-shelf]").get_by_text("Granny",exact=True).click()
            click("Audition")
            click("Speak")
            form.locator("[data-message]").filter(has_text=" s").wait_for(timeout=60000)
            click("Keep take")
            click("Identity")
            click("Adapt to 3D")
            form.locator("[data-report]").filter(has_text="Unsaved study").wait_for(timeout=900000)
            click("Asset Studio")
            workspace=form.locator("[data-assets]")
            workspace.get_by_role("button",name="Nevaeh",exact=True).click(timeout=60000)
            workspace.get_by_role("button",name="Detail anatomy",exact=False).click()
            workspace.get_by_text("Study updated.",exact=False).wait_for(timeout=120000)
            workspace.get_by_role("button",name="Nevaeh",exact=True).click()
            workspace.get_by_role("button",name="Fit facial volumes",exact=False).click()
            workspace.get_by_text("Study updated.",exact=False).wait_for(timeout=120000)
            workspace.get_by_role("button",name="Nevaeh",exact=True).click()
            workspace.get_by_role("button",name="Build eyes, teeth and tissue",exact=False).click()
            workspace.get_by_text("Study updated.",exact=False).wait_for(timeout=120000)
            workspace.get_by_role("button",name="Nevaeh",exact=True).click()
            workspace.get_by_role("button",name="Fit corneas and tissue volume",exact=False).click()
            workspace.get_by_text("Study updated.",exact=False).wait_for(timeout=120000)
            click("Identity")
            click("Save editable 3D study")
            form.locator("[data-report]").filter(has_text="pending").wait_for(timeout=180000)
            click("Needs revision")
            click("Wipe")
            assert form.locator("[data-field=wipe]").is_visible()
            click("3D study")
            form.locator("[data-field=orbit]").press("ArrowRight")
            form.locator("[data-badge]").filter(has_text="3D VIEWPORT").wait_for(timeout=25000)
            click("Original")
            click("Direction")
            def medium(name, count):
                form.locator(f'[data-choices=medium] button[value="{name}"]').click()
                cards=form.locator("[data-choices=style] canvas")
                assert cards.count()==count,(name,cards.count())
                assert len(set(cards.evaluate_all("cs => cs.map(c=>c.toDataURL())")))==count
            medium("3D",4)
            medium("Live Action",0)
            form.locator("[data-plate] input[type=file]").set_input_files(dict(name="plate.png",mimeType="image/png",buffer=page.locator("[data-workshop] canvas").first.screenshot()))
            form.locator("[data-choices=style] canvas").first.wait_for()
            medium("Live Action",3)
            medium("Hybrid",1)
            medium("2D",4)
            medium("2.5D",3)
        form.get_by_text("Compare lighting and camera looks").click()
        form.locator("[data-look=blue_hour]").click()
        form.locator('[data-task=Create]').click()
        form.get_by_text("Freehand character",exact=True).click()
        form.locator('[data-field=name]').fill("Kite")
        area=form.locator("[data-sketch] canvas")
        area.scroll_into_view_if_needed()
        box=area.bounding_box()
        page.mouse.move(box["x"]+90,box["y"]+90)
        page.mouse.down()
        page.mouse.move(box["x"]+150,box["y"]+30)
        page.mouse.move(box["x"]+230,box["y"]+100)
        page.mouse.move(box["x"]+160,box["y"]+180)
        page.mouse.up()
        click("Add drawing")
        form.locator("[data-shelf]").get_by_text("Kite",exact=True).wait_for()
        form.locator('[data-task=Create]').click()
        form.locator('[data-field=name]').fill("Kite sculpture")
        form.get_by_text("3D from a silhouette",exact=True).click()
        click("Build volume")
        form.locator("[data-shelf]").get_by_text("Kite sculpture",exact=True).wait_for()
        click("Save editable 3D study")
        form.locator("[data-report]").filter(has_text="pending").wait_for()
        if os.getenv("LS_TEST_NATIVE")=="1":
            form.locator('[data-task=Create]').click()
            form.locator('[data-field=name]').fill("Nia")
            form.locator('[data-field=description]').fill("A 74-year-old woman with green eyes and a teal headwrap part.nose=broad part.eye_l=hooded")
            click("Interpret description")
            from artistry.render import compile_character
            import base64
            original=json.loads((ROOT/"examples/Granny-Artistry.ltkcharacter").read_text())
            plate=base64.b64decode(compile_character(original)["art"].split(",")[1])
            local_photo=os.getenv("LS_TEST_AUTO_PHOTO")=="1"
            if local_photo:
                from io import BytesIO
                from PIL import Image,ImageDraw
                # Exercise the local fallback when the host cannot supply points.
                page.route("**/portrait/trace",lambda route: route.fulfill(json={"trace":None}),times=1)
                fixture=Image.new("RGB",(256,256),"#dddddd")
                pen=ImageDraw.Draw(fixture)
                pen.ellipse((65,20,221,218),fill="#945730")
                for x in (111,175):
                    pen.ellipse((x-11,89,x+11,101),fill="white")
                    pen.ellipse((x-5,89,x+5,101),fill="black")
                pen.line((125,161,161,161),fill="#432010",width=3)
                buf=BytesIO()
                fixture.save(buf,"PNG")
                plate=buf.getvalue()
            form.locator("[data-field=refFile]").set_input_files(dict(name="granny.png",mimeType="image/png",buffer=plate))
            form.locator("[data-guide]").filter(has_text="fit this portrait" if local_photo else "fitted").wait_for()
            assert form.locator("[data-fit-image] i").count()==(0 if local_photo else 8)
            gray=os.getenv("LS_TEST_NEUTRAL")=="1"
            relief=os.getenv("LS_TEST_RELIEF")
            form.locator("[data-field=relief]" if relief else "[data-field=gray]" if gray else "[data-field=bust]").check()
            if relief:
                form.locator("[data-field=treatment]").select_option(relief)
            click("Preview 2.5D" if relief else "Preview 3D")
            form.locator("[data-badge]").filter(has_text="DRAFT").wait_for(timeout=180000)
            assert not form.locator("[data-shelf]").get_by_text("Nia",exact=True).count()
            click("Create 2.5D character" if relief else "Create 3D human")
            form.locator("[data-shelf]").get_by_text("Nia",exact=True).wait_for(timeout=180000)
            click("Save editable 3D study")
            form.locator("[data-report]").filter(has_text="pending").wait_for(timeout=60000)

        form.locator('[data-task=Create]').click()
        form.get_by_text("Mechanical character",exact=True).click()
        form.locator('[data-field=name]').fill("Beacon")
        click("Build mechanical character")
        form.locator("[data-shelf]").get_by_text("Beacon",exact=True).wait_for()
        form.locator('[data-task=Create]').click()
        form.locator('[data-field=name]').fill("Imani")
        form.locator('[data-field=description]').fill("A 38-year-old woman in teal, part.jaw=round face.iris=#68401e")
        click("Interpret description")
        click("Add rigged human")
        form.locator("[data-shelf]").get_by_text("Imani",exact=True).wait_for(timeout=30000)
        form.locator("[data-field=role]").select_option("Lead")
        assert form.locator("[data-shelf] button").count() >= 9
        if os.getenv("LS_TEST_STANDARD")=="1":
            form.locator('[data-task="My cast"]').click()
            click("Cast Shelly")
            form.locator("[data-shelf]").get_by_text("Shelly",exact=True).wait_for(timeout=30000)
            form.locator('[data-task=Identity]').click()
            form.locator("[data-standard] summary").click()
            click("Compare with Shelly")
            form.locator("[data-badge]").filter(has_text="QUALITY REVIEW").wait_for()
            form.locator('[data-check="0"]').check()
            click("Adapt to 3D")
            form.get_by_text("Layered 3D study",exact=False).wait_for(timeout=40000)
            click("Save editable 3D study")
            form.locator("[data-report]").filter(has_text="pending").wait_for(timeout=40000)
            form.locator('[data-task="My cast"]').click()
            form.locator("[data-shelf]").get_by_text("Imani",exact=True).click()
        click("Find Granny in the library")
        form.locator("[data-results] button").first.click()
        form.get_by_text("Portrait reference linked.", exact=False).wait_for()
        field("search").fill("Mara")
        click("Search library")
        form.get_by_role("button", name="Add Mara", exact=False).first.click()
        form.get_by_text("Added to draft.").wait_for()
        click("Save Draft")
        form.locator("footer [role=status]").filter(has_text="Working…").wait_for(state="hidden",timeout=90000)
        rail.wait_for()
        form.get_by_text("Cycles Standalone", exact=False).first.wait_for()
        assert field("mode").input_value() == "Autonomous"
        assert "Welcome home" in field("script").input_value()
        record = engine.action(dict(action="recentProjects"))["projects"][0]
        saved = engine.action(dict(action="open", project=record["id"]))["document"]
        if os.getenv("LS_TEST_STANDARD")=="1":
            standard=next(a for a in saved["actors"] if a["name"]=="Shelly")
            assert len(standard["layers"])==15 and standard["layerMode"]=="depth"
            assert standard["castIdentity"]["finishReview"]==dict(standard="shelly/1",checks=[0])
            assert standard["modelGuide"]["sourceSize"]==[1086,1448]
            model=engine.action(dict(action="open",project=standard["castStudy"]["project"]))["document"]
            rig=model["stage3d"]["objects"][0]["rig"]
            assert len(rig["nodes"])==len(rig["parts"])==len(rig["materials"])==15
            assert {p["name"] for p in rig["parts"]}==set(standard["layers"])
            assert sum(len(p["indices"]) for p in rig["parts"])<=180000
            assert page.evaluate("""async rig=>{
                const {poseRig}=await import('/stage3d-assets.mjs');
                return poseRig(rig,-1,0).every(p=>p.positions.every(Number.isFinite));
            }""",rig)
        granny=next(a for a in saved["actors"] if a["name"]=="Granny")
        imani=next(a for a in saved["actors"] if a["name"]=="Imani")
        assert next(a for a in saved["actors"] if a["name"]=="Kite")["castIdentity"]["sketch"]["shapes"]
        assert len(saved["actors"])>8 and any(a["name"]=="Beacon" for a in saved["actors"])
        model=next(a for a in saved["actors"] if a["name"]=="Kite sculpture")
        volume=engine.action(dict(action="open",project=model["castStudy"]["project"]))["document"]["stage3d"]["objects"][0]["rig"]
        part=volume["parts"][0]
        depth=[v[2] for v in part["points"]]
        assert min(depth)<0<max(depth) and volume["clips"][0]["channels"]
        assert len(volume["nodes"])==19 and all(abs(sum(w)-1)<1e-6 for w in part["weights"])
        assert page.evaluate("""async rig=>{
            const {poseRig}=await import('/stage3d-assets.mjs');
            const a=poseRig(rig,0,0)[0].positions,b=poseRig(rig,0,1)[0].positions;
            return b.every(Number.isFinite)&&a.some((v,i)=>Math.abs(v-b[i])>.0001);
        }""",volume)
        assert imani["castIdentity"]["role"]=="Lead"
        assert next(a for a in saved["actors"] if a["name"]=="Ion")["layers"]
        assert next(a for a in saved["actors"] if a["name"]=="Sora")["chibiRig"]
        graph=imani["chibiRig"]["meta"]["characterComposition"]
        assert next(n for n in graph["nodes"] if n["id"]=="face")["params"]["age"]==38
        face=next(n for n in graph["nodes"] if n["id"]=="face")["params"]
        assert face["parts"]["jaw"]=="round" and face["iris"]=="#68401e"
        assert granny["chibiRig"]["meta"]["artistry"]["surfaces"]
        if os.getenv("LS_TEST_NATIVE")=="1":
            nia=next(a for a in saved["actors"] if a["name"]=="Nia")
            assert nia["castIdentity"]["reference"].startswith("data:image/")
            design=engine.action(dict(action="open",project=nia["castStudy"]["project"]))["document"]
            assert design["referenceFit"]["mode"]==("portrait-relief" if relief else "neutral-head" if gray else "portrait-bust")
            assert design["reconstruction"]["surfaces"]==(2 if relief else 6 if gray else 4)
            if relief: assert design["referenceFit"]["look"]==relief
            points=nia["castIdentity"]["fit"]["points"]
            if local_photo:
                assert design["referenceFit"]["method"]=="local-photo/1"
                assert len(points)==8 and design["referenceFit"]["points"]==points
            elif not gray:
                assert abs(points[0][0]-.47)<.02 and abs(points[1][0]-.65)<.02
                assert all(abs(y-.24)<.03 for _,y in points[:2])
                ratio=abs(points[4][0]-points[5][0])/abs(points[0][0]-points[1][0])
                assert design["referenceFit"]["values"]["jaw"]==min(1.15,max(.85,round(ratio/1.72,2)))
            if gray:
                report=design["neutralCorrection"]
                assert {"malarPad","masseterBulk","tissueDescent","padBalance"} <= report["controls"].keys()
                assert {"upperLip","lowerLip","eyeLFold","eyeRFold"} <= report["controls"].keys()
                assert report["provider"]=="Mitsuba" and report["review"]=="required"
                assert report["trials"]>24 and report["loss"]<=report["history"][0]+1e-6
                assert "referenceImage" not in design
                assert design["reconstruction"]["schema"]=="neutral-head/1"
                assert nia["castIdentity"]["reference"] not in json.dumps(design)
            else:
                assert design["referenceImage"]==nia["castIdentity"]["reference"]
                assert design["reconstruction"]["schema"]==("portrait-relief/1" if relief else "portrait-volume/1")
            assert "castDesign" not in design
            graph=nia["chibiRig"]["meta"]["characterComposition"]
            params=next(n for n in graph["nodes"] if n["id"]=="face")["params"]
            assert params["parts"]["nose"]=="broad" and params["parts"]["eye_l"]=="hooded"
            assert params["iris"]=="#487255"
            performer=design["stage3d"]["objects"][0]
            if gray:
                rig=performer["rig"]
                assert all("uv" not in p for p in rig["parts"])
                assert not any("baseMap" in m for m in rig["materials"])
                assert page.evaluate("""async rig=>{
                    const {poseRig}=await import('/stage3d-assets.mjs');
                    return poseRig(rig,-1,0).every(p=>p.positions.every(Number.isFinite));
                }""",rig)
            else:
                face_mesh=next(p for p in performer["rig"]["parts"] if p["name"]=="Reference surface")
                assert face_mesh["morphs"] and face_mesh["weights"]
                assert page.evaluate("""async rig=>{
                    const {poseRig}=await import('/stage3d-assets.mjs');
                    const index=rig.parts.findIndex(p=>p.name==='Reference surface');
                    const morph=rig.parts[index].morphs.find(m=>m.deltas.some(d=>d.some(x=>Math.abs(x)>.0001)));
                    const a=poseRig(rig,-1,0)[index].positions;
                    const b=poseRig(rig,-1,0,null,null,{[morph.name]:1})[index].positions;
                    return b.every(Number.isFinite)&&a.some((v,i)=>Math.abs(v-b[i])>.00001);
                }""",performer["rig"])
            link=granny["castStudy"]
            assert link["review"]=="revise"
            study=engine.action(dict(action="open",project=link["project"]))["document"]
            pinned=engine.action(dict(action="castRevision",project=link["project"],commit=link["commit"]))["document"]
            assert pinned==study
            assert study["lmmi"]["specifications"][0]["values"]["actorId"]==study["stage3d"]["objects"][0]["id"]
            assert study["reconstruction"]["provider"]=="LMMI"
            rig=study["stage3d"]["objects"][0]["rig"]
            source=json.loads(study["artistrySource"])
            assert rig["anatomyVersion"]=="artistry-optical/4"
            volumes={"Upper gingiva","Lower gingiva","Cranial vault","Mandible","Oral recess","Tongue surface","Globe l","Globe r","Zygomaticus l","Zygomaticus r"}
            volumes.update(f"{side} crown {i}" for side in ("Upper","Lower") for i in range(1,15))
            volumes.update(f"{part} {side}" for part in ("Pupil","Limbus","Iris","Sclera","Cornea") for side in ("l","r"))
            assert {p["name"] for p in rig["parts"]}==volumes|{s["id"] for s in source["surfaces"]}|{f"{part} {side}" for part in ("Upper lashes","Lower lid","Brow fibres") for side in ("l","r")}
            assert len(rig["nodes"])==len(source["surfaces"])+1
            assert {"blink","walk","greet"}<={c["name"] for c in rig["clips"]}
            assert page.evaluate("""async rig=>{
              const {poseRig,validateRig}=await import('/stage3d-assets.mjs');
              validateRig(rig);
              const rest=poseRig(rig,-1,0);
              return rig.clips.every((clip,i)=>{
                const posed=poseRig(rig,i,clip.channels[0].times[1]);
                return posed.every(p=>p.positions.every(Number.isFinite))&&
                  posed.some((p,k)=>p.positions.some((x,j)=>Math.abs(x-rest[k].positions[j])>.00001));
              });
            }""",rig)
            assert study["artistrySource"]==(ROOT/"examples/Granny-Artistry.ltkcharacter").read_text()
            assert study["conceptSource"]==link["source"]
            assert study["stage3d"]["objects"][0]["rig"]["parts"]
            assert granny["castPerformance"]["take"]["audio"].startswith("data:audio/wav")
        for bad in ({"light":"Missing"},{"exposure":1000}):
            try:
                lom.validate_cast_profiles({"visualProfile":{**saved["visualProfile"],**bad}})
            except ValueError:
                continue
            raise AssertionError(bad)
        assert saved["productionReferences"][0]["portrait"]["name"] == "Granny"
        assert saved["productionStyle"]["style"] == "blue_hour"
        assert saved["seriesBibles"]["profiles"][0]["characters"]
        assert saved["showBible"]["body"]["episodes_per_season"] == 10
        assert saved["actors"][-1]["lomInheritance"]["source"]["version"]
        assert saved["productionBrief"]["state"] == "draft"
        plan = engine.action(
            dict(
                action="intelligenceRun",
                project=record["id"],
                revision=record["revision"],
                selector="lpi.plan",
                arguments={"recipe": "auto"},
            )
        )["result"]
        assert (
            plan["recipe"] == saved["productionBrief"]["recipes"][0]
            and not plan["finalApproved"]
        )
        for bad in [
            {"mode": "Unrestricted"},
            {"fps": 30},
            {"episodes": 0},
            {"recipes": []},
        ]:
            try:
                lom.validate_brief({**saved["productionBrief"], **bad})
            except ValueError:
                continue
            raise AssertionError(bad)
        program = """func Setup() {
    let source = LOM.project(project: "%s", commit: "%s")
    let draft = source.productionBrief(mode: "Manual", medium: "3D", style: "Stylized")
    let result = draft.output(title: "Preview")
    return result
}""" % (record["id"], record["head"])
        preview = engine.action(
            dict(
                action="previewProgram",
                project=record["id"],
                revision=record["revision"],
                mode="new",
                program=program,
            )
        )
        assert preview["document"]["productionBrief"]["mode"] == "Manual"
        assert (
            "lpi.recipe.stylized_character"
            in preview["document"]["productionBrief"]["recipes"]
        )
        variant=engine.action(dict(action="previewProgram", project=record["id"],revision=record["revision"],mode="new",
            program=program.replace('productionBrief(mode: "Manual", medium: "3D", style: "Stylized")',
                'lookAndCast(bind: "'+imani["id"]+'", role: "Recurring", light: "Sunset", pace: 140)')))
        assert variant["document"]["visualProfile"]["light"]=="Sunset"
        changed=next(a for a in variant["document"]["actors"] if a["id"]==imani["id"])
        assert changed["castIdentity"]["role"]=="Recurring"
        assert changed["castPerformance"]["voice"]["pace"]==140
        page.reload()
        root.get_by_text("Harbour Light", exact=True).first.click()
        field("mode").wait_for()
        assert field("genre").input_value() == "Folklore"
        click("Save & Continue to Write")
        root.get_by_role("heading", name="Write", level=1, exact=True).wait_for()
        click("Open screenplay editor")
        page.locator("#plan-script").wait_for()
        assert "Welcome home" in page.locator("#plan-script").input_value()
        assert not errors, errors
        print(
            "PASS recents, seven steps, three modes, draft, look, cast, Kaiso and Write"
        )
    except Exception:
        print(errors, page.locator("body").inner_text()[:2400])
        print(page.locator("[data-message]").all_text_contents())

        raise
    finally:
        server.terminate()
        server.wait(timeout=15)
