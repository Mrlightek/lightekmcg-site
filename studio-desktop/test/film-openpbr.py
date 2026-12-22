"""Run with the managed film Python. Use --render for real CPU frame checks."""

import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import MaterialX as mx
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from film import native_worker as worker
import film_scene as fs
import film_binding


def project():
    sky = fs.embedded(
        "sky",
        ROOT / "assets/film/lenong-sunrise.hdr",
        "application/x-radiance",
        "Studio test",
        "fixture",
    )
    base = dict(
        id="floor", name="Ground", color=[0.14, 0.19, 0.3], roughness=0.7, metalness=0
    )
    op = dict(
        specular_ior=1.52,
        coat_weight=0.55,
        coat_roughness=0.08,
        fuzz_weight=0.15,
        transmission_weight=0.02,
    )
    material = dict(
        id="sample",
        name="Enamel",
        color=[0.48, 0.08, 0.03],
        roughness=0.34,
        metalness=0.2,
        openPBR=op,
    )
    stage = dict(
        schema=fs.SCHEMA,
        shot="master",
        stageBinding=True,
        filmAssets=[sky],
        filmMaterials=[base, material],
        filmObjects=[
            dict(
                id="deck",
                name="Deck",
                material="floor",
                shape="cube",
                position=[0, -0.1, 0],
                size=[6, 0.2, 6],
                rotation=[0, 0, 0],
            )
        ],
        filmLights=[
            dict(
                id="key",
                name="Key",
                position=[-2, 3, 3],
                target=[0, 0.5, 0],
                color=[1, 0.85, 0.7],
                power=4,
                size=2,
            )
        ],
        filmCamera=dict(
            id="camera", start=[0, 1, 4], end=[0, 1, 4], target=[0, 0.6, 0], fstop=8
        ),
        filmGrade=dict(id="grade", exposure=0),
        filmEnvironment=dict(id="env", asset="sky", strength=0.6, rotation=15),
        materialBindings=[dict(object="performer", slot=0, material="sample")],
    )
    part = dict(
        node=0,
        points=[[-0.5, 0, 0], [0.5, 0, 0], [0.5, 1, 0], [-0.5, 1, 0]],
        indices=[0, 1, 2, 0, 2, 3],
        material=0,
        uv=[[0, 0], [1, 0], [1, 1], [0, 1]],
    )
    rig = dict(
        nodes=[dict(name="Root", parent=-1)],
        skins=[],
        parts=[part],
        clips=[],
        materials=[dict(base=[0.1, 0.1, 0.1, 1], roughness=0.5, metallic=0)],
        fit=dict(center=[0, 0, 0], size=1, bottom=0),
    )
    obj = dict(
        id="performer",
        name="Test card",
        kind="character",
        color="#ffffff",
        width=1.3,
        height=1.3,
        depth=1,
        x=0,
        y=0,
        z=0,
        rotation=0,
        roughness=0.3,
        metallic=0.1,
        rig=rig,
    )
    return dict(
        format="lightek.studio",
        version=1,
        actors=[],
        lines=[],
        title="Material test",
        duration=1,
        shots=[dict(id="master", target="both", start=0, name="Main", focal=50)],
        stage3d=dict(objects=[obj]),
        filmScene=stage,
    )


def check(folder):
    doc = project()
    scene = doc["filmScene"]
    fs.validate(scene, doc["shots"], 1)
    film_binding.validate(doc)
    m = scene["filmMaterials"][1]
    for bad in [
        dict(coat_weight=-1),
        dict(fuzz_weight=True),
        dict(transmission_weight=float("nan")),
        dict(other=1),
        dict(specular_ior=0),
    ]:
        try:
            fs.validate_surface(dict(m, openPBR={**m["openPBR"], **bad}))
        except ValueError:
            continue
        raise AssertionError(bad)
    scene["materialBindings"][0]["slot"] = 9
    try:
        film_binding.validate(doc)
    except ValueError:
        pass
    else:
        raise AssertionError("Missing target accepted")
    scene["materialBindings"][0]["slot"] = 0
    m.update(
        normalTexture="map",
        texture="map",
        roughTexture="map",
        metalTexture="map",
        repeat=3,
    )
    worker.material_document(scene, dict(map=folder / "map.png"), folder, mx)
    graph = mx.createDocument()
    lib = mx.createDocument()
    mx.loadLibraries(
        mx.getDefaultDataLibraryFolders(), mx.getDefaultDataSearchPath(), lib
    )
    graph.setDataLibrary(lib)
    mx.readFromXmlFile(graph, str(folder / "materials.mtlx"))
    ok, reason = graph.validate()
    assert ok, reason
    assert graph.getNode("surface_floor").getCategory() == "standard_surface"
    n = graph.getNode("surface_sample")
    assert n.getCategory() == "open_pbr_surface" and n.getNodeDef()
    for port, value in m["openPBR"].items():
        assert np.isclose(n.getInputValue(port), value)
    for port in [
        "base_color",
        "specular_roughness",
        "base_metalness",
        "geometry_normal",
    ]:
        assert n.getInput(port).getConnectedNode()
    print("PASS legacy + OpenPBR graph round-trip, maps, assignment and validation")


def frames(folder, renderer):
    from PIL import Image

    doc = project()
    s = doc["filmScene"]
    s["renderer"] = renderer
    samples = []
    for i, transmission in enumerate([0, 1]):
        s["filmMaterials"][1]["openPBR"]["transmission_weight"] = transmission
        out = folder / (renderer + str(i))
        out.mkdir()
        receipt = worker.render(doc, out, 96, 64, 4, "still", publish=False)
        assert receipt["materials"]["openPBR"] == ["sample"]
        samples.append(np.array(Image.open(out / "preview.png"), dtype=float))
    delta = np.abs(samples[1] - samples[0])[24:40, 40:56].mean()
    assert delta > 1, (renderer, delta)
    print("PASS", renderer, "transmission pixel delta", delta)


def browser_test(folder):
    from playwright.sync_api import sync_playwright
    import lom, os
    from io import BytesIO
    from PIL import Image

    engine = lom.Engine(folder / "materials.db")
    record = engine.action(dict(action="import", document=project()))["project"]

    def read():
        return engine.action(dict(action="open", project=record["id"]))

    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.getenv("CHROMIUM"), headless=True
        )
        page = browser.new_page()
        page.on("console", lambda m: print(m.text[:450], flush=True))
        page.on("pageerror", lambda e: print(str(e)[:400], flush=True))
        page.set_default_timeout(6000)
        page.expose_function("lomAction", engine.action)
        page.route(
            "https://studio.test/**",
            lambda r: (
                r.fulfill(
                    path=ROOT / "web" / r.request.url.rsplit("/", 1)[-1],
                    content_type="text/javascript",
                )
                if r.request.url.endswith(".mjs")
                else r.fulfill(body="<main></main>", content_type="text/html")
            ),
        )
        page.goto("https://studio.test/")

        def mount():
            page.evaluate(
                """async data=>{
              const {mountFilmStage}=await import('/film-stage.mjs');
              const host=document.querySelector('main');host.replaceChildren();
              mountFilmStage({host,send:window.lomAction,record:data.project,document:data.document,
                flush:async()=>{},current:()=>null,open:async()=>{},report:e=>console.error(e.message)});
            }""",
                read(),
            )

        mount()
        page.get_by_role("button", name="New OpenPBR material").click()

        def label(name):
            return page.get_by_label(name, exact=True)

        for name, value in [
            ("Name", "Varnished timber"),
            ("Coat", "0.74"),
            ("Fuzz", "0.12"),
        ]:
            label(name).fill(value)
            label(name).blur()
        label("Character surface").select_option("0")
        label("Film override").select_option("pbr_1")
        page.locator("summary").filter(has_text="Texture maps").click()
        data = BytesIO()
        Image.new("RGB", (32, 32), "#9a5425").save(data, "PNG")
        label("Import texture map").set_input_files(
            dict(name="test-map.png", mimeType="image/png", buffer=data.getvalue())
        )
        page.get_by_text("test-map.png is available.", exact=False).wait_for()
        label("Base colour · sRGB").select_option(label="test-map.png")
        page.get_by_role("button", name="Save scene", exact=True).click()
        page.get_by_text("Saved revision", exact=False).wait_for()
        saved = read()["document"]
        scene = saved["filmScene"]
        assert scene["materialBindings"][0]["material"] == "pbr_1"
        assert scene["filmMaterials"][-1]["texture"] == scene["filmAssets"][-1]["id"]
        assert scene["filmMaterials"][-1]["openPBR"]["coat_weight"] == 0.74
        mount()
        label("Material").select_option("pbr_1")
        assert (
            label("Name").input_value() == "Varnished timber"
            and float(label("Fuzz").input_value()) == 0.12
        )
        label("Character surface").select_option("0")
        assert label("Film override").input_value() == "pbr_1"
        page.get_by_text("Surface library · 6 collections").click()
        page.get_by_role("button", name="Fabrics", exact=True).click()
        page.get_by_role("button", name="Sea glass madras").click()
        page.get_by_text("Saved Sea glass madras", exact=False).wait_for(timeout=30000)
        saved = read()["document"]
        assert saved["filmScene"]["filmMaterials"][-1]["normalTexture"]
        mount()
        label("Material").select_option("v1_sea_glass_madras")
        assert label("Name").input_value() == "Sea glass madras"
        page.get_by_text("Asset studio", exact=True).click()
        label("Geometry collection").select_option("hoop")
        page.get_by_text("triangles · Drag", exact=False).wait_for(timeout=15000)
        label("Asset name").fill("Cane hoop")
        label("Width (m)").fill("0.09")
        label("Y (m)").fill("0.6")
        label("Asset material").select_option("sample")
        page.get_by_role("button", name="Add to scene").click()
        page.get_by_role("button", name="Vary Cane hoop").wait_for(timeout=20000)
        saved = read()["document"]
        assert saved["filmScene"]["laiDesigns"][0]["size"][0] == 0.09
        assert len(saved["stage3d"]["objects"]) == 2
        page.get_by_role("button", name="Vary Cane hoop").click()
        assert label("Width (m)").input_value() == "0.09"
        page.get_by_role("button", name="Photography", exact=True).click()
        assert page.get_by_role("button", name="Leather White").count() == 1
        if "--photos" in sys.argv:
            page.get_by_role("button", name="Leather White").click()
            page.get_by_text("Leather White · CC0").wait_for(timeout=90000)
            saved = read()["document"]
            assert len(saved["filmScene"]["laiRevisions"]) == 5
        browser.close()
    print("PASS Native cinema, texture import, assignment and LOM save/reopen")
    return saved


if __name__ == "__main__":
    with TemporaryDirectory() as tmp:
        check(Path(tmp))
        if "--browser" in sys.argv:
            saved = browser_test(Path(tmp))
            if "--render" in sys.argv:
                worker.render(
                    saved, Path(tmp) / "texture", 96, 64, 4, "still", publish=False
                )
                print("PASS rendering imported texture from saved scene")
        if "--render" in sys.argv:
            for name in [v for v in sys.argv[1:] if not v.startswith("--")] or [
                "mitsuba",
                "cycles",
                "cycles-host",
            ]:
                frames(Path(tmp), name)
