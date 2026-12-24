import io
import json
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
import tempfile
import threading
import unittest
from unittest import mock
import urllib.error
import urllib.request

import spidermap
import verify_folder_trail


class TestSpiderMap(unittest.TestCase):
    def test_status_defaults_to_play_only(self):
        buf = io.StringIO()
        with mock.patch.dict("os.environ", {}, clear=False):
            with redirect_stdout(buf):
                rc = spidermap.main(["status"])
        self.assertEqual(rc, 0)
        data = json.loads(buf.getvalue())
        self.assertEqual(data["default_mode"], "play-only")
        self.assertFalse(data["work_features_enabled"])
        self.assertEqual(data["skins"], 9)

    def test_work_commands_disabled_by_default(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "workspace_demo"
            state = Path(tmp) / "state"
            root.mkdir()
            for cmd in (
                ["scan", str(root)],
                ["colony-init", "--roots", str(root), "--state", str(state)],
                ["colony-step", "--state", str(state)],
            ):
                err = io.StringIO()
                with mock.patch.dict("os.environ", {"SPIDERMAP_ENABLE_WORK": ""}, clear=False):
                    with redirect_stderr(err):
                        rc = spidermap.main(cmd)
                self.assertEqual(rc, spidermap.EXIT_WORK_DISABLED)
                self.assertIn("--enable-work", err.getvalue())
            self.assertFalse(state.exists())

    def test_scan_demo_schema_works_in_play_mode(self):
        buf = io.StringIO()
        with redirect_stdout(buf):
            rc = spidermap.main(["scan", "--demo"])
        self.assertEqual(rc, 0)
        data = json.loads(buf.getvalue())
        self.assertEqual(data["version"], 1)
        self.assertEqual(data["kind"], "spider-folders")
        self.assertEqual(len(data["folders"]), 9)
        self.assertFalse(data["truncated"])

    def test_play_server_serves_web_and_blocks_writes(self):
        server = spidermap.create_play_server(port=0)
        port = server.server_port
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/mode", timeout=3) as resp:
                self.assertEqual(resp.status, 200)
                mode = json.loads(resp.read().decode("utf-8"))
                self.assertEqual(mode["mode"], "play-only")
                self.assertFalse(mode["work_features_enabled"])
                self.assertTrue(mode["read_only"])
                self.assertEqual(mode["skins"], 9)

            for path in ("/", "/web/play-app.js", "/web/swarm-motion.js", "/web/demo-graph.js", "/web/sanitized-sample.js", "/web/mascots.svg"):
                with urllib.request.urlopen(f"http://127.0.0.1:{port}{path}", timeout=3) as resp:
                    self.assertEqual(resp.status, 200)
                    self.assertGreater(len(resp.read()), 100)

            req = urllib.request.Request(f"http://127.0.0.1:{port}/api/mode", method="POST", data=b"{}")
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                urllib.request.urlopen(req, timeout=3)
            self.assertEqual(ctx.exception.code, 405)

            with self.assertRaises(urllib.error.HTTPError) as ctx404:
                urllib.request.urlopen(f"http://127.0.0.1:{port}/spidermap.py", timeout=3)
            self.assertEqual(ctx404.exception.code, 404)
        finally:
            server.shutdown()
            server.server_close()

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
                buf = io.StringIO()
                with redirect_stdout(buf):
                    rc = spidermap.main(["scan", str(root), "--depth", "2", "--limit", "60", "--enable-work"])
            self.assertEqual(rc, 0)
            data = json.loads(buf.getvalue())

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

    def test_colony_init_step_and_verify_roundtrip_with_opt_in(self):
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
                init_buf = io.StringIO()
                with redirect_stdout(init_buf):
                    rc_init = spidermap.main(["colony-init", "--roots", str(root), "--state", str(state), "--enable-work"])
            self.assertEqual(rc_init, 0)
            init_info = json.loads(init_buf.getvalue())
            self.assertEqual(init_info["seed_roots"], 1)
            self.assertEqual(init_info["total_cards"], 1)

            step1_buf = io.StringIO()
            with redirect_stdout(step1_buf):
                rc1 = spidermap.main(["colony-step", "--state", str(state), "--budget", "6", "--extra", "1", "--enable-work"])
            self.assertEqual(rc1, 0)
            step1 = json.loads(step1_buf.getvalue())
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

            sidecar_path = state / "folder-trail.jsonl"
            lines = sidecar_path.read_text(encoding="utf-8").splitlines()
            sidecar_path.write_text("\n".join(lines[:-1]) + "\n", encoding="utf-8")
            rc_bad = verify_folder_trail.main(["--dir", str(state)])
            self.assertEqual(rc_bad, 1)

    def test_sanitized_sample_strict_allowlist_and_zero_leak(self):
        import re

        sample_js = (Path(__file__).resolve().parent.parent / "web" / "sanitized-sample.js").read_text(encoding="utf-8")
        m = re.search(r"const PACK = (\{.*\});", sample_js)
        self.assertIsNotNone(m, "PACK payload not found in sanitized-sample.js")
        pack = json.loads(m.group(1))
        rows = pack["rows"]
        self.assertGreaterEqual(len(rows), 1000)

        allow_generic = {
            "src", "source", "docs", "doc", "documentation", "tests", "test", "scripts",
            "assets", "public", "web", "server", "client", "api", "app", "apps", "cli",
            "lib", "pkg", "packages", "modules", "components", "styles", "css", "js",
            "images", "img", "icons", "fonts", "audio", "video", "media", "templates",
            "tools", "utils", "config", "configs", "schemas", "data", "models", "notebooks",
            "notes", "papers", "research", "knowledge", "wiki", "references", "guides",
            "specs", "reports", "benchmarks", "evals", "fixtures", "examples", "demos",
            "samples", "plugins", "skills", "workflows", "hooks", "prompts", "releases",
            "archive", "drafts", "outputs", "evidence", "views", "pages", "routes",
            "services", "core", "common", "shared", "types", "bin", "cmd", "internal",
            "static", "locales", "i18n", "ui", "ux", "layout", "state", "store", "db",
            "migrations", "figures", "charts", "tables", "slides", "design",
            "themes", "presets", "rules", "agents", "mcp", "runtime", "engine", "viewer",
        }
        anon_re = re.compile(r"^(?:project|workspace|kb|topic|guide|module|suite|bundle|artifact|draft|dir)-\d+$")
        root_names = {label for _, label in pack["roots"]}
        for slug, label in pack["roots"]:
            self.assertRegex(slug, r"^disk-[a-e]$")
            self.assertRegex(label, r"^Disk-[A-E] · ")
        for w in pack["workers"]:
            self.assertRegex(w, r"^小蜘蛛-[A-F]$")

        for idx, row in enumerate(rows):
            p_idx, r_idx, folder, role_idx, cov_idx, w_idx, b_idx = row
            self.assertLess(p_idx, idx, "Parent must appear before child in trail order")
            if p_idx < 0:
                self.assertIn(folder, root_names)
            else:
                self.assertTrue(
                    folder in allow_generic or bool(anon_re.fullmatch(folder)),
                    f"Non-allowlisted folder token leaked at row {idx}: {folder!r}",
                )

    def test_no_personal_paths_in_repo(self):
        repo_root = Path(__file__).resolve().parent.parent
        forbidden = ("/Volumes/SanDisk", "/Volumes/T7", "/Volumes/NAS", "/Users/mac", "haozehua", "otisdsaffg")
        checked_exts = {".py", ".md", ".txt", ".json", ".html", ".js", ".css", ".svg", ""}
        for path in repo_root.rglob("*"):
            if ".git" in path.parts or path.name == "test_spidermap.py" or not path.is_file():
                continue
            if path.suffix in checked_exts:
                text = path.read_text(encoding="utf-8", errors="ignore")
                for token in forbidden:
                    self.assertNotIn(token, text, f"Forbidden token {token!r} found in {path}")


if __name__ == "__main__":
    unittest.main()
