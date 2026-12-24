"""SpiderMap: folder-only directory knowledge map and trail-verified expansion CLI.

Zero third-party dependencies (Python 3.9+ stdlib).
Never reads file contents, never follows symlinks, never crosses device boundaries.
"""

import argparse
import collections
from collections import deque
from contextlib import contextmanager
import fcntl
import hashlib
from itertools import islice
import json
import os
from pathlib import Path
import re
import stat
import sys

import colony
import directory_policy
import verify_folder_trail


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


def _print_json(data):
    utf8 = (sys.stdout.encoding or "").lower() in {"utf-8", "utf8"}
    print(json.dumps(data, ensure_ascii=not utf8))


class Parser(argparse.ArgumentParser):
    def error(self, message):
        self.exit(2, "参数无效。请用 --help 查看用法。\n")


def main(argv=None):
    parser = Parser(
        prog="spidermap.py",
        description="SpiderMap：只看文件夹、不读文件内容的多盘目录知识地图与轨迹验真引擎",
        allow_abbrev=False,
    )
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_scan = sub.add_parser("scan", help="生成兼容 DotCrew 场景页的单目录相对路径 JSON 快照")
    target = p_scan.add_mutually_exclusive_group(required=True)
    target.add_argument("--demo", action="store_true", help="仅输出虚构样本")
    target.add_argument("root", nargs="?", help="已授权的本机项目目录")
    p_scan.add_argument("--depth", type=int, help="深度 1-5，默认 2")
    p_scan.add_argument("--limit", type=int, help="目录数 1-500，默认 60")

    p_init = sub.add_parser("colony-init", help="初始化多目录知识地图状态")
    p_init.add_argument("--roots", nargs="+", required=True, help="一个或多个已授权根目录")
    p_init.add_argument("--state", required=True, help="状态输出目录")
    p_init.add_argument("--max-entries", type=int, default=2000, help="单目录最大枚举条目数")

    p_step = sub.add_parser("colony-step", help="执行一轮有界自适应目录展开")
    p_step.add_argument("--state", required=True, help="状态目录")
    p_step.add_argument("--budget", type=int, default=6, help="每盘基础批次大小")
    p_step.add_argument("--extra", type=int, default=1, help="附加老前沿探索槽位数（0 或 1）")
    p_step.add_argument("--max-depth", type=int, default=9, help="最大展开深度")
    p_step.add_argument("--max-entries", type=int, default=2000, help="单目录最大枚举条目数")

    p_verify = sub.add_parser("verify", help="只读验真 foldermap.json 与 folder-trail.jsonl")
    p_verify.add_argument("--state", required=True, help="状态目录")

    args = parser.parse_args(argv)
    try:
        if args.cmd == "scan":
            if args.demo:
                if args.depth is not None or args.limit is not None:
                    parser.error("demo")
                _print_json(scan_result(list(DEMO)))
            else:
                _print_json(
                    scan(
                        args.root,
                        args.depth if args.depth is not None else 2,
                        args.limit if args.limit is not None else 60,
                    )
                )
        elif args.cmd == "colony-init":
            _print_json(colony_init(args.roots, args.state, max_entries=args.max_entries))
        elif args.cmd == "colony-step":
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
    except (OSError, ValueError, RuntimeError) as err:
        print(f"操作失败：{type(err).__name__}，请检查目录范围、权限与参数限制。", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
