"""Git-style workflow snapshots and atomic refs backed by a local SQLite transaction."""

from contextlib import contextmanager
import json
from pathlib import Path
import re
import sqlite3
import sys

from .policy import DEFAULT_CONFIG, DEFAULT_POLICY, DIGEST, auto_policy, check, configuration, content_id, evaluate


BRANCH = re.compile(r"(?:should|could)/[a-z0-9][a-z0-9-]{0,55}\Z")
VERSION = 1


def encode(data):
    return json.dumps(data, sort_keys=True, separators=(",", ":"), allow_nan=False)


def platform_id():
    if sys.platform == "darwin":
        return "local-mac"
    if sys.platform == "win32":
        return "local-win"
    if sys.platform.startswith("linux"):
        return "local-linux"
    return None


def trusted_config(path):
    """Read one pinned main snapshot without creating or modifying a store."""
    uri = Path(path).resolve().as_uri() + "?mode=ro"
    with WorkflowStore(path, uri=uri) as store:
        return store.main()["config"]


class WorkflowStore:
    def __init__(self, path, *, uri=None):
        self.path = Path(path)
        self.uri = uri
        self.db = None

    def __enter__(self):
        if self.uri is None:
            self.path.parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(self.uri or self.path, uri=self.uri is not None, timeout=5)
        try:
            version = self.db.execute("PRAGMA user_version").fetchone()[0]
            if self.uri is None and version == 0:
                self.initialize()
            else:
                check(version == VERSION, "Unsupported workflow store version.")
            return self
        except BaseException:
            self.db.close()
            raise

    def __exit__(self, *exc):
        self.db.close()

    @contextmanager
    def write(self):
        with self.db:
            self.db.execute("BEGIN IMMEDIATE")
            yield

    def initialize(self):
        with self.write():
            # Recheck under the write lock for concurrent first launch.
            version = self.db.execute("PRAGMA user_version").fetchone()[0]
            if version == VERSION:
                return
            check(version == 0 and not self.db.execute("SELECT name FROM sqlite_master LIMIT 1").fetchone(),
                  "Choose an empty SQLite store for Lightek Intelligence.")
            self.db.execute("CREATE TABLE commits (id TEXT PRIMARY KEY, payload TEXT NOT NULL)")
            self.db.execute("CREATE TABLE proposals (branch TEXT PRIMARY KEY, candidate TEXT NOT NULL, "
                            "evidence TEXT NOT NULL, merged TEXT)")
            self.db.execute("CREATE TABLE settings (id INTEGER PRIMARY KEY CHECK(id=1), main TEXT NOT NULL, policy TEXT NOT NULL)")
            self.db.execute("CREATE TABLE events (revision INTEGER PRIMARY KEY, payload TEXT NOT NULL)")
            genesis = self.commit({"kind": "initial", "parent": None, "config": dict(DEFAULT_CONFIG)})
            self.db.execute("INSERT INTO settings VALUES (1, ?, ?)", (genesis, encode(dict(DEFAULT_POLICY))))
            self.db.execute("PRAGMA user_version = 1")

    def commit(self, data):
        digest = content_id(data)
        self.db.execute("INSERT OR IGNORE INTO commits VALUES (?, ?)", (digest, encode(data)))
        return digest

    def snapshot(self, digest):
        row = self.db.execute("SELECT payload FROM commits WHERE id=?", (digest,)).fetchone()
        check(row is not None, "Unknown workflow commit.")
        data = json.loads(row[0])
        check(content_id(data) == digest, "Workflow snapshot digest mismatch.")
        configuration(data["config"])
        return data

    def main(self):
        head, policy = self.db.execute("SELECT main, policy FROM settings WHERE id=1").fetchone()
        return {"ref": "main", "commit": head, "config": self.snapshot(head)["config"],
                "auto_merge": auto_policy(json.loads(policy))}

    def proposals(self):
        return [{"branch": name, "candidate": candidate, "merged": merged}
                for name, candidate, merged in self.db.execute(
                    "SELECT branch, candidate, merged FROM proposals ORDER BY branch")]

    def review(self, limit=30, *, pending_local=False):
        """Small proposal projection for hosts. Raw benchmark samples stay local."""
        main = self.main()["commit"]
        query = "SELECT branch, candidate, evidence, merged FROM proposals"
        if pending_local:
            query += " WHERE merged IS NULL AND branch LIKE 'should/%'"
        rows = self.db.execute(query + " ORDER BY rowid DESC LIMIT ?", (limit,))
        result = []
        for branch, candidate, evidence, merged in rows:
            snapshot = self.snapshot(candidate)
            if pending_local and (snapshot["parent"] != main or not snapshot.get("local_benchmark", False)):
                continue
            result.append({"branch": branch, "config": snapshot["config"], "merged": merged is not None,
                           "stale": snapshot["parent"] != main,
                           "local_benchmark": snapshot.get("local_benchmark", False), **evaluate(json.loads(evidence))})
        return result

    def history(self, limit=None):
        head = self.main()["commit"]
        result = []
        while head is not None and (limit is None or len(result) < limit):
            snapshot = self.snapshot(head)
            result.append({"commit": head, **snapshot})
            head = snapshot["parent"]
        return result

    def events(self):
        return [{"revision": revision, **json.loads(payload)}
                for revision, payload in self.db.execute("SELECT revision, payload FROM events ORDER BY revision")]

    def event(self, record):
        self.db.execute("INSERT INTO events(payload) VALUES (?)", (encode(record),))

    def set_policy(self, policy):
        policy = auto_policy(policy)
        with self.write():
            self.db.execute("UPDATE settings SET policy=? WHERE id=1", (encode(policy),))
            self.event({"kind": "auto-merge-policy", "policy": policy})
        return policy

    def propose(self, branch, report, *, base, local_benchmark=False):
        check(type(branch) is str and BRANCH.fullmatch(branch), "Use a should/ or could/ branch and a safe lowercase slug.")
        score = evaluate(report)
        with self.write():
            main = self.main()
            check(main["commit"] == base, "Workflow main changed. Benchmark and propose again from the new base.")
            check(report["baseline"]["config"] == main["config"], "Benchmark baseline does not match main.")
            candidate = configuration(report["candidate"]["config"])
            check(candidate != main["config"], "The proposal must change a workflow setting.")
            check(not self.db.execute("SELECT 1 FROM proposals WHERE branch=?", (branch,)).fetchone(),
                  "Proposal branch already exists. Use a fresh branch name.")
            digest = self.commit({"kind": "proposal", "branch": branch, "parent": base, "config": candidate,
                                  "local_benchmark": bool(local_benchmark),
                                  "evidence_sha256": score["evidence_sha256"]})
            self.db.execute("INSERT INTO proposals VALUES (?, ?, ?, NULL)", (branch, digest, encode(report)))
            self.event({"kind": "proposal", "branch": branch, "commit": digest, "score": score})
        return {"branch": branch, "commit": digest, **score}

    def merge(self, branch, *, automatic=False, current_engine_set=None):
        with self.write():
            row = self.db.execute("SELECT candidate, evidence, merged FROM proposals WHERE branch=?", (branch,)).fetchone()
            check(row is not None and row[2] is None, "Expected an existing unmerged proposal.")
            candidate_id, report_json, _ = row
            candidate, report = self.snapshot(candidate_id), json.loads(report_json)
            main = self.main()
            check(candidate["parent"] == main["commit"], "Proposal is stale. Benchmark a new branch against current main.")
            score = evaluate(report)
            check(score["evidence_sha256"] == candidate["evidence_sha256"], "Proposal evidence digest mismatch.")
            check(score["passed"], "Benchmark failed a workflow acceptance gate.")
            changed = {name for name in main["config"] if main["config"][name] != candidate["config"][name]}
            if automatic:
                rule = main["auto_merge"]
                check(rule["enabled"], "Auto-merge is off.")
                check(branch.startswith("should/"), "Experimental could/ proposals require manual merge.")
                check(changed <= set(rule["allowed"]), "Proposal changes a setting outside the auto-merge allowlist.")
                check(score["score"] >= rule["min_score"], "Proposal score is below the auto-merge threshold.")
                check(report["platform"] == platform_id() and report["engine_set_sha256"] == current_engine_set,
                      "Auto-merge evidence must match this platform and verified engine set.")
            digest = self.commit({"kind": "auto-merge" if automatic else "merge",
                                  "parent": main["commit"], "candidate": candidate_id, "branch": branch,
                                  "config": candidate["config"], "evidence_sha256": score["evidence_sha256"]})
            self.db.execute("UPDATE settings SET main=? WHERE id=1", (digest,))
            self.db.execute("UPDATE proposals SET merged=? WHERE branch=?", (digest, branch))
            self.event({"kind": "merge", "branch": branch, "commit": digest, "automatic": automatic})
            return {"ref": "main", "commit": digest, "config": candidate["config"]}

    def rollback(self, target=None):
        with self.write():
            history = self.history()
            check(len(history) > 1, "No earlier trusted version exists.")
            target = target or history[1]["commit"]
            check(type(target) is str and DIGEST.fullmatch(target), "Use a trusted commit SHA-256.")
            previous = next((item for item in history[1:] if item["commit"] == target), None)
            check(previous is not None, "Rollback target must be an earlier main snapshot.")
            digest = self.commit({"kind": "rollback", "parent": history[0]["commit"],
                                  "restores": target, "config": previous["config"]})
            self.db.execute("UPDATE settings SET main=? WHERE id=1", (digest,))
            self.event({"kind": "rollback", "commit": digest, "restores": target})
            return {"ref": "main", "commit": digest, "config": previous["config"]}
