#!/usr/bin/python3
"""Opt-in root worker for one exact, locally pinned, owner-approved APT action.

No command input, local unprivileged IPC, arbitrary sudo, or automatic retries.
Gatekeeper's consent/claim lifecycle is authoritative.
"""
from datetime import datetime, timezone
import fcntl
import os
from pathlib import Path
import re
import sys
import urllib.error

# The systemd unit uses isolated Python and a root-owned installed directory.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from lightek_apt_patch import authorized_target, deployment
from lightek_device_agent import collect, post

NONCE = re.compile(r"[0-9a-f]{48}\Z")


def process():
    if os.geteuid() != 0 or sys.platform != "linux":
        raise ValueError("Linux root worker required")
    pin = authorized_target()
    if pin is None:
        print("APT worker: no valid local target pin; no actions claimed")
        return
    identifier = os.environ["LIGHTEK_DEVICE_IDENTIFIER"]
    heartbeat = post({"method_type": "device_heartbeat", "identifier": identifier,
                      "health_telemetry": collect()})
    for action in heartbeat.get("maintenance_actions", [])[:10]:
        if not isinstance(action, dict) or action.get("code") != "deploy_apt_patch":
            continue
        action_id = action.get("id")
        nonce = action.get("nonce")
        if (type(action_id) is not int or action_id <= 0 or not isinstance(nonce, str)
                or not NONCE.fullmatch(nonce)):
            continue
        try:
            expires_at = datetime.fromisoformat(action["expires_at"].replace("Z", "+00:00"))
            if expires_at <= datetime.now(timezone.utc):
                continue
        except (AttributeError, KeyError, TypeError, ValueError, OverflowError):
            continue
        credentials = {"identifier": identifier, "action_id": action_id, "nonce": nonce}
        try:
            claim = post({"method_type": "device_maintenance_claim", **credentials})
        except urllib.error.HTTPError as error:
            if error.code in (403, 404, 422):
                continue
            raise
        if claim.get("action_id") != action_id:
            print(f"APT action #{action_id}: claim identity uncertain; reconcile in Gatekeeper")
            return
        result = {"status": "unavailable"}
        if (claim.get("patch_target") == pin and authorized_target() == pin
                and expires_at > datetime.now(timezone.utc)):
            # The existing installer rechecks the local pin, simulates the
            # exact upgrade, disallows removal/other packages and reads dpkg.
            result = deployment(pin, expires_at=expires_at)
        print(f"APT action #{action_id}: {result['status']}; submitting receipt", flush=True)
        post({"method_type": "device_maintenance_report", **credentials, "result": result})
        print(f"APT action #{action_id}: receipt accepted", flush=True)
        return  # One action per invocation; never automatically replay a claim.


def main():
    if len(sys.argv) != 1:
        raise ValueError("This service accepts no arguments")
    if os.geteuid() != 0:
        raise ValueError("Linux root worker required")
    fd = os.open("/run/lightek-apt-patch.lock", os.O_WRONLY | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "a", encoding="ascii") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        process()


if __name__ == "__main__":
    try:
        main()
    except (KeyError, ValueError, RuntimeError, OSError, urllib.error.URLError) as error:
        print("APT worker incomplete: " + type(error).__name__ + "; reconcile any claimed action", file=sys.stderr)
        sys.exit(1)
