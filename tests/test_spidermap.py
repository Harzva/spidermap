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

import math
import spidermap
import constellation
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

            for path in ("/", "/web/play-app.js", "/web/swarm-motion.js", "/web/demo-graph.js", "/web/sanitized-sample.js", "/web/kb-constellation.js", "/web/mascots.svg"):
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
        pack_line = next((ln.strip() for ln in sample_js.splitlines() if ln.strip().startswith("const PACK = ")), None)
        self.assertIsNotNone(pack_line, "PACK payload not found in sanitized-sample.js")
        pack = json.loads(pack_line[len("const PACK = "):-1])
        rows = pack["rows"]
        self.assertGreaterEqual(len(rows), 1200)
        self.assertEqual(pack["meta"]["source_total_dirs"], 46046)
        self.assertEqual(pack["meta"]["source_roots"], 21)

        allow_generic = {
            "agent-hub", "agents", "api", "app", "apps", "archive", "assets", "atlas",
            "audio", "audio-fx", "benchmarks", "bin", "build-pkg", "catalog", "charts",
            "cli", "client", "cmd", "common", "components", "config", "configs",
            "context-hub", "context-press", "core", "css", "data", "dataset", "datasets",
            "demos", "design", "doc", "docs", "documentation", "domains", "drafts",
            "eng-builds", "engine", "evals", "evidence", "examples", "exports", "figures",
            "fixtures", "fonts", "guides", "hooks", "i18n", "icons", "images", "img",
            "instances", "internal", "js", "kb-index", "knowledge", "layout", "lenses",
            "lib", "locales", "media", "migrations", "models", "modules", "motion-lab",
            "notebooks", "notes", "open-source", "outputs", "packages", "pages", "papers",
            "pkg", "plugins", "presets", "prompts", "proto-spec", "public", "ref-projects",
            "references", "registry", "releases", "renders", "reports", "research",
            "research-notes", "routes", "rsi-research", "rules", "runtime", "samples",
            "sandbox-ws", "schemas", "scripts", "server", "services", "shared", "skills",
            "slides", "source", "spec-kit", "specs", "src", "state", "static", "store",
            "styles", "tables", "templates", "test", "tests", "themes", "toolchains",
            "tools", "tools-lib", "types", "ui", "ui-assets", "utils", "video", "viewer",
            "views", "web", "wiki", "workflows", "db",
        }
        anon_re = re.compile(
            r"^(?:project|workspace|kb|kb-topic|topic|guide|module|suite|bundle|artifact|draft|draft-set|output-set|research-notes|dir|pkg)-\d+$"
        )
        root_names = {label for _, label in pack["roots"]}
        for slug, label in pack["roots"]:
            self.assertRegex(slug, r"^zone-[a-z]+$")
            self.assertRegex(label, r"^Zone-[A-H] · ")
        for w in pack["workers"]:
            self.assertRegex(w, r"^小蜘蛛-[A-F]$")

        for idx, row in enumerate(rows):
            p_idx, r_idx, folder, role_idx, cov_idx, w_idx, b_idx, bucket_idx = row
            self.assertLess(p_idx, idx, "Parent must appear before child in trail order")
            self.assertIn(bucket_idx, range(len(pack["buckets"])))
            if p_idx < 0:
                self.assertIn(folder, root_names)
            else:
                self.assertTrue(
                    folder in allow_generic or bool(anon_re.fullmatch(folder)),
                    f"Non-allowlisted folder token leaked at row {idx}: {folder!r}",
                )

    def test_kb_constellation_metadata_and_zero_leak(self):
        kb_js = (Path(__file__).resolve().parent.parent / "web" / "kb-constellation.js").read_text(encoding="utf-8")
        self.assertIn("SpiderKBConstellation", kb_js)
        self.assertIn('"raw_records":6581', kb_js.replace(" ", ""))
        self.assertIn('"unique_records":6458', kb_js.replace(" ", ""))
        self.assertIn('"total_kbs":12', kb_js.replace(" ", ""))
        self.assertIn('"dedup_overlap":123', kb_js.replace(" ", ""))
        self.assertIn("protocol-only", kb_js)
        self.assertIn("metadata-only", kb_js)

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


class TestConstellationCLI(unittest.TestCase):
    def _assert_snapshot_invariants(self, snap, expect_geometry=True):
        self.assertIn("meta", snap)
        self.assertIn("dirs", snap)
        self.assertIn("edges", snap)
        self.assertIn("trail", snap)
        self.assertIn("runs", snap)
        dirs, edges, trail = snap["dirs"], snap["edges"], snap["trail"]
        self.assertEqual(len(dirs), len(edges))
        self.assertEqual(len(dirs), len(trail))
        seen = set()
        roots = []
        for idx, step in enumerate(trail, 1):
            self.assertEqual(step["seq"], idx)
            nid = step["to"]
            pid = step["from"]
            self.assertNotIn(nid, seen)
            self.assertIn(nid, dirs)
            self.assertIn(nid, edges)
            node = dirs[nid]
            edge = edges[nid]
            self.assertEqual(node["id"], nid)
            self.assertEqual(node["parent_id"], pid)
            self.assertEqual(edge["from"], pid)
            self.assertEqual(edge["to"], nid)
            self.assertEqual(edge["relation"], step["relation"])
            self.assertEqual(step["relation"], "contains_folder" if pid is not None else "seed_folder")
            if pid is None:
                roots.append(nid)
            else:
                self.assertIn(pid, seen)
            self.assertIsInstance(step["worker"], str)
            self.assertIsInstance(step["time"], str)
            seen.add(nid)
        if expect_geometry:
            geom = snap["native_geometry"]
            self.assertEqual(geom["schema"], 1)
            self.assertEqual(len(geom["xyz"]), len(trail))
            self.assertEqual(len(geom["regions"]), len(roots))
            for reg in geom["regions"]:
                self.assertEqual(len(reg), 4)
                self.assertIn(reg[0], roots)
                self.assertGreater(reg[3], 0)
            for pt in geom["xyz"]:
                self.assertEqual(len(pt), 3)
                for coord in pt:
                    self.assertTrue(math.isfinite(coord))
            self.assertIn("links", snap)
        else:
            self.assertNotIn("native_geometry", snap)

    def _make_v1_foldermap(self, num_roots=10):
        dirs, edges, trail = {}, {}, []
        seq = 0
        for r in range(num_roots):
            rid = f"r-{r:02d}"
            seq += 1
            dirs[rid] = {
                "id": rid,
                "path": f"/Users/alice/PrivateClient{r}",
                "name": f"PrivateClient{r}",
                "parent_id": None,
                "depth": 0,
                "disk": "dev-1",
                "dev": 1,
                "role": "project",
                "seed_rank": 4,
                "coverage": "first_layer_checked",
            }
            step = {"seq": seq, "from": None, "to": rid, "relation": "seed_folder", "evidence": "user_seed_root"}
            trail.append(step)
            edges[rid] = {k: v for k, v in step.items() if k != "seq"}
            for name, role in (("src", "source_code"), ("SecretDocs", "documentation"), ("NotesAlice", "knowledge_candidate"), ("tests", "tests")):
                cid = f"{rid}-{name}"
                seq += 1
                dirs[cid] = {
                    "id": cid,
                    "path": f"/Users/alice/PrivateClient{r}/{name}",
                    "name": name,
                    "parent_id": rid,
                    "depth": 1,
                    "disk": "dev-1",
                    "dev": 1,
                    "role": role,
                    "seed_rank": 1,
                    "coverage": "discovered_only",
                }
                cstep = {"seq": seq, "from": rid, "to": cid, "relation": "contains_folder", "evidence": "scandir_tick_1"}
                trail.append(cstep)
                edges[cid] = {k: v for k, v in cstep.items() if k != "seq"}
        return {
            "schema": "spidermap.foldermap.v1",
            "tick": 1,
            "max_entries": 2000,
            "roots": [f"/Users/alice/PrivateClient{r}" for r in range(num_roots)],
            "signals": {},
            "dirs": dirs,
            "edges": edges,
            "trail": trail,
        }

    def _make_v0_foldermap(self):
        dirs = {
            "a1": {
                "id": "a1",
                "folder": "AliceSecretWorkspace",
                "path": "/Volumes/WorkDisk/AliceSecretWorkspace",
                "parent_id": None,
                "area": "AliceDisk",
                "role": "area",
                "evidence": "explicit_workspace_seed",
                "coverage": "first_layer_checked",
                "visible_child_dirs": 12,
            },
            "a2": {
                "id": "a2",
                "folder": "docs",
                "path": "/Volumes/WorkDisk/AliceSecretWorkspace/docs",
                "parent_id": "a1",
                "area": "AliceDisk",
                "role": "documentation",
                "evidence": "dir_scan",
                "coverage": "first_layer_checked",
                "visible_child_dirs": 3,
            },
            "a3": {
                "id": "a3",
                "folder": "ConfidentialBrief",
                "path": "/Volumes/WorkDisk/AliceSecretWorkspace/docs/ConfidentialBrief",
                "parent_id": "a2",
                "area": "AliceDisk",
                "role": "knowledge_candidate",
                "evidence": "dir_scan",
                "coverage": "discovered_not_entered",
                "visible_child_dirs": 0,
            },
            "b1": {
                "id": "b1",
                "folder": "BobRepo",
                "path": "/Users/bob/BobRepo",
                "parent_id": None,
                "area": "BobArea",
                "role": "project",
                "evidence": "explicit_workspace_seed",
                "coverage": "first_layer_checked",
                "visible_child_dirs": 8,
            },
            "b2": {
                "id": "b2",
                "folder": "data",
                "path": "/Users/bob/BobRepo/data",
                "parent_id": "b1",
                "area": "BobArea",
                "role": "unclassified",
                "evidence": "dir_scan",
                "coverage": "offline_or_missing",
                "visible_child_dirs": 2,
            },
        }
        trail = [
            {"seq": 1, "run": "run-1", "time": "2026-12-20T00:00:00Z", "worker": "alice-bot", "from": None, "to": "a1", "relation": "seed_folder", "evidence": "explicit_workspace_seed", "outcome": "first_layer_checked"},
            {"seq": 2, "run": "run-1", "time": "2026-12-20T00:01:00Z", "worker": "alice-bot", "from": "a1", "to": "a2", "relation": "contains_folder", "evidence": "dir_scan", "outcome": "first_layer_checked"},
            {"seq": 3, "run": "run-1", "time": "2026-12-20T00:02:00Z", "worker": "alice-bot", "from": "a2", "to": "a3", "relation": "contains_folder", "evidence": "dir_scan", "outcome": "discovered_not_entered"},
            {"seq": 4, "run": "run-2", "time": "2026-12-20T00:03:00Z", "worker": "bob-bot", "from": None, "to": "b1", "relation": "seed_folder", "evidence": "explicit_workspace_seed", "outcome": "first_layer_checked"},
            {"seq": 5, "run": "run-2", "time": "2026-12-20T00:04:00Z", "worker": "bob-bot", "from": "b1", "to": "b2", "relation": "contains_folder", "evidence": "dir_scan", "outcome": "offline_or_missing"},
        ]
        edges = {s["to"]: {k: v for k, v in s.items() if k != "seq"} for s in trail}
        runs = [{"id": "run-1", "mode": "scan", "summary": "scanned /Users/alice"}, {"id": "run-2", "mode": "scan", "summary": "scanned /Users/bob"}]
        return {"schema": "spider-folder-discovery-v0", "dirs": dirs, "edges": edges, "trail": trail, "runs": runs, "colony_signals": {}}

    def test_privacy_audit_catches_raw_and_decoded_leaks(self):
        cases = [
            ("abs_users_path", "/Users/alice/Documents"),
            ("abs_users_path", r"\/Users\/alice\/Documents"),
            ("abs_users_path", r"\u002fUsers\u002falice\u002fdocs"),
            ("abs_users_path", "%2FUsers%2Falice%2Fdocs"),
            ("abs_users_path", "&#47;Users&#47;alice&#47;docs"),
            ("abs_volumes_path", "/Volumes/MySecretDisk/proj"),
            ("abs_private_sys_path", "/private/var/folders/xx"),
            ("file_uri", "file:///etc/passwd"),
            ("home_tilde_path", "~/.ssh/config"),
            ("email", "contact alice.smith@example.org today"),
            ("phone_cn_mobile", "tel 13812345678"),
            ("phone_formatted", "call 415-555-0199"),
            ("private_ip_10", "host 10.20.30.40"),
            ("private_ip_192", "host 192.168.1.42"),
            ("private_ip_172", "host 172.16.8.9"),
            ("api_key_sk", "token sk-proj1234567890abcdef"),
            ("api_key_aiza", "key AIzaSyABCDEFGHIJKLMNOPQRST"),
            ("api_key_ghp", "pat ghp_1234567890abcdef123456"),
            ("api_key_xox", "slack xoxb-1234567890-abcdef"),
        ]
        for expected_rule, payload in cases:
            hits = constellation.audit_privacy(payload)
            rules = {h["rule"] for h in hits}
            self.assertIn(expected_rule, rules, f"Expected {expected_rule} for {payload!r}, got {rules}")

        # Clean sanitized text should produce zero hits
        clean = '{"dirs":{"d-0001":{"folder":"Zone-A","path":"starmap/local-starmap-spine/zone-a","count_bucket":"10-49","time":"2026-12-24T08:00:04Z"}}}'
        self.assertEqual(constellation.audit_privacy(clean), [])

    def test_export_constellation_v1_sanitize_no_work_flag_required(self):
        with tempfile.TemporaryDirectory() as tmp:
            state = Path(tmp) / "state"
            state.mkdir()
            fm_path = state / "foldermap.json"
            original = json.dumps(self._make_v1_foldermap(num_roots=10), ensure_ascii=False)
            fm_path.write_text(original, encoding="utf-8")
            out_path = Path(tmp) / "out-constellation.json"

            buf = io.StringIO()
            with mock.patch.dict("os.environ", {"SPIDERMAP_ENABLE_WORK": ""}, clear=False):
                with redirect_stdout(buf):
                    rc = spidermap.main([
                        "export-constellation",
                        "--state", str(state),
                        "--out", str(out_path),
                        "--mode", "sanitize",
                        "--preset", "constellation",
                        "--max-nodes", "55",
                    ])
            self.assertEqual(rc, 0)
            receipt = json.loads(buf.getvalue())
            self.assertEqual(receipt["privacy_hits"], 0)
            self.assertEqual(receipt["mode"], "sanitize")
            self.assertEqual(receipt["preset"], "constellation")
            self.assertEqual(receipt["zones"], 8)  # 10 roots grouped into <= 8 balanced zones
            self.assertLessEqual(receipt["nodes"], 55)
            # Input foldermap must remain completely untouched
            self.assertEqual(fm_path.read_text(encoding="utf-8"), original)

            rendered = out_path.read_text(encoding="utf-8")
            self.assertEqual(constellation.audit_privacy(rendered), [])
            for leaked in ("alice", "PrivateClient", "SecretDocs", "NotesAlice", "/Users/"):
                self.assertNotIn(leaked, rendered)

            snap = json.loads(rendered)
            self._assert_snapshot_invariants(snap, expect_geometry=True)
            folders = {n["folder"] for n in snap["dirs"].values()}
            self.assertIn("src", folders)
            self.assertIn("tests", folders)
            self.assertTrue(any(f.startswith("Zone-") for f in folders))
            self.assertTrue(any(f.startswith("pkg-") or f.startswith("dir-") or f.startswith("kb-topic-") for f in folders))
            self.assertIn("local-starmap-spine", snap["dirs"])
            # All 8 zones must be represented
            zone_nodes = [n for n in snap["dirs"].values() if n["parent_id"] == "local-starmap-spine"]
            self.assertEqual(len(zone_nodes), 8)
            # Verify deterministic orbital geometry (no duplicate xyz coords)
            coords = [tuple(p) for p in snap["native_geometry"]["xyz"]]
            self.assertEqual(len(coords), len(set(coords)))

    def test_export_constellation_v0_sample_and_local_modes(self):
        with tempfile.TemporaryDirectory() as tmp:
            fm_path = Path(tmp) / "v0.json"
            fm_path.write_text(json.dumps(self._make_v0_foldermap(), ensure_ascii=False), encoding="utf-8")

            # Sample preset in sanitize mode
            out_sample = Path(tmp) / "sample.json"
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = spidermap.main([
                    "export-constellation",
                    "--input", str(fm_path),
                    "--out", str(out_sample),
                    "--mode", "sanitize",
                    "--preset", "sample",
                ])
            self.assertEqual(rc, 0)
            snap_s = json.loads(out_sample.read_text(encoding="utf-8"))
            self._assert_snapshot_invariants(snap_s, expect_geometry=False)
            self.assertEqual(snap_s["meta"]["source_schema"], "spider-folder-discovery-v0")
            self.assertNotIn("AliceSecretWorkspace", out_sample.read_text(encoding="utf-8"))
            self.assertNotIn("ConfidentialBrief", out_sample.read_text(encoding="utf-8"))
            self.assertNotIn("alice-bot", out_sample.read_text(encoding="utf-8"))

            # Local mode keeps short basenames without absolute OS prefixes
            out_local = Path(tmp) / "local.json"
            buf2 = io.StringIO()
            with redirect_stdout(buf2):
                rc2 = spidermap.main([
                    "export-constellation",
                    "--input", str(fm_path),
                    "--out", str(out_local),
                    "--mode", "local",
                    "--preset", "constellation",
                ])
            self.assertEqual(rc2, 0)
            local_text = out_local.read_text(encoding="utf-8")
            snap_l = json.loads(local_text)
            self._assert_snapshot_invariants(snap_l, expect_geometry=True)
            folders_l = {n["folder"] for n in snap_l["dirs"].values()}
            self.assertIn("AliceSecretWorkspace", folders_l)
            self.assertIn("ConfidentialBrief", folders_l)
            self.assertNotIn("/Users/", local_text)
            self.assertNotIn("/Volumes/", local_text)

    def test_export_constellation_fail_closed_privacy_blocks_write(self):
        with tempfile.TemporaryDirectory() as tmp:
            fm_path = Path(tmp) / "fm.json"
            fm_path.write_text(json.dumps(self._make_v0_foldermap(), ensure_ascii=False), encoding="utf-8")
            out_path = Path(tmp) / "should-not-exist.json"

            leaked_render = json.dumps({"bad": "/Users/alice/secret", "key": "sk-1234567890abcdef"})
            err = io.StringIO()
            with mock.patch.object(constellation, "render_output", return_value=leaked_render):
                with redirect_stderr(err):
                    rc = spidermap.main([
                        "export-constellation",
                        "--input", str(fm_path),
                        "--out", str(out_path),
                        "--mode", "sanitize",
                    ])
            self.assertEqual(rc, spidermap.EXIT_PRIVACY_BLOCKED)
            self.assertFalse(out_path.exists())
            self.assertIn("abs_users_path", err.getvalue())
            self.assertIn("api_key_sk", err.getvalue())
            # Must NOT echo secret value into stderr
            self.assertNotIn("sk-1234567890abcdef", err.getvalue())

    def test_export_kb_registry_and_js_bundles(self):
        registry = {
            "schema": "kb-registry/1.0",
            "count": 3,
            "indexed": 2,
            "delegated": 1,
            "dedup_overlap": 10,
            "links": [
                {"from": "ui-kb", "to": "asset-kb", "relation": "dedup_overlap", "overlap": 10, "bidirectional": True, "label": "shared"},
            ],
            "libraries": [
                {
                    "id": "ui-kb",
                    "title": "UI Library",
                    "description": "UI components and layout tokens",
                    "adapter": "json",
                    "profile": "ui",
                    "mode": "indexed",
                    "route": "/Users/alice/secret/ui-kb",
                    "status": "ready",
                    "records": 120,
                    "nativeTotal": 120,
                    "buildId": "b1",
                    "kinds": ["components", "templates"],
                },
                {
                    "id": "asset-kb",
                    "title": "Asset KB",
                    "description": "Contact alice@example.org for /Volumes/NAS/assets",
                    "adapter": "json",
                    "profile": "asset",
                    "mode": "indexed",
                    "route": "/Volumes/NAS/asset-kb",
                    "status": "ready",
                    "records": 80,
                    "nativeTotal": 80,
                    "buildId": "b2",
                    "kinds": ["models", "icons"],
                },
                {
                    "id": "exp-kb",
                    "title": "Experiment KB",
                    "description": "Controlled ablation protocols",
                    "adapter": "json",
                    "profile": "research",
                    "mode": "protocol-only",
                    "route": "/Users/alice/exp-kb",
                    "status": "ready",
                    "records": 4,
                    "nativeTotal": 4,
                    "buildId": "b3",
                    "kinds": ["protocols"],
                },
            ],
        }
        with tempfile.TemporaryDirectory() as tmp:
            reg_path = Path(tmp) / "kb-registry.json"
            reg_path.write_text(json.dumps(registry, ensure_ascii=False), encoding="utf-8")

            # Drop-in KB JS bundle
            out_js = Path(tmp) / "kb-constellation.js"
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc = spidermap.main([
                    "export-constellation",
                    "--kb-registry", str(reg_path),
                    "--out", str(out_js),
                    "--mode", "sanitize",
                    "--preset", "constellation",
                    "--max-nodes", "30",
                    "--global-name", "SpiderKBConstellation",
                ])
            self.assertEqual(rc, 0)
            js_text = out_js.read_text(encoding="utf-8")
            self.assertIn("SpiderKBConstellation", js_text)
            self.assertIn("buildConstellationSnapshot", js_text)
            self.assertIn("protocol-only", js_text)
            self.assertNotIn("/Users/", js_text)
            self.assertNotIn("/Volumes/", js_text)
            self.assertNotIn("alice@example.org", js_text)
            self.assertEqual(constellation.audit_privacy(js_text), [])

            # Also verify simple list KB registry format
            simple_reg = Path(tmp) / "simple-kbs.json"
            simple_reg.write_text(json.dumps([
                {"id": "docs-kb", "records": 42, "profile": "generic", "epistemic": "metadata-only", "description": "Docs index"},
                {"id": "code-kb", "records": 18, "profile": "code", "epistemic": "indexed-metadata", "description": "Code index"},
            ]), encoding="utf-8")
            out_simple = Path(tmp) / "simple.json"
            with redirect_stdout(io.StringIO()):
                rc_s = spidermap.main(["export-constellation", "--kb-registry", str(simple_reg), "--out", str(out_simple), "--max-nodes", "24"])
            self.assertEqual(rc_s, 0)
            snap = json.loads(out_simple.read_text(encoding="utf-8"))
            self._assert_snapshot_invariants(snap, expect_geometry=True)
            self.assertEqual(snap["meta"]["total_kbs"], 2)
            self.assertEqual(snap["meta"]["raw_records"], 60)

            # Drop-in SpiderSanitizedSample JS bundle
            fm_path = Path(tmp) / "fm.json"
            fm_path.write_text(json.dumps(self._make_v0_foldermap(), ensure_ascii=False), encoding="utf-8")
            out_sample_js = Path(tmp) / "sanitized-sample.js"
            with redirect_stdout(io.StringIO()):
                rc_sj = spidermap.main([
                    "export-constellation",
                    "--input", str(fm_path),
                    "--out", str(out_sample_js),
                    "--preset", "sample",
                    "--global-name", "SpiderSanitizedSample",
                ])
            self.assertEqual(rc_sj, 0)
            sj_text = out_sample_js.read_text(encoding="utf-8")
            self.assertIn("SpiderSanitizedSample", sj_text)
            self.assertIn("buildSanitizedSnapshot", sj_text)

    def test_play_server_custom_data_and_validation(self):
        with tempfile.TemporaryDirectory() as tmp:
            data_path = Path(tmp) / "custom.json"
            fm_path = Path(tmp) / "fm.json"
            fm_path.write_text(json.dumps(self._make_v0_foldermap(), ensure_ascii=False), encoding="utf-8")
            constellation.export_constellation(input_path=str(fm_path), out_path=str(data_path), max_nodes=25)

            # Without --data: custom_data_available=False and /api/custom-data -> 404
            srv_no = spidermap.create_play_server(port=0)
            t_no = threading.Thread(target=srv_no.serve_forever, daemon=True)
            t_no.start()
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{srv_no.server_port}/api/mode", timeout=3) as resp:
                    mode_no = json.loads(resp.read().decode("utf-8"))
                    self.assertFalse(mode_no["custom_data_available"])
                    self.assertFalse(mode_no["work_features_enabled"])
                with self.assertRaises(urllib.error.HTTPError) as ctx404:
                    urllib.request.urlopen(f"http://127.0.0.1:{srv_no.server_port}/api/custom-data", timeout=3)
                self.assertEqual(ctx404.exception.code, 404)
            finally:
                srv_no.shutdown()
                srv_no.server_close()

            # With --data: custom_data_available=True and /api/custom-data -> 200, POST -> 405
            srv_yes = spidermap.create_play_server(port=0, custom_data_path=str(data_path))
            t_yes = threading.Thread(target=srv_yes.serve_forever, daemon=True)
            t_yes.start()
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{srv_yes.server_port}/api/mode", timeout=3) as resp:
                    mode_yes = json.loads(resp.read().decode("utf-8"))
                    self.assertTrue(mode_yes["custom_data_available"])
                    self.assertEqual(mode_yes["mode"], "play-only")
                    self.assertFalse(mode_yes["work_features_enabled"])
                    self.assertTrue(mode_yes["read_only"])

                with urllib.request.urlopen(f"http://127.0.0.1:{srv_yes.server_port}/api/custom-data", timeout=3) as resp:
                    self.assertEqual(resp.status, 200)
                    payload = json.loads(resp.read().decode("utf-8"))
                    self._assert_snapshot_invariants(payload, expect_geometry=True)

                req = urllib.request.Request(f"http://127.0.0.1:{srv_yes.server_port}/api/custom-data", method="POST", data=b"{}")
                with self.assertRaises(urllib.error.HTTPError) as ctx405:
                    urllib.request.urlopen(req, timeout=3)
                self.assertEqual(ctx405.exception.code, 405)

                with self.assertRaises(urllib.error.HTTPError) as ctx_browse:
                    urllib.request.urlopen(f"http://127.0.0.1:{srv_yes.server_port}/constellation.py", timeout=3)
                self.assertEqual(ctx_browse.exception.code, 404)
            finally:
                srv_yes.shutdown()
                srv_yes.server_close()

            # Reject bad extension, directory, array JSON, and >10 MiB file
            bad_ext = Path(tmp) / "custom.txt"
            bad_ext.write_text("{}", encoding="utf-8")
            with self.assertRaises(ValueError):
                spidermap.create_play_server(port=0, custom_data_path=str(bad_ext))

            bad_arr = Path(tmp) / "arr.json"
            bad_arr.write_text("[]", encoding="utf-8")
            with self.assertRaises(ValueError):
                spidermap.create_play_server(port=0, custom_data_path=str(bad_arr))

            with self.assertRaises(ValueError):
                spidermap.create_play_server(port=0, custom_data_path=tmp)

            too_big = Path(tmp) / "big.json"
            with too_big.open("wb") as fh:
                fh.write(b'{"a":"')
                fh.write(b"x" * (spidermap.CUSTOM_DATA_MAX_BYTES + 16))
                fh.write(b'"}')
            with self.assertRaises(ValueError):
                spidermap.create_play_server(port=0, custom_data_path=str(too_big))


if __name__ == "__main__":
    unittest.main()
