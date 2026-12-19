"""Synthetic metadata tests only. No listening evidence."""
import importlib.util
import pathlib
import unittest
path = pathlib.Path(__file__).resolve().parent / "lmmi-listening-review.py"
if not path.exists():
    path = pathlib.Path(__file__).resolve().parents[1] / "scripts/lmmi-listening-review.py"
spec = importlib.util.spec_from_file_location("review", path)
review = importlib.util.module_from_spec(spec)
spec.loader.exec_module(review)


class TestReview(unittest.TestCase):
    def setUp(self):
        self.trials = [dict(trial_id=f"{v}{i}", variety="ht", voice=v, condition="learned",
                            prompt_id=f"p{i}", references=["Bonjou, mèsi anpil."])
                       for v in ("male", "female") for i in range(3)]
        self.rows = [dict(trial_id=t["trial_id"], listener_id=f"l{j}", transcript="bonjou mèsi anpil",
                          intelligibility=5, naturalness=5, regional_credibility=4, continuity=5)
                     for t in self.trials for j in range(5)]

    def test_complete(self):
        r = review.score(self.trials, self.rows)
        self.assertEqual(len(r["groups"]), 2)
        self.assertTrue(all(g["pilot_status"] == "meets_proposed_scores" for g in r["groups"]))
        self.assertFalse(r["release_authorized"])

    def test_no_masking_weak_voice(self):
        for row in self.rows:
            if row["trial_id"].startswith("male"):
                row["naturalness"] = 1
        r = review.score(self.trials, self.rows)
        self.assertEqual([g["pilot_status"] for g in r["groups"]], ["meets_proposed_scores", "below_proposed_scores"])

    def test_incomplete_and_empty(self):
        r = review.score(self.trials, self.rows[:-1])
        self.assertEqual(r["groups"][0]["pilot_status"], "insufficient_evidence")
        self.assertIsNone(review.score(self.trials, [])["groups"][0]["median_listener_metrics"]["wer"])

    def test_duplicate_and_bad_rating(self):
        with self.assertRaises(ValueError):
            review.score(self.trials, self.rows + [self.rows[0]])
        with self.assertRaises(ValueError):
            review.score(self.trials, [dict(self.rows[0], naturalness=True)])

    def test_unicode_and_wer(self):
        self.assertEqual(review.tokenise("MÈSI!"), review.tokenise("me\u0300si"))
        self.assertEqual(review.edits(["a", "b"], ["a", "c", "d"]), 2)
        self.assertEqual(review.edits(["a", "b"], []), 2)
        self.assertEqual(review.edits(["a"], ["a", "b", "c"]), 2)

    def test_variants(self):
        for trial in self.trials:
            trial["references"].append("bonjou mesi anpil")
        for row in self.rows:
            row["transcript"] = "Bonjou, mesi anpil"
        self.assertEqual(review.score(self.trials, self.rows)["groups"][0]["median_listener_metrics"]["wer"], 0)


if __name__ == "__main__":
    unittest.main()
