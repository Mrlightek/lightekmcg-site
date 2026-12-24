"""Offline Nevaeh playbooks. The installer holds the managed runtime lock."""

import hashlib
import json
import os
import platform
import subprocess
import math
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
    """Enforce built-in maintenance and explicitly approved local LII policy.

    LII's registry remains proposed; this binding covers only the human-operated
    manual preview on the existing authenticated loopback Studio route.
    """

    @staticmethod
    def lii_preview_request(request):
        """Resolve permission and consent from the existing local LII registry."""
        from film import lii
        from film.lii_v1.lii import core
        from nevaeh_lpi import load_contracts
        from film.lii_v1.lii.core import need

        need(type(request) is dict and request.keys() <= {
            "prompt", "size", "steps", "seed", "provider", "reference",
            "finish", "redraw", "mode", "confirmed", "consent",
        }, "LII_INPUT", "Invalid manual preview fields")
        contracts = load_contracts()
        permission = contracts["lii"]["generate.create"]["permission"]
        role = os.getenv("LIGHTEK_LII_ROLE", "artist")
        held = contracts["lii_permissions"]["roles"].get(role, [])
        need(role in ("artist", "librarian") and permission == "create"
             and permission in held and request.get("mode") == "manual"
             and request.get("confirmed") is True,
             "LII_PERMISSION", "An authorized local artist must confirm Generate")
        need(request.get("consent") == "local-review-once",
             "LII_CONSENT", "Confirm private local preview use")
        if "reference" in request:
            need("reference" in held, "LII_PERMISSION", "Artist reference permission required")
            ref = request["reference"]
            need(isinstance(ref, str) and ref.startswith(lii.PREFIX)
                 and len(ref) <= 3100000, "LII_INPUT", "Choose a valid private PNG")
        need(request.get("provider", "sd15") == "sd15",
             "LII_NO_EVIDENCE", "Only the pinned SD 1.5 Mac preview is bound; no fallback")
        need(isinstance(request.get("size"), str) and request["size"] in lii.SIZES
             and type(request.get("steps")) is int and 4 <= request["steps"] <= 40
             and type(request.get("seed")) is int and 0 <= request["seed"] <= 2147483647,
             "LII_INPUT", "Check preview dimensions, steps, and seed")
        prompt = request.get("prompt")
        need(isinstance(prompt, str) and 0 < len(prompt.strip()) <= 1200
             and not any(c in prompt for c in "<>\0"),
             "LII_INPUT", "Enter a plain text image direction")
        finish = request.get("finish", "plain")
        redraw = request.get("redraw", 46 if finish == "shelly" else 55)
        need(finish in ("plain", "shelly", "wdd-full", "wdd-detail")
             and (finish == "plain" or "reference" in request)
             and (finish != "wdd-full" or request["size"] == "512x768")
             and (finish != "wdd-detail" or request["size"] == "512x512")
             and type(redraw) is int and 25 <= redraw <= 75
             and ("redraw" not in request or "reference" in request)
             and (finish != "wdd-detail" or redraw <= 40),
             "LII_INPUT", "Check finish, reference and redraw settings")
        # This fingerprint binds one in-memory approval, not an LCI grant or
        # caller-supplied role. No raw prompt, photo or token enters a journal.
        return dict(actor="desktop-" + str(os.getuid()), role=role,
                    operation="generate.create", digest=core.digest(request))

    @staticmethod
    def confirm_lii_preview(request):
        """Require an independent local console human decision, not JS booleans."""
        from film.lii_v1.lii.core import need
        need(platform.system() == "Darwin" and os.getuid() != 0
             and os.stat("/dev/console").st_uid == os.getuid(),
             "LII_PERMISSION", "Open Studio in the signed-in Mac desktop session")
        # Only validated dimensions/steps and a boolean enter the dialog, never
        # the prompt, reference, paths, credentials or generated bytes.
        reference = " with your private reference" if "reference" in request else ""
        message = ("Generate one local SD 1.5 CPU preview" + reference
                   + f" ({request['size']}, {request['steps']} steps)? "
                   + "Confirm you have permission to use the inputs locally. "
                   + "No external service, training, publication or export.")
        script = ('set answer to display dialog "' + message +
                  '" with title "Lightek Gatekeeper" buttons {"Cancel", "Generate"} '
                  'default button "Cancel" cancel button "Cancel" giving up after 45\n'
                  'if gave up of answer then return "cancelled"\n'
                  'return button returned of answer')
        try:
            decision = subprocess.run(["/usr/bin/osascript", "-e", script],
                                      capture_output=True, text=True, timeout=60)
        except (OSError, subprocess.SubprocessError):
            raise ValueError("Gatekeeper could not obtain local human approval") from None
        need(decision.returncode == 0 and decision.stdout.strip() == "Generate",
             "LII_APPROVAL", "Local generation was not approved")

    @staticmethod
    def lii_preview_runtime(request, folder, config):
        """Bind current Mac evidence and measured admission before taking a lease."""
        from film import lii, lii_setup
        from film.lii_v1.lii.core import need
        need(platform.system() == "Darwin" and platform.machine() == "x86_64"
             and platform.mac_ver()[0].split(".")[0] == "11",
             "UNVERIFIED_ON_MAC", "This binding requires the verified Intel Big Sur target")
        need(config.get("revision") == lii_setup.REVISION
             and config.get("model") == lii.DEFAULT_MODEL
             and (folder / "sd-cli").is_file()
             and (folder / "model.safetensors").is_file(),
             "BLOCKED_MISSING_WEIGHTS", "Install the pinned local SD 1.5 runtime")
        need(lii_setup.tested(folder, config), "LII_NO_EVIDENCE",
             "Run the local character probe before generating")
        evidence = json.loads((folder / "probe.json").read_text())
        receipts = evidence["receipts"]
        need(request["size"] == receipts[0]["size"] and request["steps"] <= receipts[0]["steps"],
             "LII_RESOURCE", "Probe the requested size and at least these steps first: "
             + f"python3 -B -m film.lii_setup --probe-only --size {request['size']} --steps {request['steps']}")
        peak = math.ceil(max(m["peakRSSBytes"] for m in evidence["execution"]) / 1024**2)
        Gatekeeper.lii_cpu_admission(folder, peak)
        return lii.digest(folder / "probe.json")

    @staticmethod
    def lii_cpu_admission(folder, peak):
        """Use current target host observations, including for first synthetic probes."""
        from film import lii, lii_setup
        from film.lii_v1.lii.core import need
        from nevaeh_lpi import admission, load_contracts, PROFILE
        need(platform.system() == "Darwin" and platform.machine() == "x86_64"
             and platform.mac_ver()[0].split(".")[0] == "11",
             "UNVERIFIED_ON_MAC", "This binding requires the verified Intel Big Sur target")
        host = lii_setup.host_observation(folder)
        need(host.get("memoryBytes", 0) >= 8192 * 1024**2 and host.get("logicalThreads", 0) >= 2
             and host.get("cpuFeatures") and host.get("freeDiskBytes", 0) >= 64 * 1024**2,
             "LII_RESOURCE", "Required host memory, CPU features or scratch space unavailable")
        # Page counts are a conservative reclaimable-memory estimate, then
        # RLIMIT_AS independently caps every actual worker.
        try:
            output = subprocess.check_output(["/usr/bin/vm_stat"],
                                             env={"PATH": "/usr/bin:/bin", "LC_ALL": "C"},
                                             text=True, timeout=10)
            page = int(re.search(r"page size of (\d+) bytes", output).group(1))
            pages = [int(re.search(r"^Pages " + name + r":\s+(\d+)\.", output, re.M).group(1))
                     for name in ("free", "inactive", "speculative")]
            available = page * sum(pages) // 1024**2
        except (OSError, subprocess.SubprocessError, AttributeError, ValueError):
            raise ValueError("Mac available-memory observation unavailable") from None
        profile = load_contracts()["profiles"][PROFILE]
        need(not admission(profile, device="cpu", local=True, peak_mib=peak,
                           available_mib=available, active_heavy=0),
             "LII_RESOURCE", f"Local CPU admission needs {peak} MiB; {available} MiB currently reclaimable. Close other apps and retry verification.")
        lii.verify_cpu_limit(folder)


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
