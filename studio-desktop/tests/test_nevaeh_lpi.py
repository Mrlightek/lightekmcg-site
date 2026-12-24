"""Run: python3 -m unittest discover -s tests -p test_nevaeh_lpi.py"""
import os
import sqlite3
import unittest
from pathlib import Path
from types import SimpleNamespace
import tempfile
import subprocess
import sys
from unittest.mock import patch

import nevaeh_lpi as za
from film.lii_v1.lii import core, store


class GraphTests(unittest.TestCase):
    def test_all_contract_recipes(self):
        c = za.load_contracts()
        self.assertEqual(len(c["recipes"]), 34)
        for recipe in c["recipes"].values():
            result = za.backward_graph(recipe, c["capabilities"], c["quality"])
            self.assertEqual(result["state"], "blocked")
            self.assertEqual(result["status"], recipe["status"])
            reverse = result["reverseOrder"]
            self.assertEqual(len(reverse), len(recipe["stages"]))
            for key, node in result["nodes"].items():
                self.assertTrue(all(reverse.index(key) < reverse.index(p) for p in node["after"]))
                self.assertIn(["PROVIDER_RECEIPT_REQUIRED", node["capability"]], node["blockers"])

    def test_profile(self):
        p = za.load_contracts()["profiles"][za.PROFILE]
        args = dict(device="cpu", local=True, peak_mib=5120, available_mib=5120, active_heavy=0)
        self.assertEqual(za.admission(p, **args), [])
        for changes in [dict(device="gpu"), dict(local=False), dict(peak_mib=5121),
                        dict(available_mib=5119), dict(active_heavy=1), dict(peak_mib=None)]:
            self.assertTrue(za.admission(p, **(args | changes)))


class ProductionLockTests(unittest.TestCase):
    @unittest.skipUnless(os.name=="posix", "existing flock requires POSIX")
    def test_lii_respects_film_cross_process_lock(self):
        from film import managed, image_studio
        with tempfile.TemporaryDirectory() as temp, patch.object(managed,"ROOT",Path(temp)):
            code = ("from pathlib import Path; from film import managed; "
                    "import sys; managed.ROOT=Path(sys.argv[1]); "
                    "lock=managed.acquire_production(); print('held',flush=True); "
                    "sys.stdin.readline(); lock.close()")
            child = subprocess.Popen([sys.executable,"-c",code,temp],
                stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
            try:
                self.assertEqual(child.stdout.readline().strip(),"held")
                with patch.object(image_studio,"open_project") as open_project:
                    image_studio.drain("synthetic")
                    open_project.assert_not_called()  # no recovery or queue lease
            finally:
                child.communicate("\n",timeout=10)
            self.assertEqual(child.returncode,0)
            # On exception, the acquired lock must release.
            with patch.object(image_studio,"open_project",side_effect=RuntimeError("fixture")):
                with self.assertRaises(RuntimeError):
                    image_studio.drain("synthetic")
            with managed.acquire_production():
                pass


@unittest.skipUnless(os.environ.get("LS_SCHEMA_DDL"), "owner schema snapshot required")
class ReceiptTests(unittest.TestCase):
    def setUp(self):
        self.db = store.open_db(upstream=False)
        # Test-only DDL from the provided archive, never used as an app migration.
        self.db.executescript(Path(os.environ["LS_SCHEMA_DDL"]).read_text())
        self.p = store.add_project(self.db)
        self.actor = "desktop-test"
        self.job = "job-" + "a" * 20
        self.spec = dict(width=2, height=2, batch=1)
        self.fp = core.digest(["generate", self.spec])
        raw = core.png_write(2, 2, [(30, 60, 90, 255)] * 4)
        with store.tx(self.db):
            self.db.execute("INSERT INTO lii_worker VALUES(?,?,?,1)", (self.p,"desktop","local_intel"))
            store.submit(self.db,self.p,self.p,self.actor,"test","generate",self.spec,self.job)
        job, fence = store.lease(self.db,self.p,"desktop",100,ttl=60)
        store.complete(self.db,self.p,job,fence,[raw],101)

    def tearDown(self):
        self.db.close()

    def verify(self):
        return za.inspect_lii_receipt(self.db,self.p,self.p,self.job,self.actor,self.fp,1)

    def test_verified_bytes_and_no_lom_assets(self):
        receipt = self.verify()
        self.assertEqual(receipt["status"],"artifact_verified")
        self.assertEqual(receipt["visualApproval"],"unverified")
        self.assertEqual(self.db.execute("SELECT count(*) FROM assets").fetchone()[0],0)

    def test_tamper(self):
        self.db.execute("UPDATE lii_vault SET content=?", (b"bad",))
        with self.assertRaises(ValueError):
            self.verify()

    def test_wrong_actor_attempt_digest(self):
        for actor,fp,attempt in [("other",self.fp,1),(self.actor,"0"*64,1),(self.actor,self.fp,2)]:
            with self.assertRaises(ValueError):
                za.inspect_lii_receipt(self.db,self.p,self.p,self.job,actor,fp,attempt)

    def test_erase(self):
        self.db.execute("DELETE FROM lii_vault")
        with self.assertRaises(ValueError):
            self.verify()

    def test_preflight_records_blocker_without_queue_or_private_bytes(self):
        from film.lii_v1.lii.service import Service
        service = Service(self.db,self.p,self.p,self.actor,"agent",None,
                          ("Darwin","x86_64","20.6.0"))
        c = za.load_contracts()
        before = self.db.execute("SELECT count(*) FROM lii_job").fetchone()[0]
        result = za.record_lii_blockers(service,
            {"operation":"rights.publish","actor":self.actor,"mode":"autonomous",
             "args":{"secret":"private example only"}},c)
        self.assertIn("LII_PERMISSION",result["blockers"])
        self.assertIn("GATEKEEPER_LII_BINDING_UNVERIFIED",result["blockers"])
        self.assertEqual(self.db.execute("SELECT count(*) FROM lii_job").fetchone()[0],before)
        payload = self.db.execute("SELECT payload FROM lpi_journal").fetchone()[0]
        self.assertNotIn("private example only",payload)

    def test_existing_local_gatekeeper_boundary(self):
        import lci_service
        import time
        token = "synthetic-test-credential"
        now = int(time.time())
        # This is a test grant in the isolated in-memory schema, not a real grant.
        with store.tx(self.db):
            self.db.execute("INSERT INTO lci_grants VALUES(?,?,?,?,?,0)",
                (lci_service.digest(token.encode()), self.p, self.actor,
                 '["lci.perm.governance.read"]', now+300))
            lci_service.event(self.db,self.p,self.actor,"provision","issued",None,now)
        check = lambda **kw: za.gatekeeper_blockers(self.db, self.p,
            kw.get("actor",self.actor),kw.get("credential",token),kw.get("head","h"),1)
        self.assertEqual(check(),["GATEKEEPER_LII_BINDING_UNVERIFIED"])
        self.assertIn("LCI_ACTOR_MISMATCH",check(actor="different"))
        self.assertIn("STALE_PROJECT",check(head="stale"))
        self.assertIn("LCI_PERMISSION_OR_AUDIT_DENIED",check(credential="wrong"))
        self.db.execute("UPDATE lci_grants SET revoked=1")
        self.assertIn("LCI_PERMISSION_OR_AUDIT_DENIED",check())
        self.db.execute("UPDATE lci_grants SET revoked=0, expires=0")
        self.assertIn("LCI_PERMISSION_OR_AUDIT_DENIED",check())
        self.db.execute("UPDATE lci_grants SET expires=?",(now+300,))
        self.db.execute("UPDATE lci_events SET event='{}'")
        self.assertIn("LCI_PERMISSION_OR_AUDIT_DENIED",check())
        self.db.execute("INSERT INTO lci_halts VALUES(?)",(self.p,))
        self.assertIn("LCI_HALTED",check())

    def test_journal(self):
        s = SimpleNamespace(db=self.db,t=self.p,p=self.p,actor=self.actor)
        self.assertEqual(za.audit_lii_artifact(s,self.job,self.fp,1,"h",1)["state"],"artifact_verified")
        self.assertEqual(za.audit_lii_artifact(s,self.job,self.fp,1,"elsewhere",1)["state"],"blocked")
        self.assertEqual(self.db.execute("SELECT count(*) FROM lpi_journal").fetchone()[0],2)
        self.assertEqual(self.db.execute("SELECT count(*) FROM commits").fetchone()[0],0)


if __name__ == "__main__":
    unittest.main()
