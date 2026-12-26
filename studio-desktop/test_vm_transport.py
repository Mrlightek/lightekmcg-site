"""Transport contract tests; fixtures are not engine acceptance evidence."""
import hashlib
import io
import json
import os
from pathlib import Path
import tarfile
import tempfile
import unittest
from unittest.mock import patch
from film import vm_transport as vm


class CloudOSTransportTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.folder = Path(self.temp.name)
        self.config = dict(port=2222, identityFile=str(self.folder/"key"),
                           knownHostsFile=str(self.folder/"hosts"), sourceRevision="a"*40)
        for key in ("identityFile", "knownHostsFile"):
            Path(self.config[key]).touch(mode=0o600)
        self.path = self.folder/"config.json"
        self.path.write_text(json.dumps(self.config))
        self.target = dict(provider="cloud-os-utm", sourceRevision="a"*40,
                           system="Linux", architecture="x86_64", contracts=vm.fingerprints())

    def test_stage_archive_identity_and_completeness(self):
        meta=dict(job="c"*32,project="project",revision=1,commit="d"*64,time=0,mode="still")
        (self.folder/"job.json").write_text(json.dumps(meta))
        def archive(mode, preview=True, time=0, master=False):
            files={"receipt.json":json.dumps(dict(provider="stage",mode=mode,time=time,
                    renderer="Studio WebGL stage · EGL",delivery={})).encode()}
            if preview:files["preview.png"]=b"transport fixture"
            if master:files["master.mp4"]=b"transport fixture"
            manifest=dict(target=self.target,inputSHA256="e"*64,
                          files={n:dict(size=len(b),sha256=hashlib.sha256(b).hexdigest()) for n,b in files.items()},
                          stageContracts=vm.stage_fingerprints(mode))
            files["vm-manifest.json"]=json.dumps(manifest).encode()
            stream=io.BytesIO()
            with tarfile.open(fileobj=stream,mode="w") as t:
                for n,b in files.items():
                    info=tarfile.TarInfo(n);info.size=len(b);t.addfile(info,io.BytesIO(b))
            stream.seek(0);return stream
        for wrong,mode in ((archive("still",preview=False),"still"),(archive("still",time=1),"still"),(archive("clip"),"clip")):
            with self.assertRaises(ValueError):
                vm.import_render(wrong,self.folder,self.config,mode,expected_input="e"*64,stage=True)
            self.assertFalse((self.folder/"receipt.json").exists())
        vm.import_render(archive("still"),self.folder,self.config,"still",expected_input="e"*64,stage=True)
        receipt=json.loads((self.folder/"receipt.json").read_text())
        self.assertEqual(receipt["commit"],meta["commit"])
        self.assertEqual(receipt["executionTarget"]["provider"],"cloud-os-utm")

    def test_config_disabled_and_explicit_missing(self):
        with patch.dict(os.environ, {"HOME":str(self.folder)}, clear=True):
            self.assertIsNone(vm.configuration())
        with patch.dict(os.environ, {"LIGHTEK_FILM_VM_CONFIG":str(self.folder/"missing")}, clear=True):
            with self.assertRaises(ValueError):
                vm.configuration()

    def test_strict_local_ssh(self):
        with patch.dict(os.environ, {"LIGHTEK_FILM_VM_CONFIG":str(self.path)}):
            config=vm.configuration()
        command=vm.ssh_command(config)
        self.assertIn("lightek-admin@127.0.0.1",command)
        self.assertIn("StrictHostKeyChecking=yes",command)
        self.assertIn("ForwardAgent=no",command)
        self.assertIn("ClearAllForwardings=yes",command)
        compile(vm.GUEST,"guest","exec")

    def test_invalid_configuration(self):
        for bad in (dict(self.config,port=22),dict(self.config,host="remote"),dict(self.config,sourceRevision="main")):
            self.path.write_text(json.dumps(bad))
            with patch.dict(os.environ, {"LIGHTEK_FILM_VM_CONFIG":str(self.path)}):
                with self.assertRaises(ValueError): vm.configuration()

    def test_provenance(self):
        vm.target_check(self.target,self.config)
        for target in (dict(self.target,system="Darwin"),dict(self.target,sourceRevision="b"*40),dict(self.target,contracts={})):
            with self.assertRaises(ValueError): vm.target_check(target,self.config)

    def archive(self, *, wrong_hash=False, extra=None, wrong_target=False, link=False):
        files={name:b"transport-test-fixture" for name in ("preview.png","master.exr","timeline.otio","materials.mtlx")}
        files["receipt.json"]=b'{"renderer":"TEST_FIXTURE_NOT_ENGINE_OUTPUT"}'
        manifest=dict(target=dict(self.target,system="Darwin") if wrong_target else self.target,
                      files={n:dict(size=len(b),sha256=hashlib.sha256(b).hexdigest()) for n,b in files.items()})
        if wrong_hash: manifest["files"]["preview.png"]["sha256"]="0"*64
        files["vm-manifest.json"]=json.dumps(manifest).encode()
        if extra: files[extra]=b"not allowed"
        output=io.BytesIO()
        with tarfile.open(fileobj=output,mode="w") as t:
            for name,data in files.items():
                info=tarfile.TarInfo(name);info.size=len(data)
                if link and name=="preview.png":
                    info.type=tarfile.SYMTYPE;info.linkname="/etc/passwd";info.size=0
                t.addfile(info,io.BytesIO(data))
        output.seek(0)
        return output

    def test_checked_publication(self):
        vm.import_render(self.archive(),self.folder,self.config,"still")
        receipt=json.loads((self.folder/"receipt.json").read_text())
        self.assertEqual(receipt["executionTarget"],{**self.target,"connectionId":vm.connection_id(self.config)})
        self.assertEqual((self.folder/"preview.png").read_bytes(),b"transport-test-fixture")

    def test_reject_bad_archive_without_completion(self):
        for kwargs in (dict(wrong_hash=True),dict(extra="../escape"),dict(wrong_target=True),dict(link=True)):
            with self.assertRaises(ValueError):
                vm.import_render(self.archive(**kwargs),self.folder,self.config,"still")
            self.assertFalse((self.folder/"receipt.json").exists())

    def test_wrong_input_receipt_rejected(self):
        with self.assertRaises(ValueError):
            vm.import_render(self.archive(),self.folder,self.config,"still",expected_input="a"*64)
        self.assertFalse((self.folder/"receipt.json").exists())

    def test_clip_requires_real_mp4_artifact(self):
        with self.assertRaises(ValueError):
            vm.import_render(self.archive(),self.folder,self.config,"clip")
        self.assertFalse((self.folder/"receipt.json").exists())


    def test_configure_checks_guest_before_persisting(self):
        env={"HOME":str(self.folder)}
        target=self.folder/".lightek-studio"/"film-vm.json"
        with patch.dict(os.environ,env,clear=True):
            with patch.object(vm,"call",side_effect=ValueError("Guest not available")):
                with self.assertRaises(ValueError):vm.configure_selection(self.config)
            self.assertFalse(target.exists())
            with patch.object(vm,"call",return_value={"target":self.target,"result":{}}) as call:
                result=vm.configure_selection(self.config)
                call.assert_called_once()
                self.assertTrue(result["configured"])
                self.assertEqual(result["executionTarget"],self.target)
                self.assertEqual(target.stat().st_mode&0o777,0o600)
                self.assertEqual(vm.configuration(),self.config)
            self.assertFalse(vm.configure_selection(None)["configured"])
            self.assertFalse(target.exists())

    def test_managed_provider_cannot_be_changed(self):
        with patch.dict(os.environ,{"LIGHTEK_FILM_VM_CONFIG":str(self.path)}):
            self.assertTrue(vm.selection()["managed"])
            with self.assertRaises(ValueError):vm.configure_selection(None)

    def test_private_ssh_material_permissions(self):
        for name in ("identityFile","knownHostsFile"):
            path=Path(self.config[name])
            path.chmod(0o666)
            with self.assertRaises(ValueError):vm.validate_config(self.config)
            path.chmod(0o600)
        with self.assertRaises(ValueError):vm.validate_config(dict(self.config,identityFile="relative"))

    def test_direction_supported_is_explicit(self):
        self.assertTrue(vm.direction_supported(dict(engine="Bullet",target="auto",look=None,mode="still")))
        self.assertTrue(vm.direction_supported(dict(production3D=True,mode="clip")))
        self.assertTrue(vm.direction_supported(dict(mode="clip",portrait=True)))
        self.assertTrue(vm.direction_supported(dict(mode="clip",portrait=True,refine=True,lpi=True)))
        self.assertTrue(vm.direction_supported(dict(mode="still",lpiRecipe="lpi.recipe.test",lpi=True,registry="a"*64,master=False)))
        for task in (dict(mode="clip",refine=True),dict(mode="still",lpiRecipe=True)):
            self.assertFalse(vm.direction_supported(task))

    def test_guest_checkpoint_is_revision_bound(self):
        guest=vm.guest_ext
        meta=dict(job="1"*32,project="project",revision=2,commit="a"*32,sourceRevision="b"*40)
        store=guest.store_root(self.folder)
        folder=guest.create_job(store,meta,{"portraitBrief":{}},{"mode":"clip","portrait":True})
        for name in ("portrait.ltkstudio","mix.wav"):(folder/name).write_bytes(b"fixture")
        self.assertEqual(guest.portrait_checkpoint(store,meta["job"],meta),{"job":meta["job"],"mode":"resumePrepared"})
        with self.assertRaises(ValueError):guest.portrait_checkpoint(store,meta["job"],dict(meta,revision=3))
        with self.assertRaises(ValueError):guest.read_job(store,"../escape",meta)

    def test_guest_frame_corruption(self):
        guest=vm.guest_ext
        meta=dict(job="2"*32,project="project",revision=1,commit="a"*32,sourceRevision="b"*40)
        folder=guest.create_job(guest.store_root(self.folder),meta,{},{"mode":"clip","portrait":True})
        hashes=[hashlib.sha256(b"frame").hexdigest()]
        (folder/"production.ready").write_text(json.dumps({"lpi":{"frameHashes":hashes}}))
        (folder/"resolved").mkdir()
        frame=folder/"resolved"/"frame-0000.png"
        frame.write_bytes(b"frame")
        self.assertEqual(guest.frame_check(folder.parent,folder.name,meta,hashes)["corruptFrames"],[])
        frame.write_bytes(b"corrupt")
        self.assertEqual(guest.frame_check(folder.parent,folder.name,meta,hashes)["corruptFrames"],[0])

    def test_dialogue_uses_local_provider_and_preserves_source(self):
        from film.vm_dialogue import resolve
        source={"scenes":[{"heading":"INT. ROOM","actions":[],"dialogue":[{"speaker":s,"brief":"a test","text":"draft"} for s in ("A","B","A")]}]}
        with patch("nevaeh_director.draft_exchange",return_value=["one","two","three"]) as draft:
            result,trace=resolve(source)
            draft.assert_called_once()
        self.assertEqual([c["text"] for c in result["scenes"][0]["dialogue"]],["one","two","three"])
        self.assertEqual(source["scenes"][0]["dialogue"][0]["text"],"draft")
        self.assertEqual(len(trace["exchanges"]),1)
        with patch("nevaeh_director.draft_exchange",side_effect=ValueError("offline")):
            with self.assertRaises(ValueError):resolve(source)

    def test_auto_repair_requires_boolean(self):
        self.assertTrue(vm.validate_config(dict(self.config,autoRepair=True))["autoRepair"])
        with self.assertRaises(ValueError):vm.validate_config(dict(self.config,autoRepair="true"))

    def test_production_does_not_publish_render_receipt_directly(self):
        with self.assertRaises(ValueError):
            vm.import_render(self.archive(),self.folder,self.config,"clip",dict(mode="clip",production3D=True))
        self.assertFalse((self.folder/"receipt.json").exists())
        self.assertFalse((self.folder/"production.ready").exists())


if __name__=="__main__":
    unittest.main()

