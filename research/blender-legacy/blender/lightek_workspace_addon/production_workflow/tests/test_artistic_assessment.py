"""Exercise exact-artifact artistic rejection without Blender or a director account."""
from hashlib import sha256
import json
from pathlib import Path
import sys
import tempfile
import types
import unittest

module=types.ModuleType("lightek_blender_tools")
module.__path__=[str(Path(sys.argv.pop(1)).resolve())]
sys.modules[module.__name__]=module

from lightek_blender_tools.workflow_artistic import (
    ArtisticRevision, BASELINE_SOURCE_SHA256, CRITERIA, deny_known_previs, verify_artistic_assessment,
)

class Project:
    def __init__(self, root):
        self.root=Path(root)

    def relative(self, path):
        return (self.root/path).resolve().relative_to(self.root).as_posix()

    def fingerprint(self, path):
        return {"sha256":sha256((self.root/path).read_bytes()).hexdigest()}


class ArtisticEvidence(unittest.TestCase):
    def test_rename_does_not_promote_baseline(self):
        with self.assertRaises(ArtisticRevision):
            deny_known_previs({"path":"deliverable.mp4","sha256": BASELINE_SOURCE_SHA256})

    def test_requires_revision_on_failed_criterion_and_exact_digest(self):
        with tempfile.TemporaryDirectory() as directory:
            project=Project(directory)
            (project.root/'clip.mp4').write_bytes(b'unit test fixture')
            passed={key:{"status":"pass","evidence":"00:01 observed criterion in reviewed fixture"}
                    for key in CRITERIA}
            data={"motion_sha256":project.fingerprint("clip.mp4")["sha256"],"reviewer":"Test fixture",
                  "classification":"PRODUCTION_CANDIDATE","findings":passed}
            document=project.root/'review.json'
            document.write_text(json.dumps(data))
            self.assertEqual("review.json",verify_artistic_assessment(project,'clip.mp4','review.json'))
            passed["wardrobe"]["status"]="revision_required"
            document.write_text(json.dumps(data))
            with self.assertRaisesRegex(ArtisticRevision,'wardrobe'):
                verify_artistic_assessment(project,'clip.mp4','review.json')
            (project.root/'clip.mp4').write_bytes(b'changed unit test fixture')
            with self.assertRaisesRegex(ValueError,'exact reviewed motion'):
                verify_artistic_assessment(project,'clip.mp4','review.json')


if __name__=="__main__":
    unittest.main()
