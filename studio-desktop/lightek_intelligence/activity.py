"""Expiring local render leases shared by Studio and standalone sequence invocations."""

from contextlib import contextmanager
from pathlib import Path
from threading import Event, Thread
import time
from uuid import uuid4


def folder_for(store):
    path = Path(store).resolve()
    return path.with_name(path.name + ".renders")


def render_active(store, maximum_age=30):
    now = time.time()
    for lease in folder_for(store).glob("*.lease"):
        try:
            if now - lease.stat().st_mtime <= maximum_age:
                return True
            lease.unlink(missing_ok=True)
        except FileNotFoundError:
            continue
    return False


@contextmanager
def render_lease(store):
    folder = folder_for(store)
    folder.mkdir(parents=True, exist_ok=True, mode=0o700)
    lease = folder / (uuid4().hex + ".lease")
    lease.touch(mode=0o600, exist_ok=False)
    stop = Event()

    def refresh():
        while not stop.wait(5):
            lease.touch(mode=0o600)

    heartbeat = Thread(target=refresh, daemon=True, name="studio-render-lease")
    heartbeat.start()
    try:
        yield
    finally:
        stop.set()
        heartbeat.join()
        lease.unlink(missing_ok=True)
