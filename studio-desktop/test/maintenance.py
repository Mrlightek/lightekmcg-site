"""Local ticket lifecycle. Set LS_TEST_NATIVE=1 with a configured film runtime for real probes."""

import json
import os
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from film import checkpoints, maintenance
from film.engine_registry import TOOLS
from film.verify_runtime import verify


class Maintenance(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.root = Path(d.name)
        self.prefix = self.root / "runtime"
        self.prefix.mkdir()
        self.ok = {name: dict(verified=True) for name in TOOLS}
        self.start = SimpleNamespace(operation="startup")

    def desk(self):
        return maintenance.Desk(self.root, "test")

    def test_registry(self):
        self.assertEqual(len(TOOLS), 14)
        for n in TOOLS:
            checks = {**self.ok, n: dict(verified=False, reason="unknown")}
            desk = self.desk()
            desk.diagnose(checks)
            desk.diagnose(checks)
            self.assertEqual(sum(t["engine"] == n for t in desk.tickets.values()), 1)
            run = Mock(return_value=[])
            gate = maintenance.Gatekeeper(self.prefix, "test", checks, run, Mock())
            gate.execute(desk.propose(checks, {n}, self.start))
            run.assert_called_once_with(self.prefix, {n})
            desk.finish(checks, [], False, "unresolved")
            self.assertEqual(self.desk().propose(checks, {n}, self.start)[n], "manual")
            with self.assertRaises(ValueError):
                gate.execute({n: "shell"})
            with self.assertRaises(ValueError):
                gate.execute({next(k for k in TOOLS if k != n): "registered"})
            with self.assertRaises(ValueError):
                desk.finish(checks, [], True)

    def test_manual(self):
        n = next(iter(TOOLS))
        checks = {**self.ok, n: dict(verified=False, reason="bad")}
        d = self.desk()
        d.diagnose(checks)
        args = SimpleNamespace(
            operation="repair",
            engine=n,
            ticket=next(iter(d.tickets)),
            strategy="manual",
            note="operator guidance",
        )
        with self.assertRaises(ValueError):
            d.propose({n: dict(verified=False, reason="different")}, {n}, args)
        self.assertFalse(d.propose(self.ok, set(), args))
        d.finish(self.ok, [], True)
        self.assertEqual(self.desk().propose(checks, {n}, self.start)[n], "manual")

    @unittest.skipUnless(os.getenv("LS_TEST_NATIVE") == "1", "requires native runtime")
    def test_checkpoint_replay(self):
        n = "Cycles Standalone"
        binary = self.prefix / "cycles/cycles"
        binary.parent.mkdir()
        shutil.copy2(os.environ["LIGHTEK_CYCLES_BINARY"], binary)
        with patch.dict(os.environ, LIGHTEK_CYCLES_BINARY=str(binary)):
            good = verify()
            self.assertTrue(all(c["verified"] for c in good.values()))
            (self.prefix / "verification.json").write_text(
                json.dumps(dict(recipe="test", engines=good))
            )
            checkpoints.save(self.prefix)
            for attempt in range(3):
                binary.unlink()
                checks = verify()
                failed = {k for k, v in checks.items() if not v["verified"]}
                self.assertEqual(failed, {n})
                desk = self.desk()
                desk.diagnose(checks)
                if not attempt:
                    desk.finish(checks, [], False, "renderer missing")
                    desk = self.desk()
                    ticket = next(iter(desk.tickets))
                    args = SimpleNamespace(
                        operation="repair",
                        engine=n,
                        ticket=ticket,
                        strategy="checkpoint",
                        note="restore renderer",
                    )
                else:
                    args = self.start
                request = desk.propose(checks, failed, args)
                self.assertEqual(request, {n: "checkpoint"})
                guard = maintenance.Gatekeeper(
                    self.prefix, "test", checks, None, checkpoints.apply
                )
                if attempt == 2:
                    shutil.rmtree(self.root / "runtime.verified")
                    with self.assertRaises(ValueError) as error:
                        guard.execute(request)
                    desk.finish(checks, [], False, str(error.exception))
                    self.assertEqual(self.desk().kb[ticket]["status"], "rolled_back")
                    self.assertEqual(self.desk().tickets[ticket]["status"], "open")
                    break
                steps = guard.execute(request)
                result = verify()
                desk.finish(result, steps, True)
                self.assertEqual(self.desk().tickets[ticket]["status"], "resolved")
                self.assertEqual(len(self.desk().tickets), 1)


if __name__ == "__main__":
    unittest.main()
