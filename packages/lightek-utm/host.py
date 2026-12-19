#!/usr/bin/env python3
"""Local development Mac VM executor. No remote shell or provider credentials."""
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import shutil
import ssl
import subprocess
import sys
import uuid
from urllib.parse import urlsplit

GIB = 1024 ** 3
LABEL = re.compile(r"[a-z0-9][a-z0-9-]{2,31}")
DIGEST = re.compile(r"[a-f0-9]{64}")
CREATE = '''on run argv
    set vmName to item 1 of argv
    set ramSize to (item 2 of argv) as integer
    set cpuCount to (item 3 of argv) as integer
    set diskImage to POSIX file (item 4 of argv)
    set seedImage to POSIX file (item 5 of argv)
    tell application "UTM"
        if (count of (every virtual machine whose name is vmName)) is not 0 then error "VM name already exists"
        set vm to make new virtual machine with properties {backend:qemu, configuration:{name:vmName, architecture:"x86_64", memory:ramSize, cpu cores:cpuCount, hypervisor:true, uefi:true, directory share mode:none, drives:{{removable:false, interface:VirtIO, source:diskImage}, {removable:true, interface:IDE, source:seedImage}}, network interfaces:{{mode:shared}}}}
        return id of vm
    end tell
end run'''
START = '''on run argv
    set vmId to item 1 of argv
    tell application "UTM"
        set vm to virtual machine id vmId
        if status of vm is not stopped then error "VM is not stopped"
        start vm
        return (status of vm) as text
    end tell
end run'''
VERSION = 'tell application "UTM" to return UTM version'


def command(args, timeout=30):
    # No shell or inherited stdout/stderr; do not leak external command diagnostics.
    return subprocess.run(args, check=True, capture_output=True, text=True,
                          timeout=timeout).stdout.strip()


def sha256(path):
    result = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            result.update(block)
    return result.hexdigest()


def config():
    if platform.system() != "Darwin" or platform.machine() != "x86_64" or os.geteuid() == 0:
        raise ValueError("Intel macOS user session required")
    if os.environ.get("LIGHTEK_UTM_LOCAL_ENABLED") != "1":
        raise ValueError("Local UTM disabled")
    image = Path(os.environ["LIGHTEK_UTM_IMAGE"]).expanduser().resolve(strict=True)
    digest = os.environ["LIGHTEK_UTM_IMAGE_SHA256"]
    tool = Path(os.environ["LIGHTEK_UTM_QEMU_IMG"]).expanduser().resolve(strict=True)
    keyfile = Path(os.environ["LIGHTEK_UTM_SSH_PUBLIC_KEY"]).expanduser().resolve(strict=True)
    key = keyfile.read_text(encoding="ascii").strip()
    if not image.is_file() or not DIGEST.fullmatch(digest) or not tool.is_file() or not os.access(tool, os.X_OK):
        raise ValueError("Reviewed image and qemu-img required")
    if not re.fullmatch(r"ssh-ed25519 [A-Za-z0-9+/=]{40,100}(?: [^\r\n]{0,150})?", key):
        raise ValueError("An Ed25519 public key is required")
    # Only the key type and base64, never an arbitrary cloud-init expression.
    key = " ".join(key.split()[:2])
    root = Path.home() / "Library" / "Application Support" / "Lightek" / "UTM"
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    if root.is_symlink() or root.stat().st_uid != os.getuid() or root.stat().st_mode & 0o077:
        raise ValueError("UTM work directory must be private")
    return image, digest, str(tool), key, root


def validate(plan):
    if set(plan) - {"bootstrap"} != {"request_id", "label", "memory_mib", "disk_gib", "cpu_count", "image_sha256", "ssh_key_sha256"}:
        raise ValueError("Unexpected plan fields")
    if not isinstance(plan["label"], str) or not LABEL.fullmatch(plan["label"]):
        raise ValueError("Invalid server name")
    limits = {"request_id": (1, 2**63-1), "memory_mib": (1024, 4096),
              "disk_gib": (10, 64), "cpu_count": (1, 4)}
    for key, (low, high) in limits.items():
        if type(plan[key]) is not int or not low <= plan[key] <= high:
            raise ValueError("Invalid resource size")
    if any(not isinstance(plan[k], str) or not DIGEST.fullmatch(plan[k]) for k in ("image_sha256", "ssh_key_sha256")):
        raise ValueError("Invalid image digest")
    if "bootstrap" in plan:
        bootstrap = plan["bootstrap"]
        if not isinstance(bootstrap, dict) or set(bootstrap) - {"ca_sha256"} != {"kind", "request_id", "endpoint", "package", "sha256", "bootstrap_token"}:
            raise ValueError("Unexpected bootstrap fields")
        if bootstrap["kind"] != "local_utm" or bootstrap["request_id"] != plan["request_id"]:
            raise ValueError("Invalid enrollment identity")
        for field in ("sha256", "bootstrap_token") + (("ca_sha256",) if "ca_sha256" in bootstrap else ()):
            if not isinstance(bootstrap[field], str) or not DIGEST.fullmatch(bootstrap[field]):
                raise ValueError("Invalid bootstrap digest")
        for field in ("endpoint", "package"):
            value = bootstrap[field]
            if not isinstance(value, str) or not re.fullmatch(r"https://[A-Za-z0-9.:-]+/[A-Za-z0-9._/~+-]+", value):
                raise ValueError("Expected reviewed HTTPS URLs")
            parsed = urlsplit(value)
            if not parsed.hostname or parsed.username or (field == "endpoint" and parsed.path != "/gatekeeper/device"):
                raise ValueError("Invalid enrollment endpoint")


def inspect_image(tool, image):
    data = json.loads(command([tool, "info", "--output=json", str(image)]))
    if data.get("format") != "qcow2" or data.get("backing-filename") or data.get("full-backing-filename") or data.get("encrypted") or data.get("format-specific", {}).get("data", {}).get("data-file"):
        raise ValueError("A standalone unencrypted QCOW2 is required")
    if type(data.get("virtual-size")) is not int or data["virtual-size"] <= 0:
        raise ValueError("Invalid image size")
    return data["virtual-size"]


def preflight(settings):
    image, digest, tool, key, root = settings
    if sha256(image) != digest:
        raise ValueError("Image checksum mismatch")
    size = inspect_image(tool, image)
    version = command(["/usr/bin/osascript", "-e", VERSION])
    if not re.fullmatch(r"[0-9][0-9A-Za-z. ()-]{0,60}", version):
        raise ValueError("UTM version not available")
    memory = int(command(["/usr/sbin/sysctl", "-n", "hw.memsize"]))
    return {"image_sha256": digest, "image_virtual_bytes": size, "utm_version": version,
            "host_memory_mib": memory // 1024**2, "free_disk_gib": shutil.disk_usage(root).free // GIB,
            "ssh_key_sha256": hashlib.sha256(key.encode()).hexdigest()}


def create(plan, settings):
    validate(plan)
    image, digest, tool, key, root = settings
    evidence = preflight(settings)
    if plan["image_sha256"] != digest or plan["ssh_key_sha256"] != evidence["ssh_key_sha256"] or plan["memory_mib"] > evidence["host_memory_mib"] // 2:
        raise ValueError("Image or host capacity changed")
    if plan["disk_gib"] * GIB < evidence["image_virtual_bytes"] or evidence["free_disk_gib"] < 2 * plan["disk_gib"] + 2:
        raise ValueError("Insufficient disk capacity")
    # Exclusive, retained job directory prevents retry after an ambiguous host result.
    job = root / str(plan["request_id"])
    job.mkdir(mode=0o700)
    staged = job / "source.qcow2"
    shutil.copyfile(image, staged)
    if sha256(staged) != digest:
        raise ValueError("Staged image checksum mismatch")
    disk = job / "server.qcow2"
    inspect_image(tool, staged)
    command([tool, "convert", "-f", "qcow2", "-O", "qcow2", str(staged), str(disk)], timeout=300)
    staged.unlink()
    command([tool, "resize", "-f", "qcow2", str(disk), str(plan["disk_gib"] * GIB)])
    if inspect_image(tool, disk) != plan["disk_gib"] * GIB:
        raise ValueError("Disk resize not verified")
    seed_dir = job / "seed"
    seed_dir.mkdir(mode=0o700)
    # JSON is a valid cloud-config YAML subset. No password or durable device token.
    (seed_dir / "meta-data").write_text(json.dumps({"instance-id": "lightek-" + str(uuid.uuid4()),
                                                  "local-hostname": plan["label"]}), encoding="utf-8")
    cloud = {
        "users": [{"name": "lightek-admin", "groups": ["sudo"], "shell": "/bin/bash",
                   "lock_passwd": True, "sudo": ["ALL=(ALL) NOPASSWD:ALL"],
                   "ssh_authorized_keys": [key]}],
        "ssh_pwauth": False, "disable_root": True, "growpart": {"mode": "auto", "devices": ["/"]},
        "resize_rootfs": True}
    if "bootstrap" in plan:
        script = Path(__file__).resolve().parent.parent / "lightek-linux" / "cloud-bootstrap.py"
        config_path = "/root/.lightek-bootstrap.json"
        payload = dict(plan["bootstrap"])
        if "ca_sha256" in payload:
            ca_path = Path(os.environ["LIGHTEK_UTM_BOOTSTRAP_CA"])
            ca = ca_path.read_bytes()
            if len(ca) > 16384 or hashlib.sha256(ca).hexdigest() != payload.pop("ca_sha256"):
                raise ValueError("Reviewed development CA changed")
            pem = ca.decode("ascii").strip()
            if not re.fullmatch(r"-----BEGIN CERTIFICATE-----\s+[A-Za-z0-9+/=\r\n]+-----END CERTIFICATE-----", pem):
                raise ValueError("Expected one PEM certificate")
            ssl.PEM_cert_to_DER_cert(pem)
            cloud["ca_certs"] = {"trusted": [pem]}
        cloud["write_files"] = [
            {"path": config_path, "permissions": "0600", "content": json.dumps(payload)},
            {"path": "/root/.lightek-bootstrap.py", "permissions": "0700", "content": script.read_text(encoding="utf-8")}]
        cloud["runcmd"] = [["/usr/bin/python3", "-I", "/root/.lightek-bootstrap.py", config_path]]
    (seed_dir / "user-data").write_text("#cloud-config\n" + json.dumps(cloud), encoding="utf-8")
    seed = job / "seed.iso"
    command(["/usr/bin/hdiutil", "makehybrid", "-iso", "-joliet", "-default-volume-name",
             "cidata", "-o", str(seed), str(seed_dir)], timeout=60)
    if "bootstrap" in plan:
        shutil.rmtree(seed_dir)
    vm_id = str(uuid.UUID(command(["/usr/bin/osascript", "-e", CREATE, plan["label"],
                                   str(plan["memory_mib"]), str(plan["cpu_count"]), str(disk), str(seed)],
                                  timeout=300)))
    # Retain ID before attempting startup. Never create again or delete on failure.
    receipt = {"vm_id": vm_id, "request_id": plan["request_id"], "state": "created",
               "guest_enrollment_verified": False}
    (job / "receipt.json").write_text(json.dumps(receipt), encoding="utf-8")
    state = command(["/usr/bin/osascript", "-e", START, vm_id], timeout=60)
    if state not in ("starting", "started"):
        raise ValueError("Unexpected UTM start state")
    receipt["state"] = state
    (job / "receipt.json").write_text(json.dumps(receipt), encoding="utf-8")
    return receipt


def main():
    os.umask(0o077)
    settings = config()
    if sys.argv[1:] == ["preflight"]:
        return preflight(settings)
    if sys.argv[1:] == ["create"]:
        return create(json.loads(sys.stdin.read(4096)), settings)
    raise ValueError("Unsupported operation")


if __name__ == "__main__":
    try:
        print(json.dumps(main()))
    except (ValueError, KeyError, TypeError, OSError, subprocess.SubprocessError):
        print("Local UTM operation incomplete; inspect the existing request and host before retrying", file=sys.stderr)
        sys.exit(1)

