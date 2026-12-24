import unittest
from studio_cloud_admission import admission


class AdmissionTest(unittest.TestCase):
    def test_alert(self):
        self.assertTrue(admission(1000, 300, 10)["alert"])

    def test_optional(self):
        with self.assertRaisesRegex(ValueError, "OPTIONAL"):
            admission(1000, 150, 10, optional=True)

    def test_pause(self):
        with self.assertRaisesRegex(ValueError, "PAUSED"):
            admission(1000, 100, 1)

    def test_reserve(self):
        with self.assertRaisesRegex(ValueError, "SCRATCH"):
            admission(1000, 200, 60)

    def test_admit(self):
        self.assertFalse(admission(1000, 800, 100)["alert"])

    def test_invalid(self):
        with self.assertRaises(ValueError):
            admission(1000, 2000, 1)
