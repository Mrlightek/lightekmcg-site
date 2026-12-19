import importlib.util
import io
import json
import hashlib
from pathlib import Path
from unittest import TestCase, main, mock
import urllib.error

spec = importlib.util.spec_from_file_location("bootstrap", Path(__file__).with_name("cloud-bootstrap.py"))
bootstrap = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bootstrap)


class BootstrapTest(TestCase):
    def setUp(self):
        self.config = {"endpoint": "https://example.test/gatekeeper/device", "request_id": 7,
                       "bootstrap_token": "a" * 64}
        self.valid = b'{"identifier":"cloud-12345678-1234-1234-1234-123456789abc","token":"' + b"b" * 64 + b'"}'

    def test_wrong_digest_never_installs(self):
        with mock.patch.object(bootstrap.OPENER, "open", return_value=io.BytesIO(b"unreviewed")), mock.patch.object(bootstrap.subprocess, "run") as run, mock.patch.object(bootstrap.subprocess, "check_output") as info:
            with self.assertRaises(ValueError):
                bootstrap.install_package("https://example.test/agent.deb", "a" * 64)
            run.assert_not_called()
            info.assert_not_called()

    def test_pinned_package_installs(self):
        content = b"reviewed"
        with mock.patch.object(bootstrap.OPENER, "open", return_value=io.BytesIO(content)), mock.patch.object(bootstrap.subprocess, "run") as run, mock.patch.object(bootstrap.subprocess, "check_output", return_value="lightek-gatekeeper-agent"):
            bootstrap.install_package("https://example.test/agent.deb", hashlib.sha256(content).hexdigest())
            self.assertEqual(run.call_args.args[0][:2], ["/usr/bin/dpkg", "--install"])

    def test_enrollment_retries_only_pending(self):
        response = io.BytesIO(self.valid)
        response.status = 201
        pending = urllib.error.HTTPError("https://example.test", 409, "pending", {}, None)
        with mock.patch.object(bootstrap.OPENER, "open", side_effect=[pending, response]) as opened, mock.patch.object(bootstrap.time, "sleep"):
            values = bootstrap.exchange(self.config)
            self.assertEqual(values["token"], "b" * 64)
            self.assertEqual(opened.call_count, 2)
            req = opened.call_args.args[0]
            self.assertEqual(req.full_url, "https://example.test/gatekeeper/cloud-bootstrap")
            self.assertEqual(req.get_header("Authorization"), "Bearer " + "a" * 64)

    def test_local_utm_uses_explicit_kind_and_guest_address(self):
        response = io.BytesIO(self.valid)
        response.status = 201
        with mock.patch.object(bootstrap.socket, "socket") as socket, mock.patch.object(bootstrap.OPENER, "open", return_value=response) as opened:
            socket.return_value.__enter__.return_value.getsockname.return_value = ("192.168.64.9", 12345)
            bootstrap.exchange(dict(self.config, kind="local_utm"))
            self.assertEqual(json.loads(opened.call_args.args[0].data),
                             {"request_id": 7, "kind": "local_utm", "guest_ip": "192.168.64.9"})

    def test_provider_request_does_not_send_local_identity(self):
        response = io.BytesIO(self.valid)
        response.status = 201
        with mock.patch.object(bootstrap.OPENER, "open", return_value=response) as opened:
            bootstrap.exchange(self.config)
            self.assertEqual(json.loads(opened.call_args.args[0].data), {"request_id": 7})

    def test_denied_not_retried(self):
        denied = urllib.error.HTTPError("https://example.test", 401, "denied", {}, None)
        with mock.patch.object(bootstrap.OPENER, "open", side_effect=denied) as opened:
            with self.assertRaises(urllib.error.HTTPError):
                bootstrap.exchange(self.config)
            opened.assert_called_once()

    def test_http_rejected(self):
        with self.assertRaises(ValueError):
            bootstrap.exchange(dict(self.config, endpoint="http://example.test/gatekeeper/device"))

    def test_redirect_rejected(self):
        self.assertIsNone(bootstrap.NoRedirect().redirect_request(None, None, 302, None, None, "https://other.test"))


if __name__ == "__main__":
    main()

