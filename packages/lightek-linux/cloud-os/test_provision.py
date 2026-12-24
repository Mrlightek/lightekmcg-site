import json
from pathlib import Path
import tempfile
import unittest
from provision_secrets import provision

class TestProvision(unittest.TestCase):
    def test_independent_and_idempotent(self):
        with tempfile.TemporaryDirectory() as tmp:
            a, b = Path(tmp) / "a", Path(tmp) / "b"
            provision(a)
            provision(b)
            before = {p.name: p.read_bytes() for p in a.iterdir()}
            provision(a)
            self.assertEqual(before, {p.name: p.read_bytes() for p in a.iterdir()})
            self.assertNotEqual(before["cloud-lab-secrets.json"], (b / "cloud-lab-secrets.json").read_bytes())
            for p in a.iterdir():
                self.assertEqual(p.stat().st_mode & 0o777, 0o600)
            site = before["site.env"].decode()
            for flag in ("STUDIO_CLOUD_HOST_MODE=mac_vm", "STUDIO_CLOUD_BACKBONE=0", "LLM_ENABLED=false", "STUDIO_CPU_RENDER_SLOTS=1"):
                self.assertIn(flag + "\n", site)
            self.assertNotIn("MINIO_ROOT_", site)
            self.assertNotIn(json.loads(before["cloud-lab-secrets.json"])["minio_root_password"], site)

    def test_existing_install_conflict(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "site.env"
            path.write_text("existing")
            with self.assertRaises(RuntimeError):
                provision(tmp)
            self.assertEqual(path.read_text(), "existing")

    def test_modified_config_conflict(self):
        with tempfile.TemporaryDirectory() as tmp:
            provision(tmp)
            path = Path(tmp) / "site.env"
            path.write_text("modified")
            with self.assertRaises(RuntimeError):
                provision(tmp)
            self.assertEqual(path.read_text(), "modified")

if __name__ == "__main__":
    unittest.main()
