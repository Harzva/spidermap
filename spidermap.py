"""SpiderMap: interactive 2D/3D knowledge-graph & 9-robot playground (pure-play by default).

All directory scanning and background work capabilities are DISABLED by default.
Zero third-party dependencies (Python 3.9+ stdlib).
"""

import argparse
import collections
from collections import deque
from contextlib import contextmanager
import fcntl
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from itertools import islice
import json
import os
from pathlib import Path
import re
import stat
import sys
from urllib.parse import urlsplit
import webbrowser

import colony
import constellation
import directory_policy
import verify_folder_trail


REPO_ROOT = Path(__file__).resolve().parent
VERSION = (REPO_ROOT / "VERSION").read_text(encoding="utf-8").strip() if (REPO_ROOT / "VERSION").exists() else "0.3.0"
DEFAULT_MODE = "play-only"
WORK_ENV_VAR = "SPIDERMAP_ENABLE_WORK"
EXIT_WORK_DISABLED = 3
EXIT_PRIVACY_BLOCKED = 4
CUSTOM_DATA_MAX_BYTES = 10 * 1024 * 1024  # 10 MiB

PLAY_STATIC_ASSETS = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/index.html": ("index.html", "text/html; charset=utf-8"),
    "/web/model.js": ("web/model.js", "text/javascript; charset=utf-8"),
    "/web/gpu.js": ("web/gpu.js", "text/javascript; charset=utf-8"),
    "/web/action-map.js": ("web/action-map.js", "text/javascript; charset=utf-8"),
    "/web/swarm-motion.js": ("web/swarm-motion.js", "text/javascript; charset=utf-8"),
    "/web/demo-graph.js": ("web/demo-graph.js", "text/javascript; charset=utf-8"),
    "/web/sanitized-sample.js": ("web/sanitized-sample.js", "text/javascript; charset=utf-8"),
    "/web/kb-constellation.js": ("web/kb-constellation.js", "text/javascript; charset=utf-8"),
    "/web/play-app.js": ("web/play-app.js", "text/javascript; charset=utf-8"),
    "/web/play-style.css": ("web/play-style.css", "text/css; charset=utf-8"),
    "/web/mascots.svg": ("web/mascots.svg", "image/svg+xml"),
}

SCHEMA = "spidermap.foldermap.v1"
ENTRY_BUDGET = 10_000
DEMO = (
    "资料库", "制作中", "交付",
    "资料库/灵感", "资料库/参考", "制作中/脚本", "制作中/素材", "交付/预览", "交付/归档",
)
BLOCKED = {
    "appdata", "library", "system volume information", "windows", "programdata",
    "program files", "program files (x86)", "node_modules", "venv", "private keys",
    "user data", "login data", "browser profiles", "gnupg", "oauth", "1password",
    "bitwarden", "certificates", "certs", "keystore", "keychain access",
}
PRIVATE = re.compile(
    r"(?:^|[ ._-])(?:auth|creds?|credentials?|passwords?|passwds?|secrets?|tokens?|keys?|"
    r"keychains?|keyrings?|ssh|gpg|cookies?|wallets?|vaults?|api[-_ ]?keys?)(?:$|[ ._-])"
)
SYSTEM = {
    "/etc", "/bin", "/sbin", "/dev", "/sys", "/proc", "/usr", "/boot", "/root",
    "/system", "/applications", "/private/etc", "/private/var/db", "/var/db",
    "/private/var/log", "/private/var/run", "/var/log", "/var/run", "/var/lib", "/run",
}
TOP = {
    "/users", "/volumes", "/home", "/mnt", "/media", "/opt", "/private", "/private/tmp",
    "/private/var", "/var", "/tmp", "/srv",
}
UNSAFE_ATTRIBUTES = (
    getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0)
    | getattr(stat, "FILE_ATTRIBUTE_HIDDEN", 0)
    | getattr(stat, "FILE_ATTRIBUTE_SYSTEM", 0)
)

ROLE_RANK = {
    "knowledge_candidate": 1,
    "documentation": 2,
    "source_code": 3,
    "project_or_workspace_candidate": 4,
    "unclassified": 5,
}
KNOWLEDGE_RE = re.compile(r"(?:^|[-_. ])(?:kb|knowledge|wiki|notes?|research|papers?|corpus|library|references?|archive)(?:$|[-_. ])|知识|资料|论文|文献|笔记|参考")
DOC_RE = re.compile(r"(?:^|[-_. ])(?:docs?|documentation|guides?|manuals?|specs?|rfcs?|readme|reports?)(?:$|[-_. ])|文档|说明|规范|报告")
CODE_RE = re.compile(r"(?:^|[-_. ])(?:src|source|lib|pkg|packages?|scripts?|tools?|tests?|plugins?|modules?|apps?|cli|api|server|web)(?:$|[-_. ])")
PROJECT_RE = re.compile(r"(?:^|[-_. ])(?:projects?|workspaces?|repos?|builds?|services?|sites?|demos?|experiments?)(?:$|[-_. ])|项目|工程|实验")


def allowed(name):
    key = name.strip().casefold()
    return bool(
        key
        and not key.startswith(".")
        and name.isprintable()
        and not any(word in key for word in ("密钥", "凭据", "凭证", "密码", "令牌", "私钥"))
        and not any(c in name for c in "\\:")
        and key not in BLOCKED
        and not PRIVATE.search(key)
    )


def ordinary(info):
    return (
        stat.S_ISDIR(info.st_mode)
        and not (getattr(info, "st_file_attributes", 0) & UNSAFE_ATTRIBUTES)
        and not (getattr(info, "st_flags", 0) & getattr(stat, "UF_HIDDEN", 0))
    )


def classify_role(name):
    key = name.strip().casefold()
    if KNOWLEDGE_RE.search(key):
        return "knowledge_candidate"
    if DOC_RE.search(key):
        return "documentation"
    if CODE_RE.search(key):
        return "source_code"
    if PROJECT_RE.search(key):
        return "project_or_workspace_candidate"
    return "unclassified"


def dir_id(path_str):
    return hashlib.sha1(path_str.encode("utf-8")).hexdigest()[:16]


def project_root(raw, *, allow_system_tmp=False):
    if not raw.strip() or raw.startswith(("//", "\\\\")) or ".." in Path(raw).parts:
        raise ValueError("invalid_root")
    path = Path(raw).expanduser()
    origin = path.lstat()
    if not ordinary(origin):
        raise ValueError("not_ordinary_dir")
    root = path.resolve(strict=True)
    key = "/" + "/".join(root.parts[1:]).casefold()
    if (
        root.samefile(Path.home())
        or os.path.ismount(root)
        or key in TOP
        or any(key == p or key.startswith(p + "/") for p in SYSTEM)
        or (not allow_system_tmp and any(not allowed(part) for part in root.parts[1:]))
        or directory_policy.excluded(str(root))
    ):
        raise ValueError("blocked_root")
    return root, origin


@contextmanager
def entries(path, expected):
    """Pin the directory on systems supporting descriptor-based enumeration."""
    fd = None
    try:
        if os.scandir in os.supports_fd and hasattr(os, "O_NOFOLLOW"):
            fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
        info = os.fstat(fd) if fd is not None else path.lstat()
        if not ordinary(info) or not os.path.samestat(info, expected):
            raise OSError("directory_changed")
        with os.scandir(fd if fd is not None else path) as iterator:
            yield iterator
    finally:
        if fd is not None:
            os.close(fd)


def scan_result(folders, truncated=False, skipped=0):
    return {
        "version": 1,
        "kind": "spider-folders",
        "folders": folders,
        "truncated": truncated,
        "skipped": skipped,
    }


def scan(raw, depth=2, limit=60):
    if type(depth) is not int or type(limit) is not int or not (1 <= depth <= 5 and 1 <= limit <= 500):
        raise ValueError("invalid_limits")
    root, origin = project_root(os.fspath(raw), allow_system_tmp=False)
    queue = deque([(root, origin, 0)])
    folders = []
    remaining, skipped, truncated = ENTRY_BUDGET, 0, False
    while queue:
        if len(folders) == limit:
            return scan_result(folders, True, skipped + len(queue))
        path, expected, level = queue.popleft()
        children = []
        try:
            with entries(path, expected) as items:
                if level:
                    folders.append(path.relative_to(root).as_posix())
                for item in islice(items, remaining):
                    remaining -= 1
                    if remaining == 0:
                        truncated = True
                    try:
                        if item.is_symlink():
                            skipped += 1
                            continue
                        if not item.is_dir(follow_symlinks=False):
                            continue
                        info = item.stat(follow_symlinks=False)
                        child_path = path / item.name
                        if (
                            not ordinary(info)
                            or info.st_dev != origin.st_dev
                            or not allowed(item.name)
                            or directory_policy.excluded(str(child_path))
                        ):
                            skipped += 1
                        elif level == depth:
                            truncated = True
                            skipped += 1
                        else:
                            children.append((child_path, info, level + 1))
                    except OSError:
                        skipped += 1
        except OSError:
            if level == 0:
                raise
            skipped += 1
        queue.extend(sorted(children, key=lambda child: child[0].name))
    return scan_result(folders, truncated, skipped)


def _atomic_write_text(path, content):
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(content, encoding="utf-8")
    os.replace(tmp, path)


def _render_folders_md(doc):
    counts = collections.Counter(c["coverage"] for c in doc["dirs"].values())
    disks = collections.Counter(c["disk"] for c in doc["dirs"].values())
    lines = [
        "# SpiderMap State Summary",
        "",
        f"- Tick: `{doc['tick']}`",
        f"- Total directory cards: `{len(doc['dirs'])}`",
        f"- Seed roots: `{len(doc['roots'])}`",
        f"- Trail steps: `{len(doc['trail'])}`",
        "",
        "## Coverage",
        "",
    ]
    for k, v in sorted(counts.items()):
        lines.append(f"- `{k}`: {v}")
    lines.extend(["", "## Devices", ""])
    for k, v in sorted(disks.items()):
        lines.append(f"- `{k}`: {v} cards")
    lines.append("")
    return "\n".join(lines)


def _save_state(state_dir, doc):
    verify_folder_trail.validate(doc, doc["trail"])
    _atomic_write_text(state_dir / "foldermap.json", json.dumps(doc, ensure_ascii=False, indent=2) + "\n")
    sidecar = "".join(json.dumps(step, ensure_ascii=False) + "\n" for step in doc["trail"])
    _atomic_write_text(state_dir / "folder-trail.jsonl", sidecar)
    _atomic_write_text(state_dir / "FOLDERS.md", _render_folders_md(doc))


def _load_and_verify_state(state_dir):
    doc = json.loads((state_dir / "foldermap.json").read_text(encoding="utf-8"))
    sidecar = [
        json.loads(line)
        for line in (state_dir / "folder-trail.jsonl").read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    verify_folder_trail.validate(doc, sidecar)
    return doc


def colony_init(raw_roots, state_dir_raw, max_entries=2000):
    if max_entries < 1:
        raise ValueError("invalid_max_entries")
    if not raw_roots:
        raise ValueError("no_roots")
    state_dir = Path(state_dir_raw).expanduser().resolve()
    state_dir.mkdir(parents=True, exist_ok=True)
    roots = []
    seen = set()
    for raw in raw_roots:
        root, origin = project_root(os.fspath(raw), allow_system_tmp=False)
        norm = str(root)
        if norm in seen:
            continue
        seen.add(norm)
        roots.append((root, origin))

    with (state_dir / ".scan.lock").open("a+") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        dirs, edges, trail = {}, {}, []
        for root, origin in roots:
            path_str = str(root)
            nid = dir_id(path_str)
            role = classify_role(root.name)
            dirs[nid] = {
                "id": nid,
                "path": path_str,
                "name": root.name,
                "parent_id": None,
                "depth": 0,
                "disk": f"dev-{origin.st_dev}",
                "dev": origin.st_dev,
                "role": role,
                "seed_rank": ROLE_RANK[role],
                "coverage": "discovered_only",
            }
            step = {
                "seq": len(trail) + 1,
                "from": None,
                "to": nid,
                "relation": "seed_folder",
                "evidence": "user_seed_root",
            }
            trail.append(step)
            edges[nid] = {k: v for k, v in step.items() if k != "seq"}

        doc = {
            "schema": SCHEMA,
            "tick": 0,
            "max_entries": max_entries,
            "roots": [str(r) for r, _ in roots],
            "signals": {},
            "dirs": dirs,
            "edges": edges,
            "trail": trail,
        }
        _save_state(state_dir, doc)
        return {
            "schema": SCHEMA,
            "tick": 0,
            "seed_roots": len(roots),
            "total_cards": len(dirs),
            "pending": len(dirs),
        }


def _card_rank(card):
    return (card["seed_rank"], card["depth"], card["path"])


def colony_step(state_dir_raw, budget=6, extra=1, max_depth=9, max_entries=2000):
    if budget < 1 or extra < 0 or max_depth < 1 or max_entries < 1:
        raise ValueError("invalid_step_args")
    state_dir = Path(state_dir_raw).expanduser().resolve()
    with (state_dir / ".scan.lock").open("a+") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        doc = _load_and_verify_state(state_dir)
        trail_order = {step["to"]: step["seq"] for step in doc["trail"]}
        doc["tick"] = int(doc.get("tick", 0)) + 1
        tick = doc["tick"]

        pending_by_disk = collections.defaultdict(list)
        for card in doc["dirs"].values():
            if card["coverage"] == "discovered_only" and card["depth"] < max_depth:
                pending_by_disk[card["disk"]].append(card)

        selected = []
        for disk in sorted(pending_by_disk):
            picks = colony.pick_guarded(
                pending_by_disk[disk],
                budget,
                rank=_card_rank,
                trail_order=trail_order,
                extra_exploration=extra,
            )
            selected.extend(picks)

        inspected = []
        added_cards = 0
        reasons = collections.Counter()

        for card, reason in selected:
            reasons[reason] += 1
            parent_path = Path(card["path"])
            parent_id = card["id"]
            parent_dev = card["dev"]
            class_counts = collections.Counter()
            status = "first_layer_checked"
            added_here = 0

            try:
                origin = parent_path.lstat()
            except FileNotFoundError:
                status = "missing_or_unmounted"
            except PermissionError:
                status = "permission_boundary"
            except OSError:
                status = "missing_or_unmounted"
            else:
                if not ordinary(origin) or origin.st_dev != parent_dev:
                    status = "missing_or_unmounted"
                else:
                    try:
                        with entries(parent_path, origin) as items:
                            seen_entries = 0
                            children = []
                            for item in items:
                                seen_entries += 1
                                if seen_entries > max_entries:
                                    status = "budget_capped"
                                    break
                                try:
                                    if item.is_symlink():
                                        continue
                                    if not item.is_dir(follow_symlinks=False):
                                        continue
                                    info = item.stat(follow_symlinks=False)
                                    child_path = parent_path / item.name
                                    if (
                                        not ordinary(info)
                                        or info.st_dev != parent_dev
                                        or not allowed(item.name)
                                        or directory_policy.excluded(str(child_path))
                                    ):
                                        continue
                                    children.append((child_path, info))
                                except PermissionError:
                                    status = "permission_boundary"
                                except OSError:
                                    continue
                            for child_path, info in sorted(children, key=lambda pair: pair[0].name):
                                cpath = str(child_path)
                                cid = dir_id(cpath)
                                if cid in doc["dirs"]:
                                    continue
                                role = classify_role(child_path.name)
                                class_counts[role] += 1
                                doc["dirs"][cid] = {
                                    "id": cid,
                                    "path": cpath,
                                    "name": child_path.name,
                                    "parent_id": parent_id,
                                    "depth": card["depth"] + 1,
                                    "disk": card["disk"],
                                    "dev": info.st_dev,
                                    "role": role,
                                    "seed_rank": ROLE_RANK[role],
                                    "coverage": "discovered_only",
                                }
                                step = {
                                    "seq": len(doc["trail"]) + 1,
                                    "from": parent_id,
                                    "to": cid,
                                    "relation": "contains_folder",
                                    "evidence": f"scandir_tick_{tick}",
                                }
                                doc["trail"].append(step)
                                doc["edges"][cid] = {k: v for k, v in step.items() if k != "seq"}
                                added_here += 1
                                added_cards += 1
                    except PermissionError:
                        status = "permission_boundary"
                    except OSError:
                        status = "missing_or_unmounted"

            card["coverage"] = status
            gained = colony.reward(doc["signals"], card["path"], class_counts, status, tick)
            inspected.append({
                "id": parent_id,
                "name": card["name"],
                "disk": card["disk"],
                "reason": reason,
                "status": status,
                "added": added_here,
                "reward": round(gained, 5),
            })

        _save_state(state_dir, doc)
        coverage = collections.Counter(c["coverage"] for c in doc["dirs"].values())
        return {
            "tick": tick,
            "inspected": len(inspected),
            "added_cards": added_cards,
            "total_cards": len(doc["dirs"]),
            "first_layer_checked": coverage.get("first_layer_checked", 0),
            "pending": coverage.get("discovered_only", 0),
            "reasons": dict(reasons),
            "batch": inspected,
        }


def work_mode_enabled(explicit_flag=False):
    if explicit_flag:
        return True
    raw = os.environ.get(WORK_ENV_VAR, "").strip().lower()
    return raw in {"1", "true", "yes", "on"}


def _reject_work_mode(cmd_name):
    print(
        f"工作模式默认已关闭（当前为纯娱乐模式，未执行 {cmd_name}，未访问任何本机目录）。\n"
        "体验 2D/3D 知识图谱与 9 款小机器人：python3 -B spidermap.py play --open\n"
        "查看虚构示例快照：python3 -B spidermap.py scan --demo\n"
        f"如确需启用受限的只读目录扫描，请显式追加 --enable-work（或设置 {WORK_ENV_VAR}=1）。",
        file=sys.stderr,
    )
    return EXIT_WORK_DISABLED


def _load_custom_data(raw_path):
    """Validate and load a single read-only .json snapshot (<= 10 MiB) for play --data."""
    raw = str(raw_path or "").strip()
    if not raw:
        raise ValueError("invalid_custom_data_path")
    candidate = Path(raw).expanduser()
    if candidate.suffix.lower() != ".json":
        raise ValueError("custom_data_must_be_json")
    resolved = candidate.resolve(strict=True)
    info = resolved.stat()
    if not stat.S_ISREG(info.st_mode):
        raise ValueError("custom_data_not_regular_file")
    if info.st_size > CUSTOM_DATA_MAX_BYTES:
        raise ValueError("custom_data_too_large")
    raw_bytes = resolved.read_bytes()
    if len(raw_bytes) > CUSTOM_DATA_MAX_BYTES:
        raise ValueError("custom_data_too_large")
    parsed = json.loads(raw_bytes.decode("utf-8"))
    if not isinstance(parsed, dict):
        raise ValueError("custom_data_must_be_object")
    return json.dumps(parsed, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def create_play_server(port=8765, host="127.0.0.1", custom_data_path=None):
    """Create a loopback-only, read-only static HTTP server for pure-play mode."""
    custom_data_bytes = _load_custom_data(custom_data_path) if custom_data_path is not None else None
    custom_data_available = custom_data_bytes is not None

    class PlayHandler(BaseHTTPRequestHandler):
        def _send(self, code, payload, content_type, head_only=False):
            self.send_response(code)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(payload)))
            self.send_header("Cache-Control", "private, no-cache")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("Cross-Origin-Resource-Policy", "same-origin")
            self.end_headers()
            if not head_only and payload:
                try:
                    self.wfile.write(payload)
                except (BrokenPipeError, ConnectionResetError):
                    pass

        def _handle(self, head_only=False):
            path = urlsplit(self.path).path
            if path == "/api/mode":
                body = json.dumps(
                    {
                        "service": "spidermap-play",
                        "version": VERSION,
                        "mode": DEFAULT_MODE,
                        "work_features_enabled": False,
                        "read_only": True,
                        "skins": 9,
                        "custom_data_available": custom_data_available,
                    },
                    ensure_ascii=False,
                ).encode("utf-8")
                self._send(200, body, "application/json; charset=utf-8", head_only=head_only)
                return

            if path == "/api/custom-data":
                if custom_data_bytes is None:
                    self._send(404, b"Not Found\n", "text/plain; charset=utf-8", head_only=head_only)
                    return
                self._send(200, custom_data_bytes, "application/json; charset=utf-8", head_only=head_only)
                return

            asset = PLAY_STATIC_ASSETS.get(path)
            if asset is None:
                self._send(404, b"Not Found\n", "text/plain; charset=utf-8", head_only=head_only)
                return

            rel_path, mime = asset
            target = (REPO_ROOT / rel_path).resolve()
            if REPO_ROOT not in target.parents or not target.is_file():
                self._send(404, b"Not Found\n", "text/plain; charset=utf-8", head_only=head_only)
                return
            self._send(200, target.read_bytes(), mime, head_only=head_only)

        def do_GET(self):
            self._handle(head_only=False)

        def do_HEAD(self):
            self._handle(head_only=True)

        def do_POST(self):
            body = json.dumps(
                {"error": "play_mode_read_only", "message": "Pure Play mode exposes no write or work endpoints."},
                ensure_ascii=False,
            ).encode("utf-8")
            self._send(405, body, "application/json; charset=utf-8")

        do_PUT = do_PATCH = do_DELETE = do_POST

        def log_message(self, *args):
            pass

    return ThreadingHTTPServer((host, port), PlayHandler)


def run_play(port=8765, open_browser=False, custom_data_path=None):
    try:
        server = create_play_server(port=port, custom_data_path=custom_data_path)
    except (ValueError, UnicodeDecodeError, FileNotFoundError, IsADirectoryError) as err:
        print(f"自定义数据文件校验失败：{type(err).__name__}，请确认传入的是可读的 .json 文件（≤ 10 MiB）。", file=sys.stderr)
        return 2
    except OSError:
        print(
            f"端口 127.0.0.1:{port} 已被占用。不会关闭其他进程；请改用 --port 指定其他端口，例如：\n"
            f"  python3 -B spidermap.py play --port {port + 1} --open",
            file=sys.stderr,
        )
        return 1
    url = f"http://127.0.0.1:{server.server_port}/"
    print(f"SpiderMap v{VERSION} · 纯娱乐模式（工作与扫盘功能默认关闭）", flush=True)
    if custom_data_path is not None:
        print("已挂载单文件只读星图快照：/api/custom-data", flush=True)
    print(f"打开 Web 游乐场：{url}", flush=True)
    print("按 Ctrl+C 退出。", flush=True)
    if open_browser:
        webbrowser.open(url)
    with server:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
    return 0


def _print_json(data):
    utf8 = (sys.stdout.encoding or "").lower() in {"utf-8", "utf8"}
    print(json.dumps(data, ensure_ascii=not utf8))


class Parser(argparse.ArgumentParser):
    def error(self, message):
        self.exit(2, "参数无效。请用 --help 查看用法。\n")


def main(argv=None):
    parser = Parser(
        prog="spidermap.py",
        description="SpiderMap（小蜘蛛）：2D/3D 交互知识图谱与 9 款小机器人游乐场（默认纯娱乐，扫盘与工作能力默认关闭）",
        allow_abbrev=False,
    )
    sub = parser.add_subparsers(dest="cmd", required=False)

    p_play = sub.add_parser("play", help="启动本地纯娱乐 Web 端（2D/3D 知识图谱 + 9 款小机器人皮肤市场，零扫盘）")
    p_play.add_argument("--port", type=int, default=8765, help="监听环回端口，默认 8765")
    p_play.add_argument("--open", action="store_true", help="启动后自动用默认浏览器打开")
    p_play.add_argument("--data", default=None, help="可选：挂载单个只读 .json 星图快照（≤ 10 MiB，经 /api/custom-data 提供）")

    sub.add_parser("status", help="查看当前默认模式与工作功能开关状态")

    p_exp = sub.add_parser("export-constellation", help="只读导出 2D/3D 星图快照（支持脱敏发布或本地回环预览，无需 --enable-work）")
    src_group = p_exp.add_mutually_exclusive_group(required=False)
    src_group.add_argument("--state", default=None, help="包含 foldermap.json 的状态目录")
    src_group.add_argument("--input", default=None, help="foldermap.json 文件路径")
    p_exp.add_argument("--kb-registry", default=None, help="可选：KB registry JSON（kb-registry/1.0、{kbs:...} 或简表）")
    p_exp.add_argument("--out", required=True, help="输出文件路径（.json 或 .js）")
    p_exp.add_argument("--mode", choices=("sanitize", "local"), default="sanitize", help="sanitize（默认严格白名单脱敏）或 local（仅保留短目录名，不含绝对路径）")
    p_exp.add_argument("--preset", choices=("constellation", "sample"), default="constellation", help="constellation（轨道 2D/3D 星图，含 native_geometry）或 sample（分区树样本）")
    p_exp.add_argument("--format", choices=("auto", "json", "js"), default="auto", help="输出格式，默认按 --out 扩展名推断")
    p_exp.add_argument("--max-nodes", type=int, default=constellation.MAX_NODES_DEFAULT, help="平衡采样最大节点数（20..2000，默认 400）")
    p_exp.add_argument("--global-name", default=None, help="JS 输出全局变量名（默认 SpiderCustomConstellation）")

    p_scan = sub.add_parser("scan", help="虚构示例快照（--demo）或可选只读目录快照（默认关闭，需 --enable-work）")
    target = p_scan.add_mutually_exclusive_group(required=True)
    target.add_argument("--demo", action="store_true", help="仅输出虚构样本（纯娱乐，不访问磁盘）")
    target.add_argument("root", nargs="?", help="已授权的本机项目目录（需 --enable-work）")
    p_scan.add_argument("--depth", type=int, help="深度 1-5，默认 2")
    p_scan.add_argument("--limit", type=int, help="目录数 1-500，默认 60")
    p_scan.add_argument("--enable-work", action="store_true", help="显式解锁本机只读目录扫描（默认关闭）")

    p_init = sub.add_parser("colony-init", help="可选工作模式：初始化多目录建图状态（默认关闭，需 --enable-work）")
    p_init.add_argument("--roots", nargs="+", required=True, help="一个或多个已授权根目录")
    p_init.add_argument("--state", required=True, help="状态输出目录")
    p_init.add_argument("--max-entries", type=int, default=2000, help="单目录最大枚举条目数")
    p_init.add_argument("--enable-work", action="store_true", help="显式解锁多目录建图（默认关闭）")

    p_step = sub.add_parser("colony-step", help="可选工作模式：执行一轮目录展开（默认关闭，需 --enable-work）")
    p_step.add_argument("--state", required=True, help="状态目录")
    p_step.add_argument("--budget", type=int, default=6, help="每盘基础批次大小")
    p_step.add_argument("--extra", type=int, default=1, help="附加老前沿探索槽位数（0 或 1）")
    p_step.add_argument("--max-depth", type=int, default=9, help="最大展开深度")
    p_step.add_argument("--max-entries", type=int, default=2000, help="单目录最大枚举条目数")
    p_step.add_argument("--enable-work", action="store_true", help="显式解锁目录展开（默认关闭）")

    p_verify = sub.add_parser("verify", help="只读验真已有 foldermap.json 与 folder-trail.jsonl（不触碰源目录）")
    p_verify.add_argument("--state", required=True, help="状态目录")

    args = parser.parse_args(argv)
    try:
        if args.cmd in (None, "status"):
            _print_json(
                {
                    "version": VERSION,
                    "default_mode": DEFAULT_MODE,
                    "work_features_enabled": work_mode_enabled(False),
                    "web_playground": "index.html",
                    "skins": 9,
                    "hint": "运行 python3 -B spidermap.py play --open 打开本地纯娱乐 Web 端（所有扫盘与后台功能默认关闭）。",
                }
            )
            return 0
        if args.cmd == "play":
            return run_play(port=args.port, open_browser=args.open, custom_data_path=args.data)
        if args.cmd == "export-constellation":
            receipt = constellation.export_constellation(
                out_path=args.out,
                state_dir=args.state,
                input_path=args.input,
                kb_registry_path=args.kb_registry,
                mode=args.mode,
                preset=args.preset,
                fmt=args.format,
                max_nodes=args.max_nodes,
                global_name=args.global_name,
            )
            _print_json(receipt)
            return 0
        if args.cmd == "scan":
            if args.demo:
                if args.depth is not None or args.limit is not None:
                    parser.error("demo")
                _print_json(scan_result(list(DEMO)))
            else:
                if not work_mode_enabled(args.enable_work):
                    return _reject_work_mode("scan")
                _print_json(
                    scan(
                        args.root,
                        args.depth if args.depth is not None else 2,
                        args.limit if args.limit is not None else 60,
                    )
                )
        elif args.cmd == "colony-init":
            if not work_mode_enabled(args.enable_work):
                return _reject_work_mode("colony-init")
            _print_json(colony_init(args.roots, args.state, max_entries=args.max_entries))
        elif args.cmd == "colony-step":
            if not work_mode_enabled(args.enable_work):
                return _reject_work_mode("colony-step")
            _print_json(
                colony_step(
                    args.state,
                    budget=args.budget,
                    extra=args.extra,
                    max_depth=args.max_depth,
                    max_entries=args.max_entries,
                )
            )
        elif args.cmd == "verify":
            return verify_folder_trail.main(["--dir", args.state])
        return 0
    except constellation.PrivacyAuditError as err:
        rules = sorted({h["rule"] for h in err.hits})
        print(
            f"隐私自审未通过（已拒绝写入输出文件，共命中 {len(err.hits)} 处：{', '.join(rules)}）。",
            file=sys.stderr,
        )
        return EXIT_PRIVACY_BLOCKED
    except (OSError, ValueError, RuntimeError) as err:
        print(f"操作失败：{type(err).__name__}，请检查目录范围、权限与参数限制。", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
