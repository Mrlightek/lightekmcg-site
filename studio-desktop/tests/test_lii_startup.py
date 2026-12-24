"""Startup lifecycle tests: real lock and receipt checks, synthetic provider only."""
import base64
from contextlib import ExitStack
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from film import lii, lii_setup, managed
from film.maintenance import Gatekeeper
from film.lii_v1.lii import core
from film.lii_v1.lii.core import LIIError


class StartupTests(unittest.TestCase):
    def setUp(self):
        self.stack = ExitStack()
        self.addCleanup(self.stack.close)
        root = Path(self.stack.enter_context(tempfile.TemporaryDirectory()))
        self.root = root / "lii"
        self.runtime = self.root / "current"
        self.runtime.mkdir(parents=True)
        (self.runtime / "sd-cli").write_bytes(b"fixture engine")
        (self.runtime / "sd-cli").chmod(0o700)
        (self.runtime / "model.safetensors").write_bytes(b"fixture weights")
        self.config = dict(revision=lii_setup.REVISION, cpuGuard=lii.native_guard_fingerprint(),
                           model=lii.digest(self.runtime / "model.safetensors"),
                           engine=lii.digest(self.runtime / "sd-cli"))
        (self.runtime / "install.json").write_text(json.dumps(self.config))
        self.stack.enter_context(patch.object(lii,"DEFAULT_MODEL",self.config["model"]))
        self.stack.enter_context(patch.object(managed,"ROOT",root/"film"))
        self.stack.enter_context(patch.object(managed,"CURRENT",root/"film/current"))
        self.stack.enter_context(patch("platform.system",return_value="Darwin"))
        self.stack.enter_context(patch("platform.machine",return_value="x86_64"))
        self.stack.enter_context(patch("platform.mac_ver",return_value=("11.7.10", (), "")))
        self.stack.enter_context(patch("platform.platform",return_value="fixture Mac"))
        self.stack.enter_context(patch.object(lii_setup,"host_observation",return_value={
            "system":"Darwin","arch":"x86_64","osVersion":"11.7.10"}))
        self.stack.enter_context(patch.object(lii,"verify_cpu_limit",return_value={
            "method":"native-entry-v1","softBytes":lii.CPU_CAP_BYTES,"hardBytes":lii.CPU_CAP_BYTES,"oversizedMappingRejected":True,
            "sharedMappingRejected":True,"privateMappingRejected":True}))
        self.admit = self.stack.enter_context(patch.object(Gatekeeper,"lii_cpu_admission"))
        self.generate = self.stack.enter_context(patch.object(lii,"generate",side_effect=self.synthetic))
        self.inference_leases = []

    def synthetic(self, req, folder, *, _measurement, _diagnostics, _production_lease, _cpu_profile):
        self.assertEqual(folder,self.runtime)
        self.assertFalse(_production_lease.closed)
        with self.assertRaisesRegex(ValueError,"production render"):
            managed.acquire_production()
        with self.assertRaisesRegex(ValueError,"Film runtime is busy"):
            managed.acquire_runtime(exclusive=True)
        self.inference_leases.append(_production_lease)
        ref = req.get("reference")
        w,h=lii.SIZES[req["size"]]
        raw = core.png_write(w,h,[(50,60,70,255) if ref else (10,20,30,255)]*(w*h))
        _measurement.update(peakRSSBytes=300*1024**2,addressSpaceCeilingBytes=lii.CPU_CAP_BYTES,cpuProfile=_cpu_profile)
        return dict(art=lii.PREFIX+base64.b64encode(raw).decode(),
                    receipt=dict(self.config,size=req["size"],steps=req["steps"],mode="img2img" if ref else "txt2img",
                                 sha256=core.sha(raw),referenceSHA256=core.sha(base64.b64decode(ref[len(lii.PREFIX):])) if ref else None))

    def test_old_unguarded_engine_cannot_unlock_and_rebuild_reuses_weights(self):
        config = dict(self.config)
        config.pop("cpuGuard")
        (self.runtime / "install.json").write_text(json.dumps(config))
        result = lii_setup.startup_probe(self.root, wait_seconds=0)
        self.assertEqual(result["code"], "BLOCKED_RUNTIME")
        self.generate.assert_not_called()
        with patch("film.lii_setup.subprocess.run") as install:
            lii_setup.ensure(self.root)
        self.assertEqual(install.call_args.args[0][-2:],
                         [str(self.runtime / "model.safetensors"), config["model"]])

    def test_fresh_then_reuse_and_repair_tampered_png(self):
        result = lii_setup.startup_probe(self.root,wait_seconds=0)
        self.assertEqual(result["status"],"ready")
        self.assertFalse(result["reused"])
        self.assertEqual(result["probeDigest"],lii.digest(self.runtime/"probe.json"))
        self.assertEqual(result["peakRSSBytes"],300*1024**2)
        self.assertEqual(self.generate.call_count,2)
        self.assertIs(self.inference_leases[0],self.inference_leases[1])
        self.assertEqual(self.admit.call_args_list[0].args,(self.runtime,5120))
        self.assertTrue(self.inference_leases[0].closed)
        result = lii_setup.startup_probe(self.root,wait_seconds=0)
        self.assertTrue(result["reused"])
        self.assertEqual(self.generate.call_count,2)
        (self.runtime/lii_setup.PROBE_FILES[1]).write_bytes(b"tampered")
        result = lii_setup.startup_probe(self.root,wait_seconds=0)
        self.assertEqual(result["status"],"ready")
        self.assertTrue(result["reused"])  # recover from separately verified cache
        self.assertEqual(self.generate.call_count,2)
        (self.runtime/"probe-cache"/"256x320-4"/lii_setup.PROBE_FILES[1]).write_bytes(b"tampered")
        (self.runtime/lii_setup.PROBE_FILES[1]).write_bytes(b"tampered")
        result = lii_setup.startup_probe(self.root,wait_seconds=0)
        self.assertEqual(result["status"],"ready")
        self.assertFalse(result["reused"])
        self.assertEqual(self.generate.call_count,4)

    def test_larger_selected_settings_and_switch_back(self):
        first=lii_setup.startup_probe(self.root,wait_seconds=0)
        self.assertEqual(first["status"],"ready")
        result=lii_setup.startup_probe(self.root,wait_seconds=0,size="512x768",steps=24)
        self.assertEqual((result["status"],result["size"],result["maxSteps"]),("ready","512x768",24))
        self.assertEqual(self.generate.call_count,4)
        self.assertEqual(result["probeDigest"],lii.digest(self.runtime/"probe.json"))
        self.assertTrue(lii_setup.startup_probe(self.root,wait_seconds=0,size="512x768",steps=12)["reused"])
        result=lii_setup.startup_probe(self.root,wait_seconds=0,size="256x320",steps=4)
        self.assertEqual(result["probeDigest"],first["probeDigest"])
        self.assertTrue(result["reused"])
        self.assertEqual(self.generate.call_count,4)
        self.assertTrue(lii_setup.startup_probe(self.root,wait_seconds=0,size="512x768",steps=24)["reused"])
        self.assertEqual(self.generate.call_count,4)

    def test_failed_larger_probe_preserves_active_small_proof(self):
        first=lii_setup.startup_probe(self.root,wait_seconds=0)
        self.generate.side_effect=ValueError("Native inference failed")
        result=lii_setup.startup_probe(self.root,wait_seconds=0,size="512x768",steps=40)
        self.assertEqual(result["code"],"FAILED_LOCAL_PROVIDER_PROBE")
        self.assertEqual(lii.digest(self.runtime/"probe.json"),first["probeDigest"])
        self.assertTrue(lii_setup.tested(self.runtime,self.config))
        self.assertTrue(lii_setup.startup_probe(self.root,wait_seconds=0,size="256x320",steps=4)["reused"])
        for size,steps in [("4096x4096",4),("256x320",41),("512x768",True)]:
            self.assertEqual(lii_setup.startup_probe(self.root,wait_seconds=0,size=size,steps=steps)["status"],"blocked")

    def test_blocked_without_weights_or_intact_engine(self):
        missing = lii_setup.startup_probe(self.root/"unknown",wait_seconds=0)
        self.assertEqual(missing["code"],"BLOCKED_MISSING_WEIGHTS")
        (self.runtime/"sd-cli").write_bytes(b"changed")
        result = lii_setup.startup_probe(self.root,wait_seconds=0)
        self.assertEqual(result["code"],"BLOCKED_RUNTIME")
        self.generate.assert_not_called()

    def test_busy_hardware_and_failed_probe_never_unlock(self):
        with managed.acquire_production():
            self.assertEqual(lii_setup.startup_probe(self.root,wait_seconds=0)["code"],"LII_RESOURCE")
        with managed.acquire_runtime(exclusive=True):
            self.assertEqual(lii_setup.startup_probe(self.root,wait_seconds=0)["code"],"LII_RESOURCE")
        self.admit.side_effect=LIIError("LII_RESOURCE","Not enough available RAM")
        self.assertEqual(lii_setup.startup_probe(self.root,wait_seconds=0)["code"],"LII_RESOURCE")
        self.generate.assert_not_called()
        self.admit.side_effect=None
        self.generate.side_effect=ValueError("Native inference failed")
        result=lii_setup.startup_probe(self.root,wait_seconds=0)
        self.assertEqual(result["code"],"FAILED_LOCAL_PROVIDER_PROBE")
        self.assertFalse((self.runtime/"probe.json").exists())

    def test_memory_retry_same_settings_and_profile_pinned(self):
        def memory_then_success(req, folder, **kwargs):
            self.assertEqual((req["size"], req["steps"], req["seed"]), ("512x768",24,42))
            if kwargs["_cpu_profile"] == "standard":
                raise lii.NativeFailure("LII_MEMORY_ALLOCATION_FAILED","fixture allocation failure")
            return self.synthetic(req, folder, **kwargs)
        self.generate.side_effect=memory_then_success
        result=lii_setup.startup_probe(self.root,wait_seconds=0,size="512x768",steps=24)
        self.assertEqual(result["status"],"ready")
        self.assertEqual(result["cpuProfile"],"low-memory")
        self.assertEqual(self.generate.call_count,3)
        record=json.loads((self.runtime/"probe.json").read_text())
        self.assertEqual([x["cpuProfile"] for x in record["execution"]],["low-memory"]*2)
        self.assertTrue(lii_setup.tested(self.runtime,self.config))
        record["execution"][1]["cpuProfile"]="standard"
        (self.runtime/"probe.json").write_text(json.dumps(record))
        self.assertFalse(lii_setup.tested(self.runtime,self.config))

    def test_cap_failure_blocks_without_retry(self):
        self.admit.side_effect=lii.CpuLimitError("fixture limit failed")
        result=lii_setup.startup_probe(self.root,wait_seconds=0,size="512x768",steps=24)
        self.assertEqual(result["code"],"BLOCKED_CPU_LIMIT")
        self.generate.assert_not_called()

    def test_two_allocation_failures_stop_and_preserve_previous(self):
        first=lii_setup.startup_probe(self.root,wait_seconds=0)
        self.generate.reset_mock()
        self.generate.side_effect=lii.NativeFailure("LII_MEMORY_ALLOCATION_FAILED","fixture allocation failure")
        result=lii_setup.startup_probe(self.root,wait_seconds=0,size="512x768",steps=24)
        self.assertEqual(result["code"],"LII_MEMORY_ALLOCATION_FAILED")
        self.assertEqual(self.generate.call_count,2)
        self.assertEqual(lii.digest(self.runtime/"probe.json"),first["probeDigest"])

    def test_unsupported_host_never_dispatches(self):
        with patch("platform.system",return_value="Linux"):
            self.assertEqual(lii_setup.startup_probe(self.root,wait_seconds=0)["code"],"UNVERIFIED_ON_MAC")
        self.generate.assert_not_called()


if __name__ == "__main__":
    unittest.main()
