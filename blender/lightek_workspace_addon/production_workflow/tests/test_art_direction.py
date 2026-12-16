"""Art direction and assignment regression on the nine-stage ledger."""
import sys
import tempfile
import types
import unittest
from pathlib import Path

package = types.ModuleType("lightek_blender_tools")
package.__path__ = [sys.argv.pop(1)]
sys.modules[package.__name__] = package
from lightek_blender_tools.art_direction import partition, region
from lightek_blender_tools.production_workflow import Workflow, WorkflowError


class DirectionTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.workflow = Workflow(self.root)
        self.workflow.initialize("Review", "documentary")
        (self.root / "reference.jpg").write_bytes(b"reference")
        (self.root / "deliverable.jpg").write_bytes(b"deliverable")

    def record(self, key="eyes", **changes):
        values = dict(title="Eyes", task="character_development", scope="project", subject="Review",
                      category="character", usage="inspiration", source="Director review", attribution="Unverified",
                      rights="Inspiration only", reference="reference.jpg", basis="observation", department="character",
                      tool="Character Creator", requirement="Separate iris and sclera",
                      validation="Compare successive glances in a close-up", annotation=region("pin", (.4,.5)))
        self.workflow.record_direction(key, **dict(values, **changes))

    def test_targeted_revision_and_render_lock(self):
        with self.workflow.transaction() as state:
            for item in state["tasks"].values():
                item["state"] = "approved"
        self.record()
        state = self.workflow.load()
        self.assertEqual(state["tasks"]["character_development"]["state"], "revision_required")
        self.assertEqual(state["tasks"]["world_environment"]["state"], "approved")
        self.assertEqual(state["tasks"]["director_approval"]["state"], "revision_required")
        self.assertEqual(self.workflow.outstanding_direction(state), ["eyes"])
        with self.assertRaisesRegex(WorkflowError, "art direction"):
            self.workflow.authorize("render")

    def test_revision_evidence_bound_to_submitted_asset(self):
        self.record()
        with self.workflow.transaction() as state:
            state["tasks"]["pre_production"]["state"] = "approved"
            target = state["tasks"]["character_development"]
            target["state"] = "ready_for_review"
            target["artifacts"] = {"support:face": self.workflow.fingerprint("deliverable.jpg")}
        with self.assertRaisesRegex(WorkflowError, "listed"):
            self.workflow._review_direction("eyes", "Director", "Reviewed", approve=True, deliverable="reference.jpg")
        self.workflow._review_direction("eyes", "Director", "Reviewed", approve=True, deliverable="deliverable.jpg")
        self.assertFalse(self.workflow.outstanding_direction(self.workflow.load()))
        (self.root / "deliverable.jpg").write_bytes(b"changed")
        self.assertEqual(self.workflow.outstanding_direction(self.workflow.refresh()), ["eyes"])

    def test_assignment_uses_existing_claim(self):
        self.workflow.assign_department("pre_production", "development", "worker", "Assigned Worker")
        with self.assertRaisesRegex(WorkflowError, "assigned operator"):
            self.workflow.claim("pre_production", "Another Worker")
        self.assertTrue(self.workflow.claim("pre_production", "Assigned Worker"))

    def test_scope_override_and_invalid_markup(self):
        self.record()
        self.record("close", scope="shot", subject="Close", overrides="eyes")
        self.assertEqual(list(partition(self.workflow.load(), [("project", "Review"), ("shot", "Close")])), ["close"])
        self.assertEqual(list(partition(self.workflow.load(), [("project", "Review"), ("shot", "Wide")])), ["eyes"])
        with self.assertRaises(ValueError):
            region("box", (.6,.2,.4,.3))
        with self.assertRaises(ValueError):
            region("pin", (float("nan"),.5))


if __name__ == "__main__":
    unittest.main()
