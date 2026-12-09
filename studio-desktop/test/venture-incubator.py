"""The five checkpoints accept actual-shaped evidence in order and support recovery."""

from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from lightek_intelligence.store import WorkflowStore
from venture_incubator import STAGES, action, record

SHA = "b" * 64
CHECKSUM = "AAAAAAAAAAAAAAAAAAAAAA=="


def fixture():
    money = {
        "rules_version": 2,
        "money_rules": {
            "creator_subscription": "offer_enabled",
            "infrastructure_fee": "no_verified_plan",
            "monthly_card_balance_load": "unavailable",
            "susu_ledger": "no_settled_contribution",
        },
    }
    return [
        {"title": "Nerd Gang", "account": "44", "site": "28", "origin": SHA, "bible": SHA},
        {"bible": SHA, "sha256": SHA, "checksum": CHECKSUM, "frames": 240},
        {"cut_post": "84", "bundle_post": "85", "bundle_checksum": CHECKSUM, "checks": {"cut": True, "bundle": True}},
        {"checks": {"creator_card": True, "susu": True, "accounting": True}, **money},
        {"host": "venture.example.test", "checks": {name: True for name in (
            "cut", "bundle", "creator_card", "susu", "accounting", "storefront", "infrastructure", "health", "rollback")}, **money},
    ]


class VentureTest(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "venture.sqlite3"
        self.reports = fixture()

    def call(self, command, **data):
        return action(command, data, self.path)

    def complete(self, index, state, data=None):
        return self.call("complete", main=state["main"], stage=STAGES[index],
                         evidence=self.reports[index] if data is None else data)

    def test_stage_gates_and_snapshot_recovery(self):
        state = self.call("status")
        with self.assertRaisesRegex(ValueError, "current stage"):
            self.complete(1, state)
        for index in range(5):
            before = state
            state = self.complete(index, state)
            self.assertEqual(len(state["done"]), index + 1)
        self.assertEqual(state["done"][-1]["host"], "venture.example.test")
        with self.assertRaises(ValueError):
            self.call("restore", main=before["main"], snapshot=before["main"])
        restored = self.call("restore", main=state["main"], snapshot=before["main"])
        self.assertEqual(len(restored["done"]), 4)
        self.assertNotEqual(restored["main"], before["main"])
        wrong = {**self.reports[-1], "checks": {**self.reports[-1]["checks"], "health": False}}
        with self.assertRaisesRegex(ValueError, "service check"):
            self.complete(4, restored, wrong)
        self.assertEqual(self.call("status"), restored)

    def test_branches_have_exact_snapshots_and_resolve_required_fixes(self):
        state = self.complete(0, self.call("status"))
        required = self.call("branch", main=state["main"], lane="should")
        repeated = self.call("branch", main=required["main"], lane="should")
        self.assertEqual(required, repeated)
        optional = self.call("branch", main=repeated["main"], lane="could")
        self.assertEqual(optional["branches"][0]["snapshot"], state["main"])
        self.assertTrue(optional["branches"][1]["name"].startswith("could/shot-and-render-"))
        verified = self.complete(1, optional)
        self.assertEqual([row["status"] for row in verified["branches"]], ["resolved", "open"])
        closed = self.call("resolve", main=verified["main"], name=verified["branches"][1]["name"])
        self.assertEqual(closed["branches"][1]["status"], "resolved")
        restored = self.call("restore", main=closed["main"], snapshot=state["main"])
        self.assertEqual([row["status"] for row in restored["branches"]], ["reset", "reset"])

    def test_secret_fields_mismatched_bible_and_relative_evidence(self):
        state = self.call("status")
        with self.assertRaises(ValueError):
            self.complete(0, state, {**self.reports[0], "payment_key": "sk_live_x"})
        with self.assertRaises(ValueError):
            self.complete(0, state, {**self.reports[0], "title": "sk-live-example"})
        state = self.complete(0, state)
        with self.assertRaises(ValueError):
            self.complete(1, state, {**self.reports[1], "bible": "a" * 64})
        with self.assertRaises(ValueError):
            self.complete(1, state, {**self.reports[1], "sha256": "/Users/example/movie.mp4"})

    def test_local_draft_renders_without_network_and_connect_is_reversible(self):
        start = self.call("status")
        local = self.complete(0, start, {"title": "Nerd Gang", "bible": SHA, "mode": "local-mac"})
        rendered = self.complete(1, local)
        with self.assertRaisesRegex(ValueError, "Connect the venture"):
            self.complete(2, rendered)
        identity = {"account": "44", "site": "28", "origin": SHA}
        with self.assertRaisesRegex(ValueError, "Unexpected venture evidence fields"):
            self.call("connect", main=rendered["main"], identity={**identity, "payment_token": "fixture"})
        connected = self.call("connect", main=rendered["main"], identity=identity)
        self.assertEqual(connected["done"][0], self.reports[0])
        self.assertEqual(connected["done"][1], rendered["done"][1])
        with self.assertRaisesRegex(ValueError, "unconnected local venture"):
            self.call("connect", main=connected["main"], identity=identity)
        dropped = self.complete(2, connected)
        restored = self.call("restore", main=dropped["main"], snapshot=rendered["main"])
        self.assertEqual(restored["done"], rendered["done"])
        self.assertEqual(self.call("status"), restored)

    def test_money_receipts_are_versioned_and_closed_to_secrets_and_false_settlement(self):
        state = self.call("status")
        for number in range(3):
            state = self.complete(number, state)
        modern = self.reports[3]
        legacy = {"checks": modern["checks"]}
        for invalid in [
            legacy,
            {**modern, "rules_version": True},
            {**modern, "money_rules": {**modern["money_rules"], "stripe_token": "fixture"}},
            {**modern, "money_rules": {**modern["money_rules"], "monthly_card_balance_load": "settled"}},
            {**modern, "money_rules": {**modern["money_rules"], "susu_ledger": "pending"}},
        ]:
            with self.assertRaises(ValueError):
                self.complete(3, state, invalid)
            self.assertEqual(self.call("status"), state)

        # A genuine older checkpoint still replays and accepts a new versioned launch.
        with WorkflowStore(self.path) as store, store.write():
            record(store, state, "complete", {"stage": "operations", "evidence": legacy})
        old = self.call("status")
        self.assertEqual(old["done"][3], legacy)
        self.assertEqual(self.complete(4, old)["done"][-1]["rules_version"], 2)

    def test_tampered_snapshot_refused(self):
        self.complete(0, self.call("status"))
        with WorkflowStore(self.path) as store, store.write():
            store.db.execute("UPDATE events SET payload=replace(payload,?,?)", ("Nerd Gang", "Another Title"))
        with self.assertRaisesRegex(ValueError, "digest mismatch"):
            self.call("status")


if __name__ == "__main__":
    unittest.main()
