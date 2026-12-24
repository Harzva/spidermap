import io
import json
from contextlib import redirect_stdout
from pathlib import Path
import tempfile
import unittest
from unittest import mock

import spidermap
import verify_folder_trail


class TestSpiderMap(unittest.TestCase):
    def test_scan_demo_schema(self):
        buf = io.StringIO()
        with redirect_stdout(buf):
            rc = spidermap.main(["scan", "--demo"])
        self.assertEqual(rc, 0)
        data = json.loads(buf.getvalue())
        self.assertEqual(data["version"], 1)
        self.assertEqual(data["kind"], "spider-folders")
        self.assertEqual(len(data["folders"]), 9)
        self.assertFalse(data["truncated"])

    def test_scan_filters_hidden_symlinks_and_sensitive_dirs(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "workspace_demo"
            (root / "docs" / "guides").mkdir(parents=True)
            (root / "src").mkdir(parents=True)
            (root / ".hidden").mkdir(parents=True)
            (root / "node_modules" / "pkg").mkdir(parents=True)
            (root / "secrets").mkdir(parents=True)
            (root / "chat_history").mkdir(parents=True)
            (root / "deep" / "level2" / "level3").mkdir(parents=True)
            (root / "secret.txt").write_text("DO_NOT_READ", encoding="utf-8")
            (root / "link_to_docs").symlink_to(root / "docs")

            with mock.patch.object(spidermap, "project_root", return_value=(root.resolve(), root.lstat())):
                data = spidermap.scan(root, depth=2, limit=60)

            self.assertEqual(data["kind"], "spider-folders")
            self.assertIn("docs", data["folders"])
            self.assertIn("docs/guides", data["folders"])
            self.assertIn("src", data["folders"])
            self.assertNotIn(".hidden", data["folders"])
            self.assertNotIn("node_modules", data["folders"])
            self.assertNotIn("secrets", data["folders"])
            self.assertNotIn("chat_history", data["folders"])
            self.assertNotIn("link_to_docs", data["folders"])
            self.assertNotIn("deep/level2/level3", data["folders"])
            self.assertTrue(data["truncated"])

    def test_colony_init_step_and_verify_roundtrip(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            root = base / "sample_repo"
            state = base / "state"
            (root / "knowledge" / "papers").mkdir(parents=True)
            (root / "docs" / "notes").mkdir(parents=True)
            (root / "Session-Knowledge" / "Vault").mkdir(parents=True)
            (root / "chat_history" / "old").mkdir(parents=True)
            (root / "symlink_dir").symlink_to(root / "docs")

            with mock.patch.object(spidermap, "project_root", return_value=(root.resolve(), root.lstat())):
                init_info = spidermap.colony_init([str(root)], str(state))
            self.assertEqual(init_info["seed_roots"], 1)
            self.assertEqual(init_info["total_cards"], 1)

            step1 = spidermap.colony_step(str(state), budget=6, extra=1)
            self.assertEqual(step1["tick"], 1)
            self.assertEqual(step1["inspected"], 1)
            self.assertEqual(step1["added_cards"], 2)  # docs, knowledge

            step2 = spidermap.colony_step(str(state), budget=6, extra=1)
            self.assertEqual(step2["tick"], 2)
            self.assertEqual(step2["added_cards"], 2)  # notes, papers

            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = spidermap.main(["verify", "--state", str(state)])
            self.assertEqual(rc, 0)
            verified = json.loads(buf.getvalue())
            self.assertEqual(verified["nodes"], 5)
            self.assertEqual(verified["seed_roots"], 1)
            self.assertEqual(verified["max_verified_path_hops"], 2)

            # Tamper sidecar trail and confirm verify fails with non-zero exit code.
            sidecar_path = state / "folder-trail.jsonl"
            lines = sidecar_path.read_text(encoding="utf-8").splitlines()
            sidecar_path.write_text("\n".join(lines[:-1]) + "\n", encoding="utf-8")
            rc_bad = verify_folder_trail.main(["--dir", str(state)])
            self.assertEqual(rc_bad, 1)

    def test_no_personal_paths_in_repo(self):
        repo_root = Path(__file__).resolve().parent.parent
        forbidden = ("/Volumes/SanDisk", "/Volumes/T7", "/Volumes/NAS", "/Users/mac", "haozehua", "otisdsaffg")
        for path in repo_root.rglob("*"):
            if ".git" in path.parts or path.name == "test_spidermap.py" or not path.is_file():
                continue
            if path.suffix in {".py", ".md", ".txt", ".json", ""}:
                text = path.read_text(encoding="utf-8", errors="ignore")
                for token in forbidden:
                    self.assertNotIn(token, text, f"Forbidden token {token!r} found in {path}")


if __name__ == "__main__":
    unittest.main()
