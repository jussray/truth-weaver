import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

class ControlRoomFederationTest(unittest.TestCase):
    def test_manifest_identity_and_authority(self):
        m = json.loads((ROOT / ".control-room/repository.manifest.json").read_text())
        self.assertEqual(m["projectId"], "truth-weaver")
        self.assertEqual(m["repository"], {"provider": "github", "identifier": "jussray/truth-weaver", "defaultBranch": "main"})
        self.assertFalse(m["buildAssist"]["enabled"])
        self.assertIn("private legal notices or reports", m["privacy"]["forbiddenData"])

    def test_required_jobs_and_evidence(self):
        m = json.loads((ROOT / ".control-room/repository.manifest.json").read_text())
        workflow = (ROOT / ".github/workflows/verify.yml").read_text()
        self.assertIn("\n  verify:\n", workflow)
        self.assertIn("\n    name: Live main and exact candidate ancestry\n", workflow)
        self.assertEqual({s["id"] for s in m["verification"]["requiredSignals"] if s["required"]}, {"verify", "live-main-audit"})
        for c in m["capabilities"]:
            for path in c["evidencePaths"]:
                self.assertTrue((ROOT / path).is_file(), path)
            for assertion in c["usageAssertions"]:
                self.assertIn(assertion["path"], c["evidencePaths"])
                self.assertIn(assertion["marker"], (ROOT / assertion["path"]).read_text())

if __name__ == "__main__":
    unittest.main()
