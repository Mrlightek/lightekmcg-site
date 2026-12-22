"""Offline Nevaeh playbooks. The installer holds the managed runtime lock."""

import hashlib
import json
import os
import re
import tempfile
import time
import shutil
from pathlib import Path
from film.checkpoints import paths
from film.engine_registry import TOOLS, COMPONENTS, plan

ACTIONS = ("registered", "checkpoint", "manual", "learn")


def signature(recipe, name, reason):
    stable = re.sub(r'0x[0-9a-fA-F]+|line \d+|/[^\s"]*/', "#", reason)
    return hashlib.sha256(json.dumps([recipe, name, stable]).encode()).hexdigest()


def inventory(root):
    """Fingerprint file contents, modes and link targets without following links."""
    digest = hashlib.sha256()
    if root.is_symlink() or not root.is_dir():
        raise ValueError("Missing repair archive")
    for item in sorted(root.rglob("*")):
        if not item.is_symlink() and item.is_dir():
            continue
        entry = [str(item.relative_to(root)), item.lstat().st_mode]
        if item.is_symlink():
            entry.append(os.readlink(item))
        else:
            if not item.is_file():
                raise ValueError("Unexpected repair archive entry")
            content = hashlib.sha256()
            with item.open("rb") as f:
                for block in iter(lambda: f.read(1024 * 1024), b""):
                    content.update(block)
            entry.append(content.hexdigest())
        digest.update(json.dumps(entry).encode())
    return digest.hexdigest()


def replay(source, target, digest):
    if inventory(source) != digest:
        raise ValueError("Learned repair checksum mismatch")
    for item in sorted(source.rglob("*")):
        if not item.is_symlink() and item.is_dir():
            continue
        dest = target / item.relative_to(source)
        if dest.parent.resolve() != dest.parent:
            raise ValueError("Unexpected link in repair destination")
        dest.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=dest.parent) as work:
            new = Path(work) / "new"
            shutil.copy2(item, new, follow_symlinks=False)
            new.replace(dest)


def compile_fix(prefix, engine, root):
    """Build a component-only restore procedure from a verified manual repair."""
    owned = paths(prefix, COMPONENTS[TOOLS[engine]["component"]])
    if not owned:
        raise ValueError(
            "No managed component files. Use verification only for external fixes."
        )
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        source = Path(tmp) / "files"
        for rel in sorted(owned):
            live = prefix / rel
            if live.is_symlink():
                live.resolve().relative_to(prefix.resolve())
                if os.path.isabs(os.readlink(live)):
                    raise ValueError("Absolute link in learned procedure")
            elif not live.is_file():
                if rel.suffix == ".pyc":
                    continue
                raise ValueError("Incomplete managed component")
            dest = source / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(live, dest, follow_symlinks=False)
        digest = inventory(source)
        trial = Path(tmp) / "trial"
        replay(source, trial, digest)
        if inventory(trial) != digest:
            raise ValueError("Gatekeeper could not reproduce the repaired files")
        archive = root / ("fix-" + digest)
        if not archive.exists():
            source.rename(archive)
        if inventory(archive) != digest:
            raise ValueError("Invalid stored repair")
        return digest


class Gatekeeper:
    """Only dispatch built-in capabilities for currently failing registered probes."""

    def __init__(self, prefix, key, checks, registered, restore, desk=None):
        self.desk = desk
        self.prefix, self.key, self.checks = prefix, key, checks
        self.registered, self.restore = registered, restore

    def execute(self, requests):
        for name, action in requests.items():
            if (
                name not in TOOLS
                or self.checks[name]["verified"] is not False
                or action not in ("registered", "checkpoint", "manual", "replay")
            ):
                raise ValueError("Denied film maintenance request")
        steps = []
        targets = set()
        for step in plan(set(requests)):
            names = step["failed"]
            actions = {requests[n] for n in names}
            if len(actions) != 1:
                raise ValueError(
                    "Conflicting procedures for a shared component. Review tickets individually."
                )
            action = actions.pop()
            if action == "registered":
                targets.update(names)
            else:
                step["procedure"] = action
                steps.append(step)
                if action == "replay":
                    for name in names:
                        ident = signature(
                            self.key, name, self.checks[name].get("reason", "")
                        )
                        rule = self.desk.kb.get(ident, {}) if self.desk else {}
                        digest = rule.get("digest", "")
                        if (
                            rule.get("status") != "active"
                            or rule.get("action") != "replay"
                            or rule.get("component") != TOOLS[name]["component"]
                            or not re.fullmatch("[a-f0-9]{64}", digest)
                        ):
                            raise ValueError("No verified procedure for this failure")
                        replay(
                            self.desk.path.parent / ("fix-" + digest),
                            self.prefix,
                            digest,
                        )
                if action == "checkpoint":
                    self.restore(self.prefix, names[0], self.key)
        if targets:
            steps.extend(self.registered(self.prefix, targets))
        return steps


class Desk:
    def __init__(self, root, key):
        self.path = root / "maintenance.json"
        self.key = key
        self.data = (
            json.loads(self.path.read_text())
            if self.path.exists()
            else dict(tickets={}, playbooks={}, operations=[])
        )
        self.tickets = self.data["tickets"]
        self.kb = self.data["playbooks"]
        self.pending = {}
        self.trial = None

    def save(self):
        with tempfile.NamedTemporaryFile(
            mode="w", dir=self.path.parent, delete=False
        ) as f:
            json.dump(self.data, f, indent=2)
        os.replace(f.name, self.path)

    def ticket(self, name, reason, detail=""):
        ident = signature(self.key, name, reason)
        t = self.tickets.setdefault(
            ident, dict(id=ident, engine=name, recipe=self.key, created=time.time())
        )
        t.update(status="open", reason=reason[-1200:], updated=time.time())
        if detail and (
            not t.get("detail") or not detail.startswith("Strict film setup failed")
        ):
            t["detail"] = detail[-1000:]
        if ident in self.kb:
            t["guidance"] = self.kb[ident]["note"]
        print("Nevaeh · Trouble ticket", ident[:8], name, detail, flush=True)
        return ident

    def diagnose(self, checks):
        for n, c in checks.items():
            if c["verified"]:
                continue
            reason = c.get("reason", "")
            ident = signature(self.key, n, reason)
            if ident in self.kb:
                print(
                    "Nevaeh · Previous resolution",
                    n,
                    self.kb[ident]["note"],
                    flush=True,
                )
            if ident in self.kb and self.kb[ident]["status"] == "active":
                continue
            if not re.search(
                r"ModuleNotFoundError|ImportError|executable missing|Exit -\d+|No such file",
                reason,
            ):
                self.ticket(n, reason)
        self.save()

    def propose(self, checks, failed, args):
        ident = getattr(args, "ticket", None)
        if ident:
            t = self.tickets.get(ident)
            if (
                not t
                or t["status"] != "open"
                or t["recipe"] != self.key
                or t["engine"] != args.engine
                or args.operation != "repair"
                or args.strategy not in ACTIONS
            ):
                raise ValueError("Invalid or stale resolution")
            if args.engine in failed:
                if ident != signature(
                    self.key, args.engine, checks[args.engine].get("reason", "")
                ):
                    raise ValueError("Failure changed. Review the latest ticket.")
                if args.strategy == "learn":
                    raise ValueError(
                        "Repair the component first. Its probe is still failing."
                    )
            elif args.strategy not in ("manual", "learn"):
                raise ValueError(
                    "Already healthy. Choose verify only to record a manual fix."
                )
            self.trial = (
                ident,
                dict(action=args.strategy, note=args.note.strip()[:500]),
            )
        for n in sorted(failed):
            reason = checks[n].get("reason", "")
            sig = signature(self.key, n, reason)
            rule = self.kb.get(sig, {})
            action = (
                rule.get("action", "registered")
                if rule.get("status") == "active"
                else "registered"
            )
            if self.trial:
                if sig != self.trial[0]:
                    raise ValueError("Resolution outside ticket scope")
                action = self.trial[1]["action"]
            elif getattr(args, "operation", "build") == "repair":
                if action == "manual":
                    action = "registered"
            elif self.tickets.get(sig, {}).get("blocked"):
                action = "manual"
            self.pending[n] = dict(
                engine=n, signature=sig, reason=reason, action=action
            )
            print("Nevaeh → Gatekeeper", n, action, flush=True)
        return {n: r["action"] for n, r in self.pending.items()}

    def learn(self, prefix, checks):
        if not self.trial or self.trial[1]["action"] != "learn":
            return
        if set(checks) != set(TOOLS) or not all(
            c["verified"] is True for c in checks.values()
        ):
            raise ValueError("All probes must pass before learning")
        ident, rule = self.trial
        name = self.tickets[ident]["engine"]
        digest = compile_fix(prefix, name, self.path.parent)
        rule.update(action="replay", digest=digest, component=TOOLS[name]["component"])
        print("Gatekeeper verified component restore", name, digest[:12], flush=True)

    def finish(self, checks, steps, success, error=""):
        if success and (
            set(checks) != set(TOOLS)
            or not all(c["verified"] is True for c in checks.values())
        ):
            raise ValueError("Incomplete verification")
        for name, row in self.pending.items():
            sig = row["signature"]
            if not success:
                detail = next(
                    (
                        s["error"]
                        for s in steps
                        if name in s.get("failed", []) and s.get("error")
                    ),
                    error,
                )
                self.ticket(name, row["reason"], detail)
                if not checks[name]["verified"] and (row["action"] != "manual"):
                    self.tickets[sig]["blocked"] = True
                    if sig in self.kb:
                        self.kb[sig]["status"] = "rolled_back"
            self.data["operations"].append(
                dict(
                    engine=name,
                    signature=sig,
                    action=row["action"],
                    time=time.time(),
                    status="succeeded" if success else "failed",
                )
            )
        self.data["operations"] = self.data["operations"][-200:]
        if success:
            if self.trial:
                sig, rule = self.trial
                if rule["action"] == "learn":
                    raise ValueError("Unverified manual procedure")
                self.kb[sig] = dict(rule, status="active", verified=time.time())
            for sig, t in self.tickets.items():
                if t["recipe"] == self.key and (
                    sig in [r["signature"] for r in self.pending.values()]
                    or self.trial
                    and sig == self.trial[0]
                ):
                    t.update(status="resolved", blocked=False)
        else:
            for name, c in checks.items():
                if not c["verified"] and name not in self.pending:
                    self.ticket(name, c.get("reason", ""), error)
        self.save()
