"""Contract and persistence tests. Privileged integration tests use a test-only host."""

from pathlib import Path
import json, sys, runpy, tempfile, uuid, base64

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import lom
from film.lai_v1 import operations as service
from film.lai_v1.library import sha
from film.lai_v1.lai import core

data = json.loads(Path(__file__).with_name("lai-payloads.json").read_text())


class Host:
    def __init__(self, name):
        self.name = name

    def identity(self):
        return self.name, self.name

    def rights(self, *a):
        return True

    def publication_grant(self, *a):
        return "test-grant"

    def capture(self, project, actor, source, consent):
        assert source == "mocap" and consent == "lbi:test"
        tracks = core.canonical({"Hips": [[0.01, 0.02, 0]] * 24})
        return "mocap", dict(data["mocap"], dataDigest=sha(tracks)), tracks


def test(tmp):
    engine = lom.Engine(tmp / "store.db")
    doc = runpy.run_path(str(ROOT / "test/film-openpbr.py"))["project"]()
    row = engine.action(dict(action="import", document=doc))["project"]
    ops = set()

    def call(name, args, expected=None, role=None, dry=False, blocked=False, **kw):
        check = Host(role) if role else None
        request = dict(
            operation=name,
            actor=role or "studio.local",
            requestId=uuid.uuid4().hex,
            idempotencyKey=uuid.uuid4().hex,
            dryRun=dry,
            expectedRevision=expected,
            args=args,
        )
        envelope = dict(
            action="laiOperation",
            request=request,
            project=row["id"],
            revision=row["revision"],
            **kw,
        )
        execute = lambda: (
            service.action(engine, envelope, authority=check)
            if role
            else engine.action(envelope)
        )
        response = execute()
        assert response == execute()
        if blocked:
            assert response["status"] == "blocked", (name, response)
            return response
        assert response["status"] == ("dry_run" if dry else "ok"), (name, response)
        assert not service.schema.validate(response, service.OPS[name]["response"])
        row["revision"] = response["ext"]["studio.revision"]
        if not dry:
            ops.add(name)
        return response["result"]

    pins = {}
    for k in service.TYPES:
        args = dict(type=k, payload=data[k], assetId="lai:asset/" + k.lower())
        call("author", args, 0, dry=True)
        pins[k] = call("author", args, 0)["revision"]
        call(
            "author", dict(args, payload=dict(data[k], forbidden=True)), 0, blocked=True
        )
    assert len(call("discover", dict(query="", limit=100))["items"]) == 25
    camera = pins["camera"]
    target = dict(target=camera)
    assert call("inspect", target)["record"]["type"] == "camera"
    variant = call(
        "derive",
        dict(base=camera, overrides=[dict(op="set", path="/focalMm", value=50)]),
        1,
    )["revision"]
    assert call("compare", dict(a=camera, b=variant))["differences"] == ["/focalMm"]
    update = dict(assetId=variant["assetId"], payload=dict(data["camera"], focalMm=28))
    call("update", update, 1)
    call("update", update, 1, blocked=True)
    rev = call("revert", dict(assetId=variant["assetId"], toRevision=1), 2)["revision"]
    assert call("inspect", dict(target=rev))["record"]["payload"]["focalMm"] == 50
    fps = dict(num=24, den=1)
    assert (
        len(
            call(
                "pin",
                dict(
                    project="lom:" + row["id"], shot="shot:master", roots=[rev], fps=fps
                ),
            )["closure"]
        )
        == 4
    )
    mat = call(
        "author",
        dict(
            type="material",
            payload=dict(
                domain="surface",
                family="uniform",
                source=dict(
                    model="lightek.film-material",
                    values=dict(color=[0.1, 0.2, 0.3], roughness=0.35, metalness=0.2),
                ),
            ),
        ),
        0,
    )["revision"]
    call("bind", dict(instance="deck", slot="material", material=mat))
    assert engine.action(dict(action="open", project=row["id"]))["document"][
        "filmScene"
    ]["filmObjects"][0]["material"].startswith("bound_")
    capture = call(
        "capture", dict(source="mocap", consentRef="lbi:test"), role="artist"
    )["created"][0]
    mapped = call(
        "retarget",
        {
            "character": pins["character"],
            "motion": capture,
            "map": {"Hips": "carapace"},
        },
    )
    assert mapped["unmapped"] == []
    cache = call(
        "simulate", dict(target=pins["facialPerformance"], frames=24, rate=fps, seed=3)
    )["cache"]
    result = engine.action(dict(action="laiArtifact", project=row["id"], digest=cache))
    assert (
        len(json.loads(base64.b64decode(result["data"]))["controls"]["Blink L"]) == 24
    )
    r = engine.action(
        dict(
            action="filmAddMaterial",
            project=row["id"],
            revision=row["revision"],
            atelier=dict(
                mode="install",
                name="Hoop",
                material="sample",
                position=[0, 0, 0],
                key="hoop",
                size=[0.1, 0.1, 0.01],
                detail=2,
            ),
        )
    )
    row.update(r["project"])
    pin = r["document"]["filmScene"]["laiDesigns"][0]["laiPin"]
    h = call("preview", dict(target=pin, maxEdgePx=128))["artifact"]
    assert base64.b64decode(
        engine.action(dict(action="laiArtifact", project=row["id"], digest=h))["data"]
    ).startswith(b"\x89PNG")
    call("validate", dict(target=camera, profile="structural"))
    approval = dict(target=camera, decision="approved", visualSignoff=True)
    call("approve", approval, 1, blocked=True)
    call("approve", approval, 1, role="reviewer")
    publish = dict(target=camera, channel="test", territory="WORLD")
    call("publish", publish, 1, blocked=True)
    call("publish", publish, 1, role="librarian")
    h = call("export", dict(roots=[pin], format="lai_package"), role="librarian")[
        "artifact"
    ]
    package = service.read_artifact(
        engine, dict(project=row["id"], digest=h), authority=Host("librarian")
    )["data"]
    call("quarantine", dict(target=camera, reason="fixture"), 1, role="librarian")
    call("preview", dict(target=camera, maxEdgePx=128), blocked=True)
    call(
        "retire",
        dict(assetId=camera["assetId"], reason="fixture"),
        1,
        role="rights_officer",
    )
    row.update(engine.action(dict(action="import", document=doc))["project"])
    assert call(
        "import", dict(packagePath="hoop.zip", maxBytes=2000000), package=package
    )["created"] == [pin]
    saved = engine.action(dict(action="open", project=row["id"]))["document"]
    saved["laiHistory"][0]["digest"] = "0" * 64
    try:
        lom.check_document(saved)
    except ValueError:
        pass
    else:
        raise AssertionError("Tampered revision accepted")
    assert ops == set(service.OPS)
    print(
        "PASS",
        len(pins),
        "asset contracts,",
        len(ops),
        "operations, dry runs, replay, stale writes and access denial",
    )


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as d:
        test(Path(d))
