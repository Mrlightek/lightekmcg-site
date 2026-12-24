"""Real native admission guard tests (not a model or Big Sur proof)."""
import json
from pathlib import Path
import resource
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from film import lii

HEADER = Path(lii.__file__).with_name("lii_cpu_guard.h")


@unittest.skipUnless(shutil.which("c++"), "C++ compiler unavailable")
class NativeGuardTests(unittest.TestCase):
    def setUp(self):
        self.folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.cli = self.folder / "sd-cli"

    def build(self, prefix=""):
        source = self.folder / "main.cpp"
        source.write_text(prefix + '#include "lii_cpu_guard.h"\n'
                          'int main(int argc, const char* argv[]) {\n'
                          'const int guard = ltk_cpu_guard(argc, argv);\n'
                          'if (guard >= 0) return guard;\n'
                          'puts("MODEL_ENTRY"); return 0; }\n')
        subprocess.run(["c++", "-std=c++17", "-I", str(HEADER.parent), str(source),
                        "-o", str(self.cli)], check=True)
        (self.folder / "install.json").write_text(json.dumps({
            "engine": lii.digest(self.cli), "cpuGuard": lii.native_guard_fingerprint()}))

    def invoke(self, *args):
        return subprocess.run(lii.bounded_cpu_command([str(self.cli), *args]),
                              capture_output=True, text=True, timeout=15)

    def test_native_proof_and_normal_entry(self):
        self.build()
        result = self.invoke("--lightek-cpu-limit-proof")
        self.assertEqual(result.returncode, 0, result.stderr)
        receipt = json.loads(result.stdout)
        self.assertTrue(lii._valid_limit(receipt))
        self.assertEqual(receipt["method"], "native-entry-v1")
        self.assertEqual(self.invoke().stdout.strip(), "MODEL_ENTRY")
        with patch("platform.system", return_value="Darwin"):
            self.assertEqual(lii.verify_cpu_limit(self.folder), receipt)
            (self.folder / "install.json").write_text("{}")
            with self.assertRaises(lii.CpuLimitError):
                lii.verify_cpu_limit(self.folder)

    def test_guard_does_not_raise_tighter_inherited_cap(self):
        self.build()
        limit = 256 * 1024**2
        result = subprocess.run([str(self.cli), "--lightek-cpu-limit-proof"],
                                preexec_fn=lambda: resource.setrlimit(resource.RLIMIT_AS, (limit, limit)),
                                capture_output=True, text=True, timeout=15)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(result.stdout)["hardBytes"], limit)

    def test_accepted_oversized_mapping_blocks_model_entry(self):
        # Simulate a kernel that ignores RLIMIT_AS for mmap. No large real
        # mapping is created, and the production header contains no test switch.
        self.build('#include <sys/mman.h>\n'
                   'static void *fake_mmap(void *, size_t, int, int, int, off_t) { return (void*)4096; }\n'
                   'static int fake_munmap(void *, size_t) { return 0; }\n'
                   '#define mmap fake_mmap\n#define munmap fake_munmap\n')
        result = self.invoke("--lightek-cpu-limit-proof")
        self.assertEqual(result.returncode, 86)
        self.assertFalse(json.loads(result.stdout)["oversizedMappingRejected"])
        run = self.invoke()
        self.assertEqual(run.returncode, 86)
        self.assertNotIn("MODEL_ENTRY", run.stdout)
        with patch("platform.system", return_value="Darwin"):
            with self.assertRaises(lii.CpuLimitError):
                lii.verify_cpu_limit(self.folder)


if __name__ == "__main__":
    unittest.main()
