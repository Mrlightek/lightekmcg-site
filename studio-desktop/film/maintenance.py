"""Offline Nevaeh playbooks. The installer holds the managed runtime lock."""

import hashlib
import json
import os
import re
import tempfile
import time
from film.engine_registry import TOOLS, plan

ACTIONS = ("registered", "checkpoint", "manual")


def signature(recipe, name, reason):
    stable = re.sub(r'0x[0-9a-fA-F]+|line \d+|/[^\s"]*/', "#", reason)
    return hashlib.sha256(json.dumps([recipe, name, stable]).encode()).hexdigest()


class Gatekeeper:
    """Only dispatch built-in capabilities for currently failing registered probes."""

    def __init__(self, prefix, key, checks, registered, restore):
        self.prefix, self.key, self.checks = prefix, key, checks
        self.registered, self.restore = registered, restore

    def execute(self, requests):
        for name, action in requests.items():
            if (
                name not in TOOLS
                or self.checks[name]["verified"] is not False
                or action not in ACTIONS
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
            elif args.strategy != "manual":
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
                action = "registered"
            elif self.tickets.get(sig, {}).get("blocked"):
                action = "manual"
            self.pending[n] = dict(
                engine=n, signature=sig, reason=reason, action=action
            )
            print("Nevaeh → Gatekeeper", n, action, flush=True)
        return {n: r["action"] for n, r in self.pending.items()}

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
