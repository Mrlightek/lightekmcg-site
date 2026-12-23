"""Synthetic local-only regression tests. Run with the film dependencies."""

import base64
import io
from pathlib import Path
import sys
import unittest

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from film.lii import correct_portrait, PREFIX


def sample(detail):
    image = Image.new("RGB", (256, 320), (144, 96, 67))
    draw = ImageDraw.Draw(image)
    for x in [80, 176]:
        draw.ellipse((x - 14, 89, x + 14, 105), fill="ivory")
        draw.ellipse(
            (x - 4, 90 if detail else 97, x + 4, 98 if detail else 105), fill="black"
        )
        if detail:
            for y in (110, 114, 119):
                draw.arc((x - 18, y - 7, x + 18, y + 4), 0, 180, fill=(70, 45, 30))
    f = io.BytesIO()
    image.save(f, format="PNG")
    return PREFIX + base64.b64encode(f.getvalue()).decode()


class Review(unittest.TestCase):
    def setUp(self):
        self.request = dict(
            consent="local-review-once", reference=sample(True), candidate=sample(False)
        )

    def test_recover_lines_and_gaze_without_approval(self):
        result = correct_portrait(self.request)
        report = result["evaluation"]
        self.assertLess(report["after"], report["before"])
        self.assertFalse(report["approved"])
        self.assertLessEqual(report["iterations"], 4)
        self.assertNotIn(PREFIX, str(report))
        image = Image.open(io.BytesIO(base64.b64decode(result["art"].split(",")[1])))
        self.assertLess(image.getpixel((80, 92))[0], image.getpixel((80, 102))[0])

    def test_no_invented_improvement(self):
        result = correct_portrait(
            dict(self.request, candidate=self.request["reference"])
        )
        self.assertEqual(result["evaluation"]["after"], 0)

    def test_boundaries(self):
        for patch in (
            dict(consent=None),
            dict(score=1),
            dict(probe=True),
            dict(approved=True),
            dict(reference="file:///tmp/x"),
            dict(candidate=PREFIX + "AA=="),
        ):
            with self.assertRaises(ValueError):
                correct_portrait(dict(self.request, **patch))

    def test_quit_does_not_open_or_wait_for_maintenance(self):
        swift = (ROOT / "macos/Studio.swift").read_text()
        self.assertNotIn(".terminateCancel", swift)
        self.assertNotIn("standardWindowButton(.closeButton)?.isEnabled = !busy", swift)
        self.assertNotIn("self.openFilmMaintenance(nil)", swift)
        self.assertIn("task.standardOutput = writer", swift)


if __name__ == "__main__":
    unittest.main()
