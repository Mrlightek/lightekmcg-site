"""Unit acceptance with mocked Gatekeeper and package mutations; no real patching."""
from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import patch, Mock

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import lightek_apt_worker as worker
import lightek_apt_patch as installer
import lightek_device_agent as agent

PIN = "patch=2.7.6-7ubuntu0.24.04.2"


def pending(code="deploy_apt_patch", expiry=None):
    return {"id": 7, "code": code, "nonce": "a" * 48,
            "expires_at": (expiry or datetime.now(timezone.utc) + timedelta(minutes=5)).isoformat()}


class WorkerTest(unittest.TestCase):
    def setUp(self):
        self.env = patch.dict(os.environ, {"LIGHTEK_DEVICE_IDENTIFIER": "synthetic"})
        self.env.start()
        self.addCleanup(self.env.stop)
        for name, value in (("geteuid", 0),):
            mock = patch.object(worker.os, name, return_value=value)
            mock.start()
            self.addCleanup(mock.stop)
        self.pin = patch.object(worker, "authorized_target", return_value=PIN)
        self.pin = self.pin.start()
        self.addCleanup(patch.stopall)
        self.deploy = patch.object(worker, "deployment", return_value={"status": "installed", "target": PIN}).start()
        self.post = patch.object(worker, "post").start()
        patch.object(worker, "collect", return_value={"cpu_percent": 5}).start()

    def test_exact_claim_reports_verified_target(self):
        self.post.side_effect = [{"maintenance_actions": [pending()]},
                                 {"action_id": 7, "patch_target": PIN}, {"ok": True}]
        worker.process()
        self.deploy.assert_called_once()
        self.assertEqual(self.deploy.call_args.args, (PIN,))
        self.assertEqual(self.post.call_args.args[0]["result"], {"status": "installed", "target": PIN})
        self.assertEqual([c.args[0]["method_type"] for c in self.post.call_args_list],
                         ["device_heartbeat", "device_maintenance_claim", "device_maintenance_report"])

    def test_no_pin_does_not_contact_gatekeeper(self):
        self.pin.return_value = None
        worker.process()
        self.post.assert_not_called()
        self.deploy.assert_not_called()

    def test_wrong_target_reports_unavailable(self):
        self.post.side_effect = [{"maintenance_actions": [pending()]},
                                 {"action_id": 7, "patch_target": "sudo=1"}, {"ok": True}]
        worker.process()
        self.deploy.assert_not_called()
        self.assertEqual(self.post.call_args.args[0]["result"], {"status": "unavailable"})

    def test_invalid_expired_and_nonpatch_actions_not_claimed(self):
        self.post.return_value = {"maintenance_actions": [pending("refresh_inventory"),
            pending(expiry=datetime.now(timezone.utc) - timedelta(seconds=1)), dict(pending(), nonce="bad")]}
        worker.process()
        self.post.assert_called_once()
        self.deploy.assert_not_called()

    def test_claim_identity_mismatch_does_not_execute(self):
        self.post.side_effect = [{"maintenance_actions": [pending()]}, {"action_id": 8, "patch_target": PIN}]
        worker.process()
        self.assertEqual(self.post.call_count, 2)
        self.deploy.assert_not_called()

    def test_report_failure_does_not_reexecute(self):
        self.post.side_effect = [{"maintenance_actions": [pending()]}, {"action_id": 7, "patch_target": PIN}, OSError()]
        with self.assertRaises(OSError):
            worker.process()
        self.deploy.assert_called_once()

    def test_revoked_local_pin_after_claim(self):
        self.pin.side_effect = [PIN, None]
        self.post.side_effect = [{"maintenance_actions": [pending()]},
                                 {"action_id": 7, "patch_target": PIN}, {"ok": True}]
        worker.process()
        self.deploy.assert_not_called()

    def test_packaged_unprivileged_agent_does_not_claim_patch(self):
        with patch.dict(os.environ, {"LIGHTEK_APT_PATCH_MODE": "separate_worker"}), \
                patch.object(agent, "collect", return_value={}), \
                patch.object(agent, "post", return_value={"maintenance_actions": [pending()]}) as post, \
                patch.object(agent, "deploy_apt_patch") as deploy:
            agent.report()
            post.assert_called_once()
            deploy.assert_not_called()

    def test_expired_installer_never_runs_package_tools(self):
        with patch.object(installer, "authorized_target", return_value=PIN), patch.object(installer.os, "geteuid", return_value=0), patch.object(installer, "run") as run:
            result = installer.deployment(PIN, expires_at=datetime.now(timezone.utc) - timedelta(seconds=1))
            self.assertEqual(result, {"status": "unavailable"})
            run.assert_not_called()


if __name__ == "__main__":
    unittest.main()
