#!/usr/bin/env python3
"""Create independent lab credentials once; never overwrite an existing lab."""
import base64
import json
import os
from pathlib import Path
import secrets
import tempfile

def create_once(path, content):
    if path.exists():
        if path.is_symlink() or path.read_bytes() != content or path.stat().st_mode & 0o077:
            raise RuntimeError(f"Conflicting private configuration: {path}")
        return
    fd, name = tempfile.mkstemp(dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(content)
            stream.flush()
            os.fsync(stream.fileno())
        os.link(name, path)
    finally:
        os.unlink(name)

def provision(directory):
    directory = Path(directory)
    directory.mkdir(mode=0o750, parents=True, exist_ok=True)
    state = directory / "cloud-lab-secrets.json"
    site = directory / "site.env"
    mini = directory / "minio.env"
    if not state.exists():
        if site.exists() or mini.exists():
            raise RuntimeError("Refusing to overwrite an existing installation")
        data = {key: secrets.token_hex(32) for key in ("db", "lockbox", "minio_root_password", "minio_secret")}
        data["minio_root_user"] = "root-" + secrets.token_hex(8)
        data["minio_user"] = "studio-" + secrets.token_hex(8)
        data["rails"] = secrets.token_hex(64)
        data["vault"] = base64.b64encode(secrets.token_bytes(32)).decode()
        create_once(state, json.dumps(data).encode())
    if state.is_symlink() or state.stat().st_mode & 0o077:
        raise RuntimeError("Invalid credential ownership/mode")
    data = json.loads(state.read_text())
    def env(path, values):
        create_once(path, "".join(f"{k}={v}\n" for k, v in values.items()).encode())
    env(site, {
        "PORT": 3000, "DB_HOST": "127.0.0.1", "POSTGRES_DB": "lightek_site_lab",
        "POSTGRES_USER": "lightek_site_lab", "POSTGRES_PASSWORD": data["db"],
        "REDIS_URL": "redis://127.0.0.1:6379/0", "SECRET_KEY_BASE": data["rails"],
        "LOCKBOX_MASTER_KEY": data["lockbox"], "LIGHTEK_VAULT_MASTER_KEY": data["vault"],
        "LLM_ENABLED": "false", "STUDIO_CLOUD_HOST_MODE": "mac_vm",
        "STUDIO_CLOUD_BACKBONE": 0, "STUDIO_CPU_RENDER_SLOTS": 1,
        "RAILS_MAX_THREADS": 2, "WEB_CONCURRENCY": 0, "APP_HOST": "localhost:8443",
        "MAIL_DELIVERY_METHOD": "test", "LIGHTEK_CLOUD_OS_LOCAL_LAB": 1,
        "MINIO_ENDPOINT": "http://127.0.0.1:9000",
        "MINIO_STUDIO_BUCKET": "studio-private",
        "MINIO_STUDIO_ACCESS_KEY": data["minio_user"],
        "MINIO_STUDIO_SECRET_KEY": data["minio_secret"],
    })
    env(mini, {"MINIO_ROOT_USER": data["minio_root_user"], "MINIO_ROOT_PASSWORD": data["minio_root_password"], "GOMEMLIMIT": "384MiB"})
    env(directory / "studio-ingest.env", {"STUDIO_CLOUD_HOST_MODE": "mac_vm", "STUDIO_CLOUD_BACKBONE": 0, "STUDIO_CPU_RENDER_SLOTS": 1})

if __name__ == "__main__":
    provision("/etc/lightek")
