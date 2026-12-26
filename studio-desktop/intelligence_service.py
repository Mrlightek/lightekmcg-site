"""Local host policy, cancellable idle jobs, and Preferences projections."""

from contextlib import contextmanager
import json
from pathlib import Path
import re
import sqlite3
from threading import Event, RLock, Thread
import time
from uuid import uuid4

from benchmark_process import BenchmarkInterrupted
from engine_packages import canonical, digest, registry, verified_packages
from lightek_intelligence import DEFAULT_CONFIG, WorkflowStore, evaluate, trusted_config
from lightek_intelligence.activity import render_active
from lightek_intelligence.bridge_telemetry import projected
from lightek_intelligence.policy import SETTING_LIMITS
def collect(*args, **kwargs):
    # The former benchmark ran an external application. Never discover it.
    # Native engine verification is handled by film.verify_runtime.
    raise ValueError("Legacy optimizer benchmark retired; native benchmark evidence is required.")


QUIET_SECONDS = 15
BUSY_LEASE = 30
CLIENT = re.compile(r"[a-zA-Z0-9-]{1,64}\Z")


class IntelligenceService:
    def __init__(self, store, production_busy, blender, *, clock=time.monotonic, collector=collect,
                 verify_engines=None):
        self.store = Path(store)
        self.production_busy = production_busy
        self.blender = blender
        self.clock, self.collect = clock, collector
        self.verify_engines = verify_engines or self.engine_fingerprint
        self.lock = RLock()
        self.wakeup, self.stopped = Event(), Event()
        self.editor = {}
        self.requests = 0
        self.last_activity = clock()
        self.job = {"phase": "idle"}
        self.cancelled = Event()
        self.thread = None
        self.checked = None
        self.auto_enabled = False
        self.next_policy_check = 0

    def engine_fingerprint(self):
        lock, _ = verified_packages(registry())
        return digest(canonical(lock))

    def start(self):
        with WorkflowStore(self.store) as store:
            self.auto_enabled = store.main()["auto_merge"]["enabled"]
        self.thread = Thread(target=self.worker, daemon=True, name="studio-intelligence")
        self.thread.start()

    def close(self):
        self.stopped.set()
        self.cancelled.set()
        self.wakeup.set()
        if self.thread:
            self.thread.join(timeout=6)

    def touch(self):
        self.last_activity = self.clock()
        self.wakeup.set()

    def activity(self, client, busy):
        if not isinstance(client, str) or not CLIENT.fullmatch(client) or type(busy) is not bool:
            raise ValueError("Invalid editor activity.")
        with self.lock:
            if busy:
                now = self.clock()
                self.editor = {name: until for name, until in self.editor.items() if until > now}
                if client not in self.editor and len(self.editor) >= 32:
                    raise ValueError("Too many active editor views.")
                self.editor[client] = now + BUSY_LEASE
            else:
                self.editor.pop(client, None)
            self.touch()

    @contextmanager
    def production(self):
        with self.lock:
            self.requests += 1
            self.touch()
        try:
            yield
        finally:
            with self.lock:
                self.requests -= 1
                self.touch()

    def active(self):
        now = self.clock()
        self.editor = {client: until for client, until in self.editor.items() if until > now}
        return bool(self.requests or self.editor or self.production_busy() or render_active(self.store))

    def should_stop(self):
        with self.lock:
            return (self.stopped.is_set() or self.cancelled.is_set() or self.active()
                    or self.clock() - self.last_activity < QUIET_SECONDS)

    def progress(self, completed, total):
        with self.lock:
            self.job.update(completed=completed, total=total)

    def queue(self, setting):
        if type(setting) is not str or setting not in SETTING_LIMITS:
            raise ValueError("Choose a benchmark setting.")
        with self.lock:
            if self.job["phase"] in ("queued", "running"):
                raise ValueError("A benchmark is already pending.")
            self.cancelled.clear()
            self.job = {"phase": "queued", "setting": setting, "completed": 0, "total": 0}
            self.wakeup.set()

    def cancel(self):
        with self.lock:
            self.cancelled.set()
            if self.job["phase"] == "queued":
                self.job = {"phase": "cancelled"}
            self.wakeup.set()

    def render_config(self):
        try:
            return trusted_config(self.store)
        except (OSError, ValueError, sqlite3.Error):
            return dict(DEFAULT_CONFIG)

    def status(self):
        with self.lock, WorkflowStore(self.store) as store:
            bridge = [{"branch": finding["branch"], "bridge_note": finding["note"],
                       "stale": finding["snapshot"] != store.main()["commit"], "passed": False}
                      for finding in reversed(projected(store)) if not finding["reset"]][:30]
            return {"main": store.main(), "proposals": store.review() + bridge,
                    "history": store.history(limit=15), "benchmark": dict(self.job),
                    "waiting_for_idle": self.active() or self.clock() - self.last_activity < QUIET_SECONDS}

    def action(self, action, data):
        if type(data) is not dict:
            raise ValueError("Invalid Intelligence request.")
        needs = {"status": set(), "settings": {"enabled", "min_score", "allowed"}, "benchmark": {"setting"},
                 "cancel-benchmark": set(), "merge": {"branch"}, "rollback": {"commit"},
                 "report": {"branch", "voice"}}
        modern_policy = action == "settings" and data.keys() == {
            "enabled", "min_score_delta", "allow_could_branches", "allowed"
        }
        if action not in needs or (data.keys() != needs[action] and not modern_policy):
            raise ValueError("Invalid Intelligence request.")
        if action == "report":
            with self.lock, WorkflowStore(self.store) as store:
                finding = next((row for row in projected(store) if row["branch"] == data["branch"]), None)
            if finding is not None:
                text = "\n".join((finding["branch"], finding["role"], finding["note"],
                                   "Main snapshot " + finding["snapshot"], "",
                                   json.dumps(finding["evidence"], sort_keys=True, indent=2)))
                return {"text": text, "bridge_finding": finding}
            try:
                engine_set = self.verify_engines()
            except (OSError, ValueError):
                engine_set = None
            with self.lock, WorkflowStore(self.store) as store:
                return store.report(data["branch"], data["voice"], current_engine_set=engine_set)
        if action == "benchmark":
            self.queue(data["setting"])
        elif action == "cancel-benchmark":
            self.cancel()
        elif action != "status":
            with self.lock, WorkflowStore(self.store) as store:
                if action == "settings":
                    policy = store.set_policy(data)
                    self.auto_enabled = policy["enabled"]
                    self.checked = None
                elif action == "merge":
                    if type(data["branch"]) is not str:
                        raise ValueError("Choose a workflow proposal.")
                    store.merge(data["branch"])
                else:
                    if data["commit"] is not None and type(data["commit"]) is not str:
                        raise ValueError("Choose an earlier workflow commit.")
                    store.rollback(data["commit"])
                self.touch()
        return self.status()

    def worker(self):
        while not self.stopped.is_set():
            self.wakeup.wait(2)
            self.wakeup.clear()
            try:
                self.tick()
            except (OSError, ValueError, sqlite3.Error):
                # A damaged store or package cannot force a merge. The Preferences request
                # still surfaces the ordinary store error without background log payloads.
                pass

    def tick(self):
        with self.lock:
            if self.stopped.is_set() or self.active() or self.clock() - self.last_activity < QUIET_SECONDS:
                return
            if self.job["phase"] == "queued":
                self.job["phase"] = "running"
                setting = self.job["setting"]
            elif self.auto_enabled or self.clock() >= self.next_policy_check:
                self.next_policy_check = self.clock() + 10
                self.check_auto_merge()
                return
            else:
                return
        self.benchmark(setting)

    def benchmark(self, setting):
        try:
            # Reverify at collection time. The source or installed ZIPs are the evidence boundary.
            engine_set = self.verify_engines()
            with WorkflowStore(self.store) as store:
                baseline = store.main()
            report = self.collect(baseline["config"], setting, engine_set, self.should_stop, self.progress,
                                  blender=self.blender())
            with self.lock, WorkflowStore(self.store) as store:
                if self.should_stop():
                    raise BenchmarkInterrupted()
                reduction = report["candidate"]["config"][setting] < baseline["config"][setting]
                measured_fix = reduction and (setting == "png_compression" or evaluate(report)["rss_gain_percent"] > 0)
                prefix = "should" if measured_fix else "could"
                name = f"{prefix}/{setting.replace('_', '-')}-{uuid4().hex[:12]}"
                store.propose(name, report, base=baseline["commit"], local_benchmark=True)
                self.job.update(phase="complete", branch=name, completed=self.job["total"])
                self.checked = None
        except BenchmarkInterrupted:
            with self.lock:
                self.job = {"phase": "cancelled"} if self.cancelled.is_set() else {
                    "phase": "queued", "setting": setting, "completed": 0, "total": 0
                }
        except (ValueError, OSError, ImportError, sqlite3.Error):
            with self.lock:
                self.job = {"phase": "failed", "message":
                            "Benchmark could not finish. Check the local renderer and tools, then retry."}
        except Exception:
            with self.lock:
                self.job = {"phase": "failed", "message": "Benchmark could not finish. Check local render dependencies."}

    def check_auto_merge(self):
        with WorkflowStore(self.store) as store:
            main = store.main()
            self.auto_enabled = main["auto_merge"]["enabled"]
            if not self.auto_enabled:
                return
            candidates = [row for row in store.review(limit=-1, pending_local=True) if row["passed"]]
            assessed = (main["commit"], main["auto_merge"], [row["branch"] for row in candidates])
            if self.checked == assessed or not candidates:
                return
            engine_set = self.verify_engines()
            if self.active() or self.clock() - self.last_activity < QUIET_SECONDS:
                return
            self.checked = assessed
            for row in sorted(candidates, key=lambda entry: (-entry["score"], entry["branch"])):
                try:
                    store.merge(row["branch"], automatic=True, current_engine_set=engine_set)
                    return
                except ValueError:
                    continue
