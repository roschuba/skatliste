import json
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))

from build_webspace import FILES


class VersionReleaseTests(unittest.TestCase):
    def test_running_worker_and_published_versions_match(self):
        version = json.loads((ROOT / "version.json").read_text(encoding="utf-8"))["version"]
        self.assertRegex(version, r"^\d+\.\d+\.\d+$")
        for name in ("js/app.js", "sw.js"):
            with self.subTest(name=name):
                source = (ROOT / name).read_text(encoding="utf-8")
                match = re.search(r"const APP_VERSION = '([^']+)';", source)
                self.assertIsNotNone(match)
                self.assertEqual(match.group(1), version)
        self.assertIn("version.json", FILES)


if __name__ == "__main__":
    unittest.main()
