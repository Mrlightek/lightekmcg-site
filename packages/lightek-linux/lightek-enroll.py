#!/usr/bin/python3 -I
"""One-time enrollment; never store credentials in a golden disk."""
import fcntl
import getpass
import json
import os
from pathlib import Path
import pwd
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.parse

CONFIG = Path("/etc/lightek-agent")
AGENT = Path("/opt/lightek-agent/lightek_device_agent.py")


def validate(url, identifier, token):
    parsed = urllib.parse.urlsplit(url)
    if (not re.fullmatch(r"https://[A-Za-z0-9.:\[\]-]+/gatekeeper/device", url)
            or not parsed.hostname or parsed.username or parsed.password):
        raise ValueError("An explicit HTTPS Gatekeeper endpoint is required")
    # Validate port before asking the agent to make the network request.
    _ = parsed.port
    for value in (identifier, token):
        if not value or len(value) > 512 or any(ord(ch) < 33 or ord(ch) > 126 for ch in value):
            raise ValueError("Invalid enrollment credential")


def main():
    if os.geteuid() != 0:
        raise ValueError("Run sudo lightek-enroll from an interactive terminal")
    automatic = sys.argv[1:] == ["--bootstrap"]
    if not automatic and (len(sys.argv) != 1 or not sys.stdin.isatty() or not sys.stderr.isatty()):
        raise ValueError("Enrollment requires an interactive terminal or approved bootstrap")
    if CONFIG.exists() or CONFIG.is_symlink():
        raise ValueError("Configuration already exists; use the existing enrollment or reviewed credential repair")
    if automatic:
        values = json.loads(sys.stdin.read(4096))
        url, identifier, token = (values[key] for key in ("endpoint", "identifier", "token"))
        if not all(isinstance(value, str) for value in (url, identifier, token)):
            raise ValueError("Invalid bootstrap credentials")
    else:
        url = input("Gatekeeper HTTPS device URL: ").strip()
        identifier = input("Device identifier: ").strip()
        token = getpass.getpass("Device enrollment token: ")
    validate(url, identifier, token)
    account = pwd.getpwnam("lightek-agent")
    if not account.pw_uid or not account.pw_gid:
        raise ValueError("Invalid service account")
    env = {"PATH": "/usr/bin:/bin", "LIGHTEK_DEVICE_URL": url,
           "LIGHTEK_DEVICE_IDENTIFIER": identifier, "LIGHTEK_DEVICE_TOKEN": token}
    stage = Path(tempfile.mkdtemp(prefix=".lightek-enroll-", dir="/etc"))
    try:
        for name, value in (("identifier", identifier), ("token", token),
                            ("endpoint.env", "LIGHTEK_DEVICE_URL=" + url)):
            with os.fdopen(os.open(stage / name, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as dest:
                dest.write(value + "\n")
        subprocess.run(["/usr/bin/python3", str(AGENT), "--enroll"], env=env,
                       user=account.pw_uid, group=account.pw_gid, extra_groups=[],
                       check=True, timeout=60)
        # Do not replace credentials from another administrator.
        if CONFIG.exists() or CONFIG.is_symlink():
            raise ValueError("Concurrent enrollment detected; review server registration")
        stage.rename(CONFIG)
    finally:
        if stage.exists():
            shutil.rmtree(stage)
    subprocess.run(["systemctl", "enable", "--now", "lightek-agent.timer"], check=True)
    print("Enrollment accepted; heartbeat scheduled. Verify fresh evidence in Gatekeeper.")


if __name__ == "__main__":
    try:
        if os.geteuid() != 0:
            raise ValueError("Run sudo lightek-enroll from an interactive terminal")
        with os.fdopen(os.open("/run/lightek-enrollment.lock", os.O_WRONLY | os.O_CREAT | os.O_NOFOLLOW, 0o600), "a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            main()
    except (ValueError, OSError, subprocess.SubprocessError, KeyError) as exc:
        print("Enrollment incomplete: " + type(exc).__name__, file=sys.stderr)
        if isinstance(exc, ValueError) and sys.argv[1:] != ["--bootstrap"]:
            print(str(exc), file=sys.stderr)
        sys.exit(1)
