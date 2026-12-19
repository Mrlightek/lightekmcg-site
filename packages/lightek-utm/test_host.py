import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import host


class HostTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name)
        image = root / "golden.qcow2"
        image.write_bytes(b"fixture")
        key = "ssh-ed25519 " + "A" * 68
        digest = host.sha256(image)
        self.settings = (image, digest, "/fake/qemu-img", key, root)
        self.plan = {"request_id": 1, "label": "lightek-dev-02", "memory_mib": 2048,
                     "disk_gib": 20, "cpu_count": 2, "image_sha256": digest,
                     "ssh_key_sha256": hashlib.sha256(key.encode()).hexdigest()}
        self.evidence = {"image_sha256": digest, "image_virtual_bytes": 4 * host.GIB,
                         "host_memory_mib": 8192, "free_disk_gib": 80,
                         "ssh_key_sha256": self.plan["ssh_key_sha256"]}

    def test_rejects_non_mac(self):
        with patch.object(host.platform, "system", return_value="Linux"):
            with self.assertRaises(ValueError):
                host.config()

    def test_rejects_extra_fields_and_bad_name(self):
        for plan in (dict(self.plan, command="shell"), dict(self.plan, label="../escape"),
                     dict(self.plan, memory_mib=True), dict(self.plan, disk_gib=100)):
            with self.assertRaises(ValueError):
                host.validate(plan)

    def test_refuses_changed_key_and_insufficient_disk(self):
        with patch.object(host, "preflight", return_value=dict(self.evidence, ssh_key_sha256="b"*64)):
            with self.assertRaises(ValueError):
                host.create(self.plan, self.settings)
        with patch.object(host, "preflight", return_value=dict(self.evidence, free_disk_gib=1)):
            with self.assertRaises(ValueError):
                host.create(self.plan, self.settings)
        self.assertFalse((self.settings[4] / "1").exists())

    def test_no_backing_file(self):
        with patch.object(host, "command", return_value=json.dumps({"format":"qcow2", "virtual-size":1024,
                                                                    "backing-filename":"/secret"})):
            with self.assertRaises(ValueError):
                host.inspect_image("qemu-img", self.settings[0])

    def test_bootstrap_seed_is_private_and_not_in_receipt(self):
        seed_data = []
        bootstrap = {"kind": "local_utm", "request_id": 1, "endpoint": "https://example.test/gatekeeper/device",
                     "package": "https://example.test/agent.deb", "sha256": "a"*64, "bootstrap_token": "b"*64}
        plan = dict(self.plan, bootstrap=bootstrap)
        def fake(args, timeout=30):
            if args[0] == "/fake/qemu-img" and args[1] == "convert":
                Path(args[-1]).write_bytes(b"disk")
            if args[0] == "/usr/bin/hdiutil":
                seed_data.append(json.loads((Path(args[-1]) / "user-data").read_text().split("\n", 1)[1]))
            if host.CREATE in args:
                return "5f7b6850-f9f1-4528-a9d8-bf13f1ff005f"
            if host.START in args:
                return "started"
            return ""
        with patch.object(host, "preflight", return_value=self.evidence), \
             patch.object(host, "inspect_image", return_value=20 * host.GIB), \
             patch.object(host, "command", side_effect=fake):
            receipt = host.create(plan, self.settings)
        self.assertEqual(json.loads(seed_data[0]["write_files"][0]["content"]), bootstrap)
        self.assertEqual(seed_data[0]["write_files"][0]["permissions"], "0600")
        self.assertIn("cloud-bootstrap", seed_data[0]["write_files"][1]["content"])
        self.assertNotIn(bootstrap["bootstrap_token"], json.dumps(receipt))
        self.assertFalse((self.settings[4] / "1" / "seed").exists())

    def test_invalid_bootstrap_fields_rejected(self):
        data = {"kind": "local_utm", "request_id": 1, "endpoint": "https://example.test/gatekeeper/device",
                "package": "https://example.test/agent.deb", "sha256": "a"*64, "bootstrap_token": "b"*64}
        for altered in (dict(data, request_id=2), dict(data, endpoint="http://example.test/gatekeeper/device"),
                        dict(data, command="shell"), dict(data, bootstrap_token="wrong")):
            with self.assertRaises(ValueError):
                host.validate(dict(self.plan, bootstrap=altered))

    def test_creation_receipt_and_no_repeat(self):
        commands = []
        def fake(args, timeout=30):
            commands.append(args)
            if args[0] == "/fake/qemu-img" and args[1] == "convert":
                Path(args[-1]).write_bytes(b"disk")
            if host.CREATE in args:
                return "5f7b6850-f9f1-4528-a9d8-bf13f1ff005f"
            if host.START in args:
                return "started"
            return ""
        with patch.object(host, "preflight", return_value=self.evidence), \
             patch.object(host, "inspect_image", return_value=20 * host.GIB), \
             patch.object(host, "command", side_effect=fake):
            result = host.create(self.plan, self.settings)
            self.assertEqual(result["state"], "started")
            self.assertFalse(result["guest_enrollment_verified"])
            self.assertEqual(host.sha256(self.settings[0]), self.plan["image_sha256"])
            seed = self.settings[4] / "1" / "seed" / "user-data"
            user_data = json.loads(seed.read_text().split("\n", 1)[1])
            self.assertFalse(user_data["ssh_pwauth"])
            self.assertTrue(user_data["users"][0]["lock_passwd"])
            before = len(commands)
            with self.assertRaises(FileExistsError):
                host.create(self.plan, self.settings)
            self.assertEqual(len(commands), before)


if __name__ == "__main__":
    unittest.main()

