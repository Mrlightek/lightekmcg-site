"""Manual preview policy/receipt tests; provider output is a synthetic fixture."""
import base64
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
from types import SimpleNamespace

from film import image_studio, lii, lii_setup, managed
from film.maintenance import Gatekeeper
from film.lii_v1.lii import core, store
from film.lii_v1.lii.core import LIIError

REQUEST = dict(prompt="synthetic preview direction", size="256x320", steps=4, seed=42,
               provider="sd15", mode="manual", confirmed=True, consent="local-review-once")


def raster(color):
    return core.png_write(256, 320, [color] * (256 * 320))


class PreviewTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.folder = self.root / "runtime"
        self.folder.mkdir()
        (self.root / "current").symlink_to(self.folder)
        self.config = dict(revision=lii_setup.REVISION, model=lii.DEFAULT_MODEL, engine="a"*64)
        (self.folder / "install.json").write_text(json.dumps(self.config))
        (self.folder / "probe.json").write_text(json.dumps({"execution":[{"cpuProfile":"low-memory"}]*2}))
        self.probe = lii.digest(self.folder / "probe.json")
        self.env = patch.dict(os.environ, LIGHTEK_LII_ROLE="artist")
        self.env.start()
        self.addCleanup(self.env.stop)
        self.paths = [patch.object(lii,"ROOT",self.root),
                      patch.object(managed,"ROOT",self.root/"film")]
        for obj in self.paths:
            obj.start()
            self.addCleanup(obj.stop)

    def provider(self, request, *, root, _production_lease, _measurement, _cpu_profile):
        # Fixture only. Check actual data path and production lock.
        self.assertEqual(root, self.folder)
        self.assertEqual(_cpu_profile,"low-memory")
        self.assertEqual(request["prompt"], REQUEST["prompt"])
        self.assertNotIn("confirmed", request)
        self.assertNotIn("consent", request)
        self.assertFalse(_production_lease.closed)
        with self.assertRaisesRegex(ValueError,"production render"):
            managed.acquire_production()
        output = raster((70,90,130,255))
        ref = request.get("reference")
        _measurement.update(peakRSSBytes=300*1024**2,addressSpaceCeilingBytes=lii.CPU_CAP_BYTES,cpuProfile=_cpu_profile)
        return dict(art=image_studio.url(output),receipt=dict(
            schema="lii.preview/1",engine=self.config["engine"],model=self.config["model"],
            size=request["size"],steps=request["steps"],seed=request["seed"],finish=request.get("finish","plain"),
            redraw=request.get("redraw",55) if ref else None,
            mode="img2img" if ref else "txt2img",sha256=hashlib.sha256(output).hexdigest(),
            referenceSHA256=hashlib.sha256(base64.b64decode(ref[len(lii.PREFIX):])).hexdigest() if ref else None))

    def test_denials_before_execution(self):
        for change in (dict(mode="autonomous"),dict(confirmed=False),dict(consent=None),
                       dict(provider="dreamshaper8-fp16"),dict(size="4K"),dict(steps=True),
                       dict(actor="forged"),dict(reference="file:///tmp/image")):
            with patch.object(lii,"generate") as generate, self.assertRaises(LIIError):
                image_studio.manual_preview(dict(REQUEST,**change))
            generate.assert_not_called()
        for role in ("agent","reviewer","unknown"):
            with patch.dict(os.environ,LIGHTEK_LII_ROLE=role), self.assertRaises(LIIError):
                Gatekeeper.lii_preview_request(REQUEST)
        with patch.dict(os.environ,LIGHTEK_LII_ROLE="librarian"), self.assertRaises(LIIError):
            Gatekeeper.lii_preview_request(dict(REQUEST,reference=image_studio.url(raster((1,2,3,255)))))

    def test_actual_linux_host_blocked(self):
        if os.uname().sysname == "Darwin":
            self.skipTest("Linux denial case")
        with patch.object(lii,"generate") as generate, self.assertRaisesRegex(LIIError,"UNVERIFIED_ON_MAC"):
            image_studio.manual_preview(REQUEST)
        generate.assert_not_called()

    def test_console_cancel_and_busy_never_call_provider(self):
        with patch.object(Gatekeeper,"lii_preview_runtime",return_value=self.probe), \
             patch.object(Gatekeeper,"confirm_lii_preview",side_effect=LIIError("LII_APPROVAL","cancelled")), \
             patch.object(lii,"generate") as generate, self.assertRaises(LIIError):
            image_studio.manual_preview(REQUEST)
        generate.assert_not_called()
        with managed.acquire_production(), patch.object(Gatekeeper,"lii_preview_runtime",return_value=self.probe), \
             patch.object(Gatekeeper,"confirm_lii_preview"), patch.object(lii,"generate") as generate, \
             self.assertRaisesRegex(ValueError,"production render"):
            image_studio.manual_preview(REQUEST)
        generate.assert_not_called()

    def test_native_dialog_checks_console_and_real_decision(self):
        with patch("film.maintenance.platform.system",return_value="Darwin"), \
             patch("film.maintenance.os.getuid",return_value=501), \
             patch("film.maintenance.os.stat",return_value=SimpleNamespace(st_uid=501)), \
             patch("film.maintenance.subprocess.run",return_value=SimpleNamespace(returncode=0,stdout="Generate\n")) as run:
            Gatekeeper.confirm_lii_preview(REQUEST)
            argv=run.call_args.args[0]
            self.assertEqual(argv[0],"/usr/bin/osascript")
            self.assertNotIn(REQUEST["prompt"]," ".join(argv))
            run.return_value=SimpleNamespace(returncode=0,stdout="cancelled")
            with self.assertRaisesRegex(LIIError,"LII_APPROVAL"):
                Gatekeeper.confirm_lii_preview(REQUEST)
        with patch("film.maintenance.platform.system",return_value="Darwin"), \
             patch("film.maintenance.os.getuid",return_value=501), \
             patch("film.maintenance.os.stat",return_value=SimpleNamespace(st_uid=502)), \
             patch("film.maintenance.subprocess.run") as run, self.assertRaises(LIIError):
            Gatekeeper.confirm_lii_preview(REQUEST)
        run.assert_not_called()

    def test_mac_admission_requires_exact_probe_and_available_ram(self):
        # Simulated host observations only, not a real Mac or provider test.
        for name in ("sd-cli", "model.safetensors"):
            (self.folder / name).touch()
        (self.folder / "probe.json").write_text(json.dumps({
            "receipts": [{"size": "256x320", "steps": 4}],
            "execution": [{"peakRSSBytes": 300 * 1024**2}]}))
        vm = ("Mach Virtual Memory Statistics: (page size of 4096 bytes)\n"
              "Pages free: 100000.\nPages inactive: 100000.\nPages speculative: 0.\n")
        with patch("film.maintenance.platform.system", return_value="Darwin"), \
             patch("film.maintenance.platform.machine", return_value="x86_64"), \
             patch("film.maintenance.platform.mac_ver", return_value=("11.7.10", (), "")), \
             patch.object(lii_setup, "tested", return_value=True), \
             patch.object(lii_setup, "host_observation", return_value={
                 "memoryBytes": 8192*1024**2, "logicalThreads": 4,
                 "cpuFeatures": ["AVX"], "freeDiskBytes": 100*1024**2}), \
             patch("film.maintenance.subprocess.check_output", return_value=vm) as vm_stat, \
             patch.object(lii, "verify_cpu_limit") as limit:
            self.assertEqual(Gatekeeper.lii_preview_runtime(REQUEST, self.folder, self.config),
                             lii.digest(self.folder / "probe.json"))
            limit.assert_called_once()
            with self.assertRaisesRegex(LIIError, "LII_RESOURCE"):
                Gatekeeper.lii_preview_runtime(dict(REQUEST, steps=5), self.folder, self.config)
            vm_stat.return_value = vm.replace("100000.", "1.")
            with self.assertRaisesRegex(LIIError, "LII_RESOURCE"):
                Gatekeeper.lii_preview_runtime(REQUEST, self.folder, self.config)

    def test_vault_readback_and_erasure(self):
        raw = raster((20,40,60,255))
        # Model fixture only; real SQLite vault, cleanup, lock and receipt verification.
        stored=[]
        put=store.put_blob
        def observe(db,tenant,data,private=False,consent=None):
            self.assertTrue(private)
            self.assertEqual(consent,"local-review-once")
            result=put(db,tenant,data,private,consent)
            self.assertEqual(db.execute("SELECT content FROM lii_vault WHERE tenant=? AND digest=?",
                                       (tenant,result)).fetchone()[0],data)
            stored.append(result)
            return result
        erase=store.revoke_and_erase
        def check_erase(db,tenant,consent,stamp):
            result=erase(db,tenant,consent,stamp)
            self.assertFalse(db.execute("SELECT 1 FROM lii_vault WHERE tenant=?",(tenant,)).fetchone())
            return result
        with patch.object(Gatekeeper,"lii_preview_runtime",return_value=self.probe) as check, \
             patch.object(Gatekeeper,"confirm_lii_preview") as confirm, \
             patch.object(lii,"generate",side_effect=self.provider) as generate, \
             patch.object(store,"put_blob",side_effect=observe),patch.object(store,"revoke_and_erase",side_effect=check_erase):
            result=image_studio.manual_preview(dict(REQUEST,reference=image_studio.url(raw)))
        self.assertEqual(check.call_count,2)
        confirm.assert_called_once()
        generate.assert_called_once()
        self.assertEqual(len(stored),3)
        self.assertEqual(result["verification"]["status"],"artifact_verified")
        self.assertEqual(result["verification"]["visualApproval"],"unverified")
        self.assertEqual(result["receipt"]["referenceSHA256"],core.sha(raw))
        self.assertNotIn(REQUEST["prompt"],json.dumps(result))
        self.assertEqual(core.sha(base64.b64decode(result["art"][len(lii.PREFIX):])),result["receipt"]["sha256"])

    def test_tamper_or_stale_binding_denied(self):
        def wrong(*args,**kwargs):
            result=self.provider(*args,**kwargs)
            result["receipt"]["sha256"]="0"*64
            return result
        with patch.object(Gatekeeper,"lii_preview_runtime",return_value=self.probe), \
             patch.object(Gatekeeper,"confirm_lii_preview"),patch.object(lii,"generate",side_effect=wrong), \
             self.assertRaisesRegex(LIIError,"LII_INTEGRITY"):
            image_studio.manual_preview(REQUEST)
        with patch.object(Gatekeeper,"lii_preview_runtime",side_effect=[self.probe,"changed"]), \
             patch.object(Gatekeeper,"confirm_lii_preview"),patch.object(lii,"generate") as generate, \
             self.assertRaisesRegex(LIIError,"LII_NO_EVIDENCE"):
            image_studio.manual_preview(REQUEST)
        generate.assert_not_called()

    def test_queued_generation_denied_before_lease(self):
        db=store.open_db(upstream=False)
        self.addCleanup(db.close)
        # Existing owner SQL snapshot only; no schema change.
        ddl=os.environ.get("LS_SCHEMA_DDL")
        if not ddl:
            self.skipTest("owner schema snapshot required")
        db.executescript(Path(ddl).read_text())
        p=store.add_project(db)
        with store.tx(db):
            db.execute("INSERT INTO lii_worker VALUES(?,?,?,1)",(p,"desktop","local_intel"))
            store.submit(db,p,p,"artist","idem","generate",{"width":256},"job-test")
        self.assertIsNone(store.lease(db,p,"desktop",100,guard=image_studio._queued_generation_guard))
        self.assertEqual(tuple(db.execute("SELECT state,attempt,error_class FROM lii_job").fetchone()),
                         ("interrupted",0,"GATEKEEPER_LII_BINDING_UNVERIFIED"))


if __name__=="__main__":
    unittest.main()
