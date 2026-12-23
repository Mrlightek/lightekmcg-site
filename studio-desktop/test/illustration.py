"""Run with Studio's browser tests. No live provider or personal references."""

import base64, json, os, subprocess, sys, tempfile
from pathlib import Path
from unittest.mock import patch
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import lom
from film.illustration import illustrate


def provider():
    photo = "data:image/png;base64,iVBORw0KGgo="
    request = dict(consent="send-one-edit", prompt="Test look", reference=photo)
    with (
        patch.dict(os.environ, OPENAI_API_KEY="fixture"),
        patch("http.client.HTTPSConnection") as network,
    ):
        try:
            illustrate(dict(request, consent=None))
        except ValueError:
            pass
        else:
            raise AssertionError("Missing consent")
        network.assert_not_called()
        client = network.return_value
        response = client.getresponse.return_value
        response.status = 200
        response.read.return_value = b'{"data":[{"b64_json":"iVBORw0KGgo="}]}'
        assert illustrate(request)["art"] == photo
        payload = json.loads(client.request.call_args.args[2])
        assert len(payload["images"]) == 2 and payload["background"] == "transparent"
        assert payload["images"][0]["image_url"] == photo
        response.status = 429
        try:
            illustrate(request)
        except ValueError as error:
            assert "429" in str(error)
        else:
            raise AssertionError("Rate limit ignored")
        assert client.request.call_count == 2


def build(page, file=None, name="Example", alternate=False):
    page.evaluate(
        """async ([name,alt])=>{
      const {illustrationPanel}=await import('/illustration.mjs');
      const host=document.createElement('details');host.open=true;
      document.body.replaceChildren(host);
      illustrationPanel(host,{studio:{id:()=>crypto.randomUUID()},name:()=>name,
        photo:()=>null,direction:()=>'',label:()=>{},flat:()=>false,commit:actor=>{window.savedActor=actor;}});
      window.savedActor=null;
      if(alt)host.querySelector('select').value='alternate';
      host.querySelector('[data-rig-type]').value='legacy';
    }""",
        [name, alternate],
    )
    if file is None:
        art = page.evaluate(
            """async()=> (await (await import('/shelly.mjs')).shelly('fixture')).art"""
        )
        file = dict(
            name="fixture.webp",
            mimeType="image/webp",
            buffer=base64.b64decode(art.split(",")[1]),
        )
    page.locator("input[type=file]:not([data-file])").set_input_files(file)
    page.locator("[data-proof]").wait_for(state="visible", timeout=30000)
    page.locator("[data-fit]").click()
    page.locator("[data-keep]").click()
    page.wait_for_function("window.savedActor!==null")
    return page.evaluate("""async ()=>{
      const {characterFile,openCharacterFile}=await import('/characters.mjs');
      const {proof}=await import('/illustration.mjs');
      const {blankProject}=await import('/project.mjs');
      const {volumeStudy}=await import('/cast-volume.mjs');
      const doc=characterFile(window.savedActor),a=openCharacterFile(doc,window.savedActor.id);
      const canvas=document.createElement('canvas');
      await proof(a,canvas);const art=canvas.toDataURL();
      await proof(a,canvas,1);
      if(art===canvas.toDataURL()||a.castIdentity.reference||Object.keys(a.layers).length!==15)throw Error('Bad cutout');
      const project=blankProject({title:a.name});project.actors=[a];
      const study=await volumeStudy({studio:{id:()=>crypto.randomUUID(),thumbnail(){}},name:a.name,cutout:a,depth:.46});
      if(study.document.stage3d.objects[0].rig.parts.length!==15)throw Error('Lost layers');
      return {doc,project,art};
    }""")


def run(cases):
    provider()
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        server = subprocess.Popen(
            [sys.executable, "studio.py", "--no-browser"],
            cwd=ROOT,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            env=dict(os.environ, HOME=tmp, LIGHTEK_OBJECT_DB=tmp + "/db"),
        )
        try:
            engine = lom.Engine(Path(tmp) / "tests.db")
            browser = pw.chromium.launch(
                executable_path=os.environ.get("CHROMIUM"), headless=True
            )
            page = browser.new_page()
            page.goto(server.stdout.readline().decode().strip())
            page.get_by_role("button", name="New Project", exact=True).wait_for()
            for args in cases:
                data = build(page, *args)
                row = engine.action(dict(action="import", document=data["project"]))[
                    "project"
                ]
                opened = engine.action(dict(action="open", project=row["id"]))[
                    "document"
                ]
                assert (
                    opened["actors"][0]["layers"] == data["doc"]["character"]["layers"]
                )
                yield data
        finally:
            server.terminate()


if __name__ == "__main__":
    list(run([()]))
    print(
        "PASS provider consent, illustration panel, rig, parallax, volume and LOM round trip"
    )
