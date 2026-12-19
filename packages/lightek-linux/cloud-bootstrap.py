#!/usr/bin/python3
"""First boot of an explicitly approved Gatekeeper Ubuntu allocation."""
import hashlib
import json
import os
from pathlib import Path
import re
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from urllib.parse import urlsplit


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


# Do not inherit a proxy that might capture the bootstrap credential.
OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())


def https_url(value):
    url = urlsplit(value)
    if (url.scheme != "https" or not url.hostname or url.username or url.password
            or url.query or url.fragment):
        raise ValueError("Invalid reviewed HTTPS URL")
    return url


def install_package(url, sha256):
    https_url(url)
    if not re.fullmatch(r"[0-9a-f]{64}", sha256):
        raise ValueError("Invalid package digest")
    with tempfile.TemporaryDirectory(prefix="lightek-bootstrap-") as folder:
        package = Path(folder) / "agent.deb"
        digest = hashlib.sha256()
        size = 0
        with OPENER.open(url, timeout=30) as source, package.open("wb") as dest:
            while chunk := source.read(65536):
                size += len(chunk)
                if size > 32 * 1024 * 1024:
                    raise ValueError("Agent package too large")
                digest.update(chunk)
                dest.write(chunk)
        if digest.hexdigest() != sha256:
            raise ValueError("Agent package digest mismatch")
        name = subprocess.check_output(["/usr/bin/dpkg-deb", "-f", str(package), "Package"], text=True).strip()
        if name != "lightek-gatekeeper-agent":
            raise ValueError("Unexpected package")
        subprocess.run(["/usr/bin/dpkg", "--install", str(package)], check=True, timeout=120)


def exchange(config):
    endpoint = config["endpoint"]
    url = https_url(endpoint)
    if url.path != "/gatekeeper/device" or not re.fullmatch(r"[0-9a-f]{64}", config["bootstrap_token"]):
        raise ValueError("Invalid bootstrap configuration")
    request_id = config["request_id"]
    if type(request_id) is not int or request_id < 1:
        raise ValueError("Invalid request ID")
    payload = {"request_id": request_id}
    if config.get("kind") == "local_utm":
        # Choose the guest IPv4 interface used to reach the reviewed backend.
        # This is inventory, not proof of the VM's physical identity.
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as conn:
            conn.connect((url.hostname, url.port or 443))
            payload.update(kind="local_utm", guest_ip=conn.getsockname()[0])
    elif "kind" in config:
        raise ValueError("Unsupported bootstrap kind")
    req = urllib.request.Request(endpoint.removesuffix("/device") + "/cloud-bootstrap",
        data=json.dumps(payload).encode(), method="POST",
        headers={"Authorization": "Bearer " + config["bootstrap_token"], "Content-Type": "application/json"})
    # Only an explicit pending response can be retried. A lost success cannot
    # be distinguished from a consumed credential; require reviewed repair.
    for attempt in range(60):
        try:
            with OPENER.open(req, timeout=15) as response:
                if response.status != 201:
                    raise ValueError("Unexpected bootstrap response")
                values = json.loads(response.read(4096))
                if not re.fullmatch(r"cloud-[0-9a-f-]{36}", values["identifier"]) or not re.fullmatch(r"[0-9a-f]{64}", values["token"]):
                    raise ValueError("Invalid returned credentials")
                return {"endpoint": endpoint, "identifier": values["identifier"], "token": values["token"]}
        except urllib.error.HTTPError as error:
            if error.code != 409 or attempt == 59:
                raise
            time.sleep(5)
    raise ValueError("Bootstrap timed out")


def main(path):
    if os.geteuid() != 0 or Path("/etc/lightek-agent").exists():
        raise ValueError("Unconfigured root guest required")
    config = json.loads(path.read_text(encoding="utf-8"))
    https_url(config["endpoint"])
    install_package(config["package"], config["sha256"])
    values = exchange(config)
    path.unlink()
    subprocess.run(["/usr/bin/lightek-enroll", "--bootstrap"],
                   input=json.dumps(values), text=True, check=True, timeout=120)
    print("Gatekeeper first boot completed; await authenticated heartbeat.")


if __name__ == "__main__":
    try:
        main(Path(sys.argv[1]))
    except (KeyError, ValueError, TypeError, OSError, subprocess.SubprocessError) as error:
        print("Gatekeeper first boot incomplete: " + type(error).__name__ + "; review the original provisioning receipt", file=sys.stderr)
        sys.exit(1)

