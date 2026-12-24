"""End-user constellation export, orbital geometry & fail-closed privacy self-audit engine.

Zero third-party dependencies (Python 3.9+ stdlib only).
Read-only: never modifies source foldermap.json or kb-registry inputs.
"""

from __future__ import annotations

import collections
from collections import deque
from datetime import datetime, timedelta, timezone
import html
import json
import math
import os
from pathlib import Path
import re
from typing import Any, Dict, List, Optional, Sequence, Tuple
from urllib.parse import unquote


SCHEMA_CONSTELLATION = "spidermap-constellation/1.0"
SCHEMA_SAMPLE = "spidermap-sample/1.0"
SCHEMA_KB_CONSTELLATION = "spidermap-kb-constellation/1.0"

MAX_NODES_MIN = 20
MAX_NODES_MAX = 2000
MAX_NODES_DEFAULT = 400

ZONE_DEFS: Tuple[Tuple[str, str], ...] = (
    ("zone-a", "Zone-A · 工程与源码"),
    ("zone-b", "Zone-B · 知识与语境"),
    ("zone-c", "Zone-C · 音频与动效"),
    ("zone-d", "Zone-D · 数据与参考"),
    ("zone-e", "Zone-E · 工具与规范"),
    ("zone-f", "Zone-F · 科研与论文"),
    ("zone-g", "Zone-G · 构建工作区"),
    ("zone-h", "Zone-H · 实验沙箱区"),
)

WORKERS_ANON: Tuple[str, ...] = (
    "小蜘蛛-A",
    "小蜘蛛-B",
    "小蜘蛛-C",
    "小蜘蛛-D",
    "小蜘蛛-E",
    "小蜘蛛-F",
)

ALLOW_STRUCTURAL_KEYWORDS = frozenset({
    "agent-hub", "agents", "api", "app", "apps", "archive", "assets", "atlas",
    "audio", "audio-fx", "benchmarks", "bin", "build-pkg", "catalog", "charts",
    "cli", "client", "cmd", "common", "components", "config", "configs",
    "context-hub", "context-press", "core", "css", "data", "dataset", "datasets",
    "db", "demos", "design", "doc", "docs", "documentation", "domains", "drafts",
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
    "views", "web", "wiki", "workflows",
})

ALLOWED_ROLES = frozenset({
    "area", "project", "project_or_workspace_candidate", "knowledge_candidate",
    "documentation", "source_code", "tests", "assets", "public_assets",
    "evidence", "outputs", "drafts", "unclassified",
})

ALLOWED_COVERAGES = frozenset({
    "first_layer_checked", "discovered_not_entered", "discovered_only",
    "offline_or_missing", "missing_or_unmounted", "budget_capped",
    "permission_boundary", "deferred_sdk_tree", "excluded_runtime_state",
    "protocol_only",
})

ALLOWED_PROFILES = frozenset({
    "ui", "asset", "generic", "research", "code", "agent", "media", "data",
})

ALLOWED_EPISTEMICS = frozenset({
    "canonical-spine", "indexed-metadata", "metadata-only", "protocol-only",
    "verified-index", "user-scan",
})

SAFE_KB_ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{1,40}$")
SAFE_GLOBAL_NAME_RE = re.compile(r"^[A-Za-z_$][A-Za-z0-9_$]{1,63}$")

_UNICODE_ESCAPE_RE = re.compile(r"\\u([0-9a-fA-F]{4})")

# Privacy audit patterns (applied to raw AND decoded representations).
_PRIVACY_RULES: Tuple[Tuple[str, re.Pattern[str]], ...] = (
    ("abs_users_path", re.compile(r"(?i)/users/(?!example/|demo/|anonymous/)?[A-Za-z0-9._-]+")),
    ("abs_volumes_path", re.compile(r"(?i)/volumes/[A-Za-z0-9._\-\u4e00-\u9fff]+")),
    ("abs_private_sys_path", re.compile(r"(?i)/private/(?:var|tmp|etc)/")),
    ("file_uri", re.compile(r"(?i)file://")),
    ("home_tilde_path", re.compile(r"(?<![A-Za-z0-9_:])~/(?:[A-Za-z0-9._-]+)")),
    ("email", re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")),
    ("phone_cn_mobile", re.compile(r"(?<!\d)1[3-9]\d{9}(?!\d)")),
    ("phone_intl", re.compile(r"(?<!\d)\+\d{1,3}[\s\-]?\d{2,4}[\s\-]?\d{3,4}[\s\-]?\d{3,4}(?!\d)")),
    ("phone_formatted", re.compile(r"(?<!\d)(?:\(\d{3}\)|\d{3})[\-.\s]\d{3}[\-.\s]\d{4}(?!\d)")),
    ("private_ip_10", re.compile(r"(?<!\d)10\.(?:25[0-5]|2[0-4]\d|1?\d?\d)\.(?:25[0-5]|2[0-4]\d|1?\d?\d)\.(?:25[0-5]|2[0-4]\d|1?\d?\d)(?!\d)")),
    ("private_ip_192", re.compile(r"(?<!\d)192\.168\.(?:25[0-5]|2[0-4]\d|1?\d?\d)\.(?:25[0-5]|2[0-4]\d|1?\d?\d)(?!\d)")),
    ("private_ip_172", re.compile(r"(?<!\d)172\.(?:1[6-9]|2\d|3[01])\.(?:25[0-5]|2[0-4]\d|1?\d?\d)\.(?:25[0-5]|2[0-4]\d|1?\d?\d)(?!\d)")),
    ("api_key_sk", re.compile(r"(?<![A-Za-z0-9])sk-[A-Za-z0-9_\-]{8,}")),
    ("api_key_aiza", re.compile(r"(?<![A-Za-z0-9])AIza[0-9A-Za-z_\-]{16,}")),
    ("api_key_ghp", re.compile(r"(?<![A-Za-z0-9])ghp_[A-Za-z0-9]{16,}")),
    ("api_key_gho", re.compile(r"(?<![A-Za-z0-9])gho_[A-Za-z0-9]{16,}")),
    ("api_key_github_pat", re.compile(r"(?<![A-Za-z0-9])github_pat_[A-Za-z0-9_]{16,}")),
    ("api_key_xox", re.compile(r"(?<![A-Za-z0-9])xox[baprs]-[A-Za-z0-9\-]{10,}")),
)

_WINDOWS_ABS_RE = re.compile(r"^[A-Za-z]:[\\/]")
_OS_PREFIX_RE = re.compile(
    r"(?i)^(?:/(?:users|volumes|home|mnt|media|private/(?:var|tmp|etc)|var|tmp|etc|opt|usr|system|applications)/|file://|~/)",
)


class PrivacyAuditError(ValueError):
    """Raised in sanitize mode when privacy self-audit detects any sensitive pattern."""

    def __init__(self, hits: Sequence[Dict[str, str]]) -> None:
        self.hits = list(hits)
        rules = sorted({h["rule"] for h in self.hits})
        super().__init__(f"privacy_audit_failed ({len(self.hits)} hits: {', '.join(rules)})")


def _decode_variants(text: str) -> List[str]:
    """Generate raw and decoded views to catch escaped/encoded leaks."""
    variants = [text]

    # JSON slash unescape
    slash_decoded = text.replace(r"\/", "/")
    if slash_decoded != text:
        variants.append(slash_decoded)

    # \uXXXX unescape (iterative up to 2 passes for double-escaped payloads)
    uni = slash_decoded
    for _ in range(2):
        nxt = _UNICODE_ESCAPE_RE.sub(lambda m: chr(int(m.group(1), 16)), uni)
        if nxt == uni:
            break
        uni = nxt
        variants.append(uni)

    # URL percent-decoding (iterative up to 2 passes)
    url = uni
    for _ in range(2):
        nxt = unquote(url)
        if nxt == url:
            break
        url = nxt
        variants.append(url)

    # HTML entities (applied on both raw and URL-decoded)
    for base in (text, url):
        ent = html.unescape(base)
        if ent != base:
            variants.append(ent)

    return variants


def audit_privacy(text: str) -> List[Dict[str, str]]:
    """Scan raw and decoded text for private paths, PII, private IPs, and API tokens.

    Returns a list of dicts: [{"rule": <rule_name>, "variant": <idx>, "length": <len>}].
    Never returns raw matched secret values so error handling cannot leak them.
    """
    hits: List[Dict[str, str]] = []
    seen: set[Tuple[str, int, int]] = set()
    for v_idx, variant in enumerate(_decode_variants(text)):
        for rule_name, pattern in _PRIVACY_RULES:
            for match in pattern.finditer(variant):
                key = (rule_name, match.start(), match.end())
                if key in seen:
                    continue
                seen.add(key)
                hits.append({
                    "rule": rule_name,
                    "variant": str(v_idx),
                    "length": str(len(match.group(0))),
                })
    return hits


def count_bucket(count: int) -> str:
    if count <= 1:
        return "1"
    if count <= 9:
        return "2-9"
    if count <= 49:
        return "10-49"
    if count <= 199:
        return "50-199"
    return "200+"


def kb_count_bucket(records: int) -> str:
    if records <= 0:
        return ""
    if records <= 9:
        return "1-9"
    if records <= 49:
        return "10-49"
    if records <= 199:
        return "50-199"
    return "200+"


def _normalize_coverage(raw_cov: Any) -> str:
    cov = str(raw_cov or "discovered_not_entered").strip()
    if cov == "discovered_only":
        return "discovered_not_entered"
    if cov == "missing_or_unmounted":
        return "offline_or_missing"
    if cov in ALLOWED_COVERAGES:
        return cov
    return "discovered_not_entered"


def _normalize_role(raw_role: Any) -> str:
    role = str(raw_role or "unclassified").strip()
    return role if role in ALLOWED_ROLES else "unclassified"


def _clean_local_basename(raw_name: Any, fallback: str) -> str:
    """Keep a short basename with no absolute OS path prefixes or separators."""
    s = str(raw_name or "").strip()
    if not s:
        return fallback
    s = _OS_PREFIX_RE.sub("", s)
    s = _WINDOWS_ABS_RE.sub("", s)
    s = s.replace("\\", "/")
    parts = [p.strip() for p in s.split("/") if p.strip() and p.strip() not in (".", "..")]
    name = parts[-1] if parts else fallback
    # Strip control chars and colons
    name = "".join(ch for ch in name if ch.isprintable() and ch not in "\\/:*?\"<>|")
    name = name.strip()
    if not name or _OS_PREFIX_RE.match(name):
        return fallback
    # Truncate overly long names cleanly
    if len(name) > 64:
        name = name[:61] + "..."
    return name


def _load_foldermap_doc(
    state_dir: Optional[str] = None,
    input_path: Optional[str] = None,
) -> Dict[str, Any]:
    if input_path:
        path = Path(input_path).expanduser().resolve()
    elif state_dir:
        path = Path(state_dir).expanduser().resolve() / "foldermap.json"
    else:
        raise ValueError("missing_foldermap_input")
    if not path.is_file():
        raise FileNotFoundError(f"foldermap_not_found: {path.name}")
    doc = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(doc, dict) or not isinstance(doc.get("dirs"), dict):
        raise ValueError("invalid_foldermap_schema")
    return doc


def _parse_foldermap(doc: Dict[str, Any]) -> Dict[str, Any]:
    """Normalize both spidermap.foldermap.v1 and spider-folder-discovery-v0."""
    schema = str(doc.get("schema") or "unknown")
    raw_dirs = doc.get("dirs") or {}
    raw_trail = doc.get("trail") if isinstance(doc.get("trail"), list) else []
    raw_runs = doc.get("runs") if isinstance(doc.get("runs"), list) else []

    seq_by_id: Dict[str, int] = {}
    for idx, step in enumerate(raw_trail, 1):
        if isinstance(step, dict) and isinstance(step.get("to"), str):
            seq_by_id.setdefault(step["to"], int(step.get("seq") or idx))

    nodes: Dict[str, Dict[str, Any]] = {}
    for raw_id, card in raw_dirs.items():
        if not isinstance(card, dict):
            continue
        nid = str(card.get("id") or raw_id)
        raw_parent = card.get("parent_id")
        parent_id = str(raw_parent) if isinstance(raw_parent, str) and raw_parent and raw_parent != nid else None
        raw_name = card.get("folder") if "folder" in card else card.get("name")
        if not raw_name and isinstance(card.get("path"), str):
            raw_name = Path(card["path"].replace("\\", "/")).name
        name = str(raw_name or "").strip() or "dir"
        role = _normalize_role(card.get("role"))
        coverage = _normalize_coverage(card.get("coverage"))
        visible = card.get("visible_child_dirs")
        visible_int = int(visible) if isinstance(visible, (int, float)) and not isinstance(visible, bool) and visible >= 0 else None
        nodes[nid] = {
            "orig_id": nid,
            "orig_parent_id": parent_id,
            "raw_name": name,
            "role": role,
            "coverage": coverage,
            "visible_child_dirs": visible_int,
            "seq": seq_by_id.get(nid, 10**9),
        }

    # Drop orphaned nodes whose parent chain cannot reach a root or hits a cycle
    children: Dict[str, List[str]] = collections.defaultdict(list)
    roots: List[str] = []
    for nid, node in nodes.items():
        pid = node["orig_parent_id"]
        if pid is None:
            roots.append(nid)
        elif pid in nodes:
            children[pid].append(nid)
        else:
            # Dangling parent reference: treat safely as unattached root only if no cycle
            node["orig_parent_id"] = None
            roots.append(nid)

    roots.sort(key=lambda nid: (nodes[nid]["seq"], nid))
    for pid in children:
        children[pid].sort(key=lambda cid: (nodes[cid]["seq"], cid))

    # BFS from roots to compute depth, root_id, and detect cycles
    valid: Dict[str, Dict[str, Any]] = {}
    root_of: Dict[str, str] = {}
    depth_of: Dict[str, int] = {}
    bfs_order: List[str] = []
    for rid in roots:
        if rid in valid:
            continue
        q: deque[Tuple[str, int]] = deque([(rid, 0)])
        while q:
            cur, d = q.popleft()
            if cur in valid:
                continue
            valid[cur] = nodes[cur]
            root_of[cur] = rid
            depth_of[cur] = d
            bfs_order.append(cur)
            for cid in children.get(cur, ()):
                if cid not in valid:
                    q.append((cid, d + 1))

    # Subtree sizes computed bottom-up
    subtree_size: Dict[str, int] = {nid: 1 for nid in valid}
    for nid in reversed(bfs_order):
        pid = valid[nid]["orig_parent_id"]
        if pid is not None and pid in subtree_size:
            subtree_size[pid] += subtree_size[nid]

    clean_children: Dict[str, List[str]] = collections.defaultdict(list)
    for nid in bfs_order:
        pid = valid[nid]["orig_parent_id"]
        if pid is not None and pid in valid:
            clean_children[pid].append(nid)

    valid_roots = [r for r in roots if r in valid]

    # Source summary stats
    cov_counts = collections.Counter(n["coverage"] for n in valid.values())
    return {
        "source_schema": schema,
        "nodes": valid,
        "children": clean_children,
        "roots": valid_roots,
        "root_of": root_of,
        "depth_of": depth_of,
        "subtree_size": subtree_size,
        "source_total_dirs": len(raw_dirs),
        "source_checked_dirs": cov_counts.get("first_layer_checked", 0),
        "source_pending_dirs": cov_counts.get("discovered_not_entered", 0),
        "source_offline_dirs": cov_counts.get("offline_or_missing", 0),
        "source_roots": len(valid_roots),
        "source_runs": len(raw_runs) or int(doc.get("tick") or 0),
    }


_ROLE_PRIORITY = {
    "area": 0,
    "project": 1,
    "knowledge_candidate": 1,
    "documentation": 2,
    "project_or_workspace_candidate": 2,
    "source_code": 3,
    "tests": 4,
    "assets": 4,
    "public_assets": 4,
    "evidence": 4,
    "outputs": 5,
    "drafts": 5,
    "unclassified": 6,
}


def _assign_zones(
    parsed: Dict[str, Any],
    mode: str,
) -> Tuple[List[Dict[str, Any]], Dict[str, int]]:
    """Group seed roots into up to 8 balanced zones.

    Returns (zones_list, root_id_to_zone_idx).
    """
    roots = parsed["roots"]
    subtree_size = parsed["subtree_size"]
    nodes = parsed["nodes"]
    max_zones = len(ZONE_DEFS)

    if not roots:
        return [], {}

    if len(roots) <= max_zones:
        zones: List[Dict[str, Any]] = []
        root_to_zone: Dict[str, int] = {}
        for idx, rid in enumerate(roots):
            slug, z_label = ZONE_DEFS[idx]
            if mode == "local":
                short = _clean_local_basename(nodes[rid]["raw_name"], f"root-{idx + 1}")
                label = short
            else:
                label = z_label
            zones.append({
                "idx": idx,
                "slug": slug,
                "label": label,
                "roots": [rid],
                "total_size": subtree_size[rid],
                "merged": False,
            })
            root_to_zone[rid] = idx
        return zones, root_to_zone

    # More than 8 roots: balanced greedy bin-packing into 8 zones
    ordered_roots = sorted(roots, key=lambda r: (-subtree_size[r], nodes[r]["seq"], r))
    zones = [
        {
            "idx": i,
            "slug": ZONE_DEFS[i][0],
            "label": ZONE_DEFS[i][1] if mode == "sanitize" else f"Zone-{chr(65 + i)}",
            "roots": [],
            "total_size": 0,
            "merged": True,
        }
        for i in range(max_zones)
    ]
    root_to_zone = {}
    for rid in ordered_roots:
        target = min(zones, key=lambda z: (z["total_size"], len(z["roots"]), z["idx"]))
        target["roots"].append(rid)
        target["total_size"] += subtree_size[rid]
        root_to_zone[rid] = target["idx"]

    # Sort roots within each zone by descending size then seq
    for z in zones:
        z["roots"].sort(key=lambda r: (-subtree_size[r], nodes[r]["seq"], r))
    return [z for z in zones if z["roots"]], root_to_zone


def _sample_zone_nodes(
    parsed: Dict[str, Any],
    zones: List[Dict[str, Any]],
    max_nodes: int,
    reserved_count: int,
) -> Dict[int, List[str]]:
    """Balanced round-robin sampling guaranteeing every zone is represented.

    Returns {zone_idx: [orig_node_ids in parent-before-child BFS order]}.
    """
    nodes = parsed["nodes"]
    children = parsed["children"]
    depth_of = parsed["depth_of"]
    subtree_size = parsed["subtree_size"]

    def child_sort_key(cid: str) -> Tuple[int, int, int, int, str]:
        n = nodes[cid]
        weight = n["visible_child_dirs"] if n["visible_child_dirs"] is not None else subtree_size[cid]
        return (_ROLE_PRIORITY.get(n["role"], 6), depth_of[cid], -weight, n["seq"], cid)

    # Build a BFS priority stream per zone (parent always yielded before children)
    zone_queues: Dict[int, List[str]] = {}
    zone_selected: Dict[int, List[str]] = {}

    for z in zones:
        zid = z["idx"]
        queue: deque[str] = deque()
        if z["merged"]:
            # Merged zone: every seed root is a child of the synthetic Zone hub
            for rid in z["roots"]:
                queue.append(rid)
        else:
            # Unmerged zone: the single seed root IS the Zone hub; enqueue its children
            rid = z["roots"][0]
            for cid in sorted(children.get(rid, ()), key=child_sort_key):
                queue.append(cid)

        ordered: List[str] = []
        while queue:
            cur = queue.popleft()
            ordered.append(cur)
            for cid in sorted(children.get(cur, ()), key=child_sort_key):
                queue.append(cid)
        zone_queues[zid] = ordered
        zone_selected[zid] = []

    budget = max(0, max_nodes - reserved_count)
    offsets = {z["idx"]: 0 for z in zones}

    # Round-robin pick 1 node per zone at a time (fair representation, excess rolls over)
    added = 0
    while added < budget:
        progressed = False
        for z in zones:
            if added >= budget:
                break
            zid = z["idx"]
            pos = offsets[zid]
            stream = zone_queues[zid]
            if pos < len(stream):
                zone_selected[zid].append(stream[pos])
                offsets[zid] = pos + 1
                added += 1
                progressed = True
        if not progressed:
            break

    return zone_selected


def _compute_orbital_geometry(
    dirs: Dict[str, Dict[str, Any]],
    trail: List[Dict[str, Any]],
    spine_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Compute deterministic, non-overlapping 2D/3D orbital native_geometry (schema 1).

    Indexed strictly by `trail` order so SpiderModel.nativeLayout accepts it directly.
    """
    children: Dict[str, List[str]] = collections.defaultdict(list)
    roots: List[str] = []
    for step in trail:
        nid = step["to"]
        pid = step["from"]
        if pid is None:
            roots.append(nid)
        else:
            children[pid].append(nid)

    # Compute subtree sizes for angular weighting / radius budgeting
    order = [step["to"] for step in trail]
    depth: Dict[str, int] = {}
    for nid in order:
        pid = dirs[nid]["parent_id"]
        depth[nid] = 0 if pid is None else depth[pid] + 1
    size: Dict[str, int] = {nid: 1 for nid in order}
    for nid in reversed(order):
        pid = dirs[nid]["parent_id"]
        if pid is not None and pid in size:
            size[pid] += size[nid]

    golden = math.pi * (3.0 - math.sqrt(5.0))
    coords: Dict[str, Tuple[float, float, float]] = {}

    if spine_id and spine_id in dirs and roots == [spine_id]:
        coords[spine_id] = (0.0, 0.0, 0.0)
        hubs = children.get(spine_id, [])
        n_hubs = len(hubs)
        # Ensure generous chord spacing between neighbor hubs even at 12 hubs
        ring_r = max(360.0, 145.0 * max(1, n_hubs) / math.pi)
        chord = (2.0 * ring_r * math.sin(math.pi / max(2, n_hubs))) if n_hubs > 1 else 360.0
        max_cluster_r = max(56.0, min(140.0, chord * 0.36))

        for h_idx, hid in enumerate(hubs):
            angle = -math.pi * 0.72 + (2.0 * math.pi * h_idx) / max(1, n_hubs)
            wave = (1.0 if h_idx % 2 == 0 else -1.0) * min(28.0, ring_r * 0.055)
            hr = ring_r + wave
            hx = math.cos(angle) * hr
            hy = math.sin(angle) * hr
            hz = math.sin(angle * 2.0 + 0.4) * 34.0
            coords[hid] = (round(hx, 1), round(hy, 1), round(hz, 1))

            # Place ring-2 clusters in a clean golden spiral inside max_cluster_r
            c_list = children.get(hid, [])
            n_c = len(c_list)
            for c_idx, cid in enumerate(c_list):
                if n_c == 1:
                    cr = 38.0
                    ca = angle
                else:
                    frac = (c_idx + 1) / n_c
                    cr = 34.0 + (max_cluster_r - 34.0) * math.sqrt(frac)
                    ca = c_idx * golden + h_idx * 0.9
                cx = hx + math.cos(ca) * cr
                cy = hy + math.sin(ca) * cr
                cz = hz + math.sin(ca * 1.7 + h_idx) * 20.0
                coords[cid] = (round(cx, 1), round(cy, 1), round(cz, 1))

                # Place ring-3+ descendants recursively around their parent
                stack: deque[str] = deque([cid])
                while stack:
                    pid = stack.popleft()
                    px, py, pz = coords[pid]
                    pd = depth[pid]
                    sub_list = children.get(pid, [])
                    n_s = len(sub_list)
                    sat_base = 17.0 if pd == 2 else 11.5
                    for s_idx, sid in enumerate(sub_list):
                        sa = (2.0 * math.pi * s_idx) / max(1, n_s) + pd * 0.65 + (hash_idx(pid) * 0.37)
                        sr = sat_base + (5.0 * (s_idx // 6))
                        sx = px + math.cos(sa) * sr
                        sy = py + math.sin(sa) * sr
                        sz = pz + math.sin(sa + s_idx) * (9.0 if pd == 2 else 6.0)
                        coords[sid] = (round(sx, 1), round(sy, 1), round(sz, 1))
                        stack.append(sid)

        max_dist = max((math.hypot(x, y) for x, y, _ in coords.values()), default=260.0)
        region_r = round(max_dist + 96.0, 1)
        regions = [[spine_id, 0.0, 0.0, region_r]]
    else:
        # Multi-root zone layout (used if called without single spine hub)
        n_roots = max(1, len(roots))
        cols = min(4, n_roots)
        spacing = 520.0
        regions = []
        for r_idx, rid in enumerate(roots):
            row = r_idx // cols
            col = r_idx % cols
            rx = (col - (cols - 1) / 2.0) * spacing
            ry = (row - ((n_roots - 1) // cols) / 2.0) * spacing
            coords[rid] = (round(rx, 1), round(ry, 1), 0.0)

            queue: deque[str] = deque([rid])
            max_local = 150.0
            while queue:
                pid = queue.popleft()
                px, py, pz = coords[pid]
                pd = depth[pid]
                sub_list = children.get(pid, [])
                for s_idx, sid in enumerate(sub_list):
                    sa = s_idx * golden + pd * 0.5
                    sr = (46.0 if pd == 0 else 22.0) * math.sqrt(s_idx + 1)
                    sx = px + math.cos(sa) * sr
                    sy = py + math.sin(sa) * sr
                    sz = pz + 16.0
                    coords[sid] = (round(sx, 1), round(sy, 1), round(sz, 1))
                    max_local = max(max_local, math.hypot(sx - rx, sy - ry))
                    queue.append(sid)
            regions.append([rid, round(rx, 1), round(ry, 1), round(max_local + 70.0, 1)])

    xyz = [[coords[step["to"]][0], coords[step["to"]][1], coords[step["to"]][2]] for step in trail]
    return {"schema": 1, "regions": regions, "xyz": xyz}


def hash_idx(text: str) -> int:
    """Deterministic small integer independent of Python's PYTHONHASHSEED."""
    total = 0
    for i, ch in enumerate(text):
        total = (total + (i + 1) * ord(ch)) % 97
    return total


def _make_sanitizer(mode: str):
    counters = {"dir": 0, "pkg": 0, "kb-topic": 0}

    def sanitize_name(raw_name: str, role: str, is_root: bool = False) -> str:
        if mode == "local":
            return _clean_local_basename(raw_name, "dir")
        # Strict allowlist in sanitize mode
        lower = raw_name.strip().casefold()
        if not is_root and lower in ALLOW_STRUCTURAL_KEYWORDS:
            return lower
        if role == "knowledge_candidate":
            prefix = "kb-topic"
        elif role in ("project", "project_or_workspace_candidate"):
            prefix = "pkg"
        else:
            prefix = "dir"
        counters[prefix] += 1
        return f"{prefix}-{counters[prefix]:03d}"

    return sanitize_name


def _build_folder_snapshot(
    parsed: Dict[str, Any],
    *,
    mode: str,
    preset: str,
    max_nodes: int,
) -> Tuple[Dict[str, Any], int]:
    """Build snapshot dict from parsed foldermap. Returns (snapshot, zone_count)."""
    zones, _ = _assign_zones(parsed, mode)
    use_spine = preset == "constellation"
    spine_id = "local-starmap-spine"
    reserved = len(zones) + (1 if use_spine else 0)
    selected_by_zone = _sample_zone_nodes(parsed, zones, max_nodes, reserved)

    nodes = parsed["nodes"]
    subtree_size = parsed["subtree_size"]
    sanitize_name = _make_sanitizer(mode)

    base_time = datetime(2026, 12, 24, 8, 0, 0, tzinfo=timezone.utc)
    dirs: Dict[str, Dict[str, Any]] = {}
    edges: Dict[str, Dict[str, Any]] = {}
    trail: List[Dict[str, Any]] = []
    links: List[Dict[str, Any]] = []
    runs: List[Dict[str, Any]] = [
        {"id": "batch-1", "started_at": base_time.isoformat().replace("+00:00", "Z"), "mode": "sanitized_constellation" if mode == "sanitize" else "local_constellation"},
        {"id": "batch-2", "started_at": (base_time + timedelta(seconds=12)).isoformat().replace("+00:00", "Z"), "mode": "sanitized_constellation" if mode == "sanitize" else "local_constellation"},
        {"id": "batch-3", "started_at": (base_time + timedelta(seconds=36)).isoformat().replace("+00:00", "Z"), "mode": "sanitized_constellation" if mode == "sanitize" else "local_constellation"},
    ]

    def add_node(
        *,
        nid: str,
        parent_id: Optional[str],
        folder: str,
        path: str,
        area: str,
        role: str,
        coverage: str,
        evidence: str,
        worker: str,
        run_id: str,
        bucket: Optional[str] = None,
        extra: Optional[Dict[str, Any]] = None,
    ) -> None:
        relation = "contains_folder" if parent_id is not None else "seed_folder"
        node: Dict[str, Any] = {
            "id": nid,
            "folder": folder,
            "path": path,
            "area": area,
            "role": role,
            "coverage": coverage,
            "parent_id": parent_id,
            "evidence": evidence,
        }
        if bucket:
            node["count_bucket"] = bucket
        if extra:
            node.update(extra)
        dirs[nid] = node
        edges[nid] = {"from": parent_id, "to": nid, "relation": relation, "evidence": evidence}
        seq = len(trail) + 1
        trail.append({
            "seq": seq,
            "from": parent_id,
            "to": nid,
            "relation": relation,
            "worker": worker,
            "time": (base_time + timedelta(seconds=seq * 4)).isoformat().replace("+00:00", "Z"),
            "run": run_id,
            "evidence": evidence,
        })

    if use_spine:
        add_node(
            nid=spine_id,
            parent_id=None,
            folder=spine_id,
            path=f"starmap/{spine_id}",
            area="Local StarMap Spine" if mode == "local" else "StarMap Spine",
            role="project",
            coverage="first_layer_checked",
            evidence="constellation_spine",
            worker=WORKERS_ANON[0],
            run_id="batch-1",
            bucket=count_bucket(parsed["source_total_dirs"]),
            extra={
                "epistemic": "canonical-spine",
                "display_label": f"local-starmap · {parsed['source_total_dirs']:,}",
                "description": (
                    f"{len(zones)} anonymized zones distilled from {parsed['source_total_dirs']:,} directories"
                    if mode == "sanitize"
                    else f"{len(zones)} local zones distilled from {parsed['source_total_dirs']:,} directories"
                ),
                "zone_count": len(zones),
                "source_total_dirs": parsed["source_total_dirs"],
            },
        )

    orig_to_new: Dict[str, str] = {}
    new_path: Dict[str, str] = {}
    node_counter = 0

    for z_pos, z in enumerate(zones):
        zid = z["idx"]
        zone_node_id = z["slug"] if use_spine else f"d-{node_counter + 1:04d}"
        if not use_spine:
            node_counter += 1
        zone_parent = spine_id if use_spine else None
        zone_path = f"starmap/{spine_id}/{z['slug']}" if use_spine else z["slug"]
        zone_bucket = count_bucket(z["total_size"])
        worker = WORKERS_ANON[z_pos % len(WORKERS_ANON)]

        add_node(
            nid=zone_node_id,
            parent_id=zone_parent,
            folder=z["label"],
            path=zone_path,
            area=z["label"],
            role="area",
            coverage="first_layer_checked",
            evidence="constellation_zone_hub" if use_spine else "sanitized_real_seed",
            worker=worker,
            run_id="batch-1" if use_spine else "batch-1",
            bucket=zone_bucket,
            extra={
                "epistemic": "indexed-metadata" if mode == "sanitize" else "user-scan",
                "display_label": z["label"],
                "records": z["total_size"],
            } if use_spine else None,
        )
        new_path[zone_node_id] = zone_path
        if use_spine:
            links.append({
                "from": spine_id,
                "to": zone_node_id,
                "relation": "spine_member",
                "label": "zone hub",
            })

        if not z["merged"]:
            orig_to_new[z["roots"][0]] = zone_node_id

        for orig_id in selected_by_zone.get(zid, ()):
            orig = nodes[orig_id]
            orig_pid = orig["orig_parent_id"]
            if orig_pid is None or orig_pid not in orig_to_new:
                new_pid = zone_node_id
            else:
                new_pid = orig_to_new[orig_pid]

            is_merged_root = orig_pid is None and z["merged"]
            folder_name = sanitize_name(orig["raw_name"], orig["role"], is_root=is_merged_root)
            node_counter += 1
            nid = f"d-{node_counter:04d}"
            orig_to_new[orig_id] = nid
            n_path = f"{new_path[new_pid]}/{folder_name}"
            new_path[nid] = n_path

            metric = orig["visible_child_dirs"] if orig["visible_child_dirs"] is not None else subtree_size[orig_id]
            bkt = count_bucket(metric)
            role = orig["role"] if not is_merged_root else ("knowledge_candidate" if orig["role"] == "knowledge_candidate" else "project_or_workspace_candidate")
            run_id = "batch-2" if (orig_pid is None or new_pid == zone_node_id) else "batch-3"
            ev = "constellation_member" if use_spine else "sanitized_real_edge"

            add_node(
                nid=nid,
                parent_id=new_pid,
                folder=folder_name,
                path=n_path,
                area=z["label"],
                role=role,
                coverage=orig["coverage"],
                evidence=ev,
                worker=WORKERS_ANON[(z_pos + node_counter) % len(WORKERS_ANON)],
                run_id=run_id,
                bucket=bkt,
                extra={"epistemic": "indexed-metadata" if mode == "sanitize" else "user-scan"} if use_spine else None,
            )

    meta: Dict[str, Any] = {
        "dataset": "local-constellation" if mode == "local" else "sanitized-constellation",
        "schema": SCHEMA_CONSTELLATION if preset == "constellation" else SCHEMA_SAMPLE,
        "source_schema": parsed["source_schema"],
        "source_total_dirs": parsed["source_total_dirs"],
        "source_checked_dirs": parsed["source_checked_dirs"],
        "source_pending_dirs": parsed["source_pending_dirs"],
        "source_offline_dirs": parsed["source_offline_dirs"],
        "source_roots": parsed["source_roots"],
        "source_runs": parsed["source_runs"],
        "sample_nodes": len(dirs),
        "sample_zones": len(zones),
        "mode": mode,
        "preset": preset,
        "sanitized": mode == "sanitize",
        "sanitization": "strict_allowlist_only_zero_private_paths" if mode == "sanitize" else "local_basenames_only_no_abs_paths",
        "work_mode": False,
        "source_updated": "2026-12-24",
    }

    snapshot: Dict[str, Any] = {
        "dirs": dirs,
        "edges": edges,
        "trail": trail,
        "runs": runs,
        "meta": meta,
    }
    if use_spine:
        snapshot["native_geometry"] = _compute_orbital_geometry(dirs, trail, spine_id=spine_id)
        snapshot["links"] = links
    return snapshot, len(zones)


def _clean_description(raw_desc: Any, mode: str, fallback: str) -> str:
    text = str(raw_desc or "").strip()
    if not text:
        return fallback
    # Always strip obvious OS paths in both modes
    if _OS_PREFIX_RE.search(text):
        return fallback
    if mode == "sanitize":
        # Fail safe on descriptions containing sensitive tokens
        if audit_privacy(text):
            return fallback
        # Strip any embedded Windows or POSIX paths
        if re.search(r"[A-Za-z]:\\|/(?:Users|Volumes|home|private)/", text, re.IGNORECASE):
            return fallback
    if len(text) > 160:
        text = text[:157] + "..."
    return text


def _load_kb_registry(path_str: str) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], int]:
    """Load KB registry from kb-registry/1.0, {kbs: ...}, dict map, or simple list."""
    path = Path(path_str).expanduser().resolve()
    if not path.is_file():
        raise FileNotFoundError(f"kb_registry_not_found: {path.name}")
    raw = json.loads(path.read_text(encoding="utf-8"))

    dedup_overlap = 0
    raw_links: List[Dict[str, Any]] = []
    items_raw: Any = None

    if isinstance(raw, list):
        items_raw = raw
    elif isinstance(raw, dict):
        if isinstance(raw.get("dedup_overlap"), (int, float)):
            dedup_overlap = max(0, int(raw["dedup_overlap"]))
        if isinstance(raw.get("links"), list):
            raw_links = [x for x in raw["links"] if isinstance(x, dict)]
        elif isinstance(raw.get("cross_links"), list):
            raw_links = [x for x in raw["cross_links"] if isinstance(x, dict)]
        if "libraries" in raw:
            items_raw = raw["libraries"]
        elif "kbs" in raw:
            items_raw = raw["kbs"]
        else:
            raise ValueError("invalid_kb_registry_schema")
    else:
        raise ValueError("invalid_kb_registry_schema")

    entries: List[Dict[str, Any]] = []
    if isinstance(items_raw, dict):
        for k, v in items_raw.items():
            if isinstance(v, dict):
                item = dict(v)
                item.setdefault("id", str(k))
                entries.append(item)
    elif isinstance(items_raw, list):
        entries = [dict(x) for x in items_raw if isinstance(x, dict)]
    else:
        raise ValueError("invalid_kb_registry_items")

    parsed_kbs: List[Dict[str, Any]] = []
    for idx, entry in enumerate(entries, 1):
        raw_id = str(entry.get("id") or entry.get("kb_id") or f"kb-{idx:02d}").strip()
        records_raw = entry.get("records")
        if records_raw is None:
            records_raw = entry.get("nativeTotal") or entry.get("count") or 0
        records = max(0, int(records_raw)) if isinstance(records_raw, (int, float)) and not isinstance(records_raw, bool) else 0
        profile = str(entry.get("profile") or "generic").strip().casefold()
        if profile not in ALLOWED_PROFILES:
            profile = "generic"
        epistemic = str(entry.get("epistemic") or "").strip().casefold()
        if not epistemic:
            mode_val = str(entry.get("mode") or "").strip().casefold()
            if mode_val == "protocol-only":
                epistemic = "protocol-only"
            elif mode_val == "metadata-only":
                epistemic = "metadata-only"
            else:
                epistemic = "indexed-metadata"
        if epistemic not in ALLOWED_EPISTEMICS:
            epistemic = "indexed-metadata"
        coverage = "protocol_only" if epistemic == "protocol-only" else "first_layer_checked"
        raw_cats = entry.get("categories") or entry.get("clusters") or entry.get("kinds") or []
        cats: List[str] = []
        if isinstance(raw_cats, list):
            for c in raw_cats:
                if isinstance(c, str) and c.strip():
                    cats.append(c.strip())
                elif isinstance(c, dict) and c.get("name"):
                    cats.append(str(c["name"]).strip())
        elif isinstance(raw_cats, dict):
            cats = [str(k).strip() for k in raw_cats.keys() if str(k).strip()]

        parsed_kbs.append({
            "orig_id": raw_id,
            "profile": profile,
            "epistemic": epistemic,
            "coverage": coverage,
            "records": records,
            "description": entry.get("description") or entry.get("title") or "",
            "categories": cats,
        })

    return parsed_kbs, raw_links, dedup_overlap


def _profile_area(profile: str) -> str:
    return {
        "ui": "UI & Design",
        "asset": "3D & Physical Assets",
        "media": "Media & Audio",
        "research": "Research & Policy",
        "code": "Engineering & Code",
        "agent": "Agent Systems",
        "data": "Data & Benchmarks",
    }.get(profile, "Context & Archive")


def _safe_kb_id(orig_id: str, idx: int, mode: str, used: set[str]) -> str:
    slug = orig_id.strip().casefold().replace("_", "-")
    if mode == "local":
        cleaned = re.sub(r"[^a-z0-9\-]+", "-", slug).strip("-")
        candidate = cleaned[:40] or f"kb-{idx:02d}"
    else:
        # In sanitize mode, only keep strictly safe generic slugs ending in -kb / matching SAFE_KB_ID_RE
        # and passing privacy audit; otherwise anonymize to kb-topic-NNN.
        if SAFE_KB_ID_RE.fullmatch(slug) and not audit_privacy(slug):
            candidate = slug
        else:
            candidate = f"kb-topic-{idx:03d}"
    final = candidate
    n = 2
    while final in used:
        final = f"{candidate}-{n}"
        n += 1
    used.add(final)
    return final


def _build_kb_snapshot(
    kb_entries: List[Dict[str, Any]],
    raw_links: List[Dict[str, Any]],
    dedup_overlap: int,
    *,
    mode: str,
    preset: str,
    max_nodes: int,
) -> Tuple[Dict[str, Any], int]:
    """Build 12-KB-style constellation snapshot from kb-registry metadata."""
    spine_id = "kb-spine"
    use_spine = preset == "constellation"
    raw_total = sum(e["records"] for e in kb_entries)
    unique_total = max(0, raw_total - dedup_overlap)

    base_time = datetime(2026, 12, 24, 14, 0, 0, tzinfo=timezone.utc)
    dirs: Dict[str, Dict[str, Any]] = {}
    edges: Dict[str, Dict[str, Any]] = {}
    trail: List[Dict[str, Any]] = []
    links: List[Dict[str, Any]] = []
    runs: List[Dict[str, Any]] = [
        {"id": "kb-spine-1", "started_at": base_time.isoformat().replace("+00:00", "Z"), "mode": "sanitized_kb_constellation" if mode == "sanitize" else "local_kb_constellation"},
        {"id": "kb-clusters-2", "started_at": (base_time + timedelta(seconds=12)).isoformat().replace("+00:00", "Z"), "mode": "sanitized_kb_constellation" if mode == "sanitize" else "local_kb_constellation"},
        {"id": "kb-satellites-3", "started_at": (base_time + timedelta(seconds=45)).isoformat().replace("+00:00", "Z"), "mode": "sanitized_kb_constellation" if mode == "sanitize" else "local_kb_constellation"},
    ]

    def add_node(
        *,
        nid: str,
        parent_id: Optional[str],
        folder: str,
        path: str,
        area: str,
        role: str,
        coverage: str,
        epistemic: str,
        evidence: str,
        worker: str,
        run_id: str,
        records: int = 0,
        bucket: str = "",
        extra: Optional[Dict[str, Any]] = None,
    ) -> None:
        relation = "contains_folder" if parent_id is not None else "seed_folder"
        node: Dict[str, Any] = {
            "id": nid,
            "folder": folder,
            "path": path,
            "area": area,
            "role": role,
            "coverage": coverage,
            "epistemic": epistemic,
            "parent_id": parent_id,
            "evidence": evidence,
        }
        if records > 0:
            node["records"] = records
        if bucket:
            node["count_bucket"] = bucket
        if extra:
            node.update(extra)
        dirs[nid] = node
        edges[nid] = {"from": parent_id, "to": nid, "relation": relation, "evidence": evidence}
        seq = len(trail) + 1
        trail.append({
            "seq": seq,
            "from": parent_id,
            "to": nid,
            "relation": relation,
            "worker": worker,
            "time": (base_time + timedelta(seconds=seq * 4)).isoformat().replace("+00:00", "Z"),
            "run": run_id,
            "evidence": evidence,
        })

    if use_spine:
        add_node(
            nid=spine_id,
            parent_id=None,
            folder=spine_id,
            path=f"kb-constellation/{spine_id}",
            area="KB Spine",
            role="project",
            coverage="first_layer_checked",
            epistemic="canonical-spine",
            evidence="canonical_kb_registry_v1",
            worker=WORKERS_ANON[0],
            run_id="kb-spine-1",
            records=raw_total,
            bucket=kb_count_bucket(raw_total),
            extra={
                "kb_count": len(kb_entries),
                "raw_records": raw_total,
                "unique_records": unique_total,
                "dedup_overlap": dedup_overlap,
                "display_label": f"{spine_id} · {len(kb_entries)} KBs",
                "description": f"{len(kb_entries)}-KB unified knowledge backbone (metadata/protocol index, work mode OFF)",
            },
        )

    used_ids: set[str] = {spine_id} if use_spine else set()
    orig_to_new: Dict[str, str] = {}
    kb_node_ids: List[str] = []

    for idx, entry in enumerate(kb_entries, 1):
        kid = _safe_kb_id(entry["orig_id"], idx, mode, used_ids)
        orig_to_new[entry["orig_id"]] = kid
        kb_node_ids.append(kid)
        area = _profile_area(entry["profile"])
        role = "knowledge_candidate" if entry["profile"] in ("generic", "research", "code") else "project_or_workspace_candidate"
        fallback_desc = f"{entry['profile']} knowledge base metadata ({entry['records']} records)"
        desc = _clean_description(entry["description"], mode, fallback_desc)
        display_label = f"{kid} · {entry['records']:,}"

        add_node(
            nid=kid,
            parent_id=spine_id if use_spine else None,
            folder=kid,
            path=f"kb-constellation/{spine_id}/{kid}" if use_spine else f"kb-constellation/{kid}",
            area=area,
            role=role,
            coverage=entry["coverage"],
            epistemic=entry["epistemic"],
            evidence="canonical_kb_hub",
            worker=WORKERS_ANON[(idx - 1) % len(WORKERS_ANON)],
            run_id="kb-spine-1",
            records=entry["records"],
            bucket=kb_count_bucket(entry["records"]),
            extra={
                "kb_id": kid,
                "display_label": display_label,
                "profile": entry["profile"],
                "description": desc,
            },
        )
        if use_spine:
            links.append({
                "from": spine_id,
                "to": kid,
                "relation": "spine_member",
                "label": "indexed KB",
            })

    # Add cross-links whose endpoints both exist
    cross_links = 0
    for lnk in raw_links:
        src = orig_to_new.get(str(lnk.get("from") or ""))
        dst = orig_to_new.get(str(lnk.get("to") or ""))
        if not src or not dst or src == dst:
            continue
        rel = re.sub(r"[^a-z0-9_\-]+", "_", str(lnk.get("relation") or "related_kb").strip().casefold())
        label = _clean_description(lnk.get("label") or rel, mode, rel)
        out_link: Dict[str, Any] = {"from": src, "to": dst, "relation": rel, "label": label}
        if isinstance(lnk.get("overlap"), (int, float)):
            out_link["overlap"] = int(lnk["overlap"])
        if lnk.get("bidirectional"):
            out_link["bidirectional"] = True
        links.append(out_link)
        cross_links += 1

    # Add balanced category clusters & satellite stars within max_nodes budget
    rem = max(0, max_nodes - len(dirs))
    if rem > 0 and kb_entries:
        weights = [max(1.0, math.sqrt(max(1, e["records"]))) for e in kb_entries]
        w_sum = sum(weights)
        quotas = [max(1, int(rem * w / w_sum)) if rem >= len(kb_entries) else 0 for w in weights]
        # Trim or top up to hit budget accurately
        while sum(quotas) > rem:
            biggest = max(range(len(quotas)), key=lambda i: quotas[i])
            if quotas[biggest] <= 0:
                break
            quotas[biggest] -= 1
        qi = 0
        while sum(quotas) < rem and qi < rem * 2:
            quotas[qi % len(quotas)] += 1
            qi += 1

        for idx, (entry, kid, quota) in enumerate(zip(kb_entries, kb_node_ids, quotas)):
            if quota <= 0:
                continue
            area = dirs[kid]["area"]
            role = dirs[kid]["role"]
            ep = entry["epistemic"]
            cov = entry["coverage"]
            # Decide cluster count (~1/3 of quota, at least 1, capped cleanly)
            n_clusters = min(quota, max(1, min(14, round(quota / 3.0))))
            if entry["categories"]:
                cat_names = []
                for c_idx in range(n_clusters):
                    raw_cat = entry["categories"][c_idx % len(entry["categories"])]
                    safe_cat = raw_cat.strip().casefold()
                    if mode == "sanitize" and safe_cat not in ALLOW_STRUCTURAL_KEYWORDS:
                        cat_names.append(f"topic-{c_idx + 1:02d}")
                    else:
                        cleaned = _clean_local_basename(raw_cat, f"topic-{c_idx + 1:02d}")
                        cleaned = re.sub(r"\s+", "-", cleaned.casefold())
                        cat_names.append(cleaned or f"topic-{c_idx + 1:02d}")
            else:
                cat_names = [f"topic-{c_idx + 1:02d}" for c_idx in range(n_clusters)]

            cluster_ids: List[str] = []
            per_cluster_rec = max(1, entry["records"] // n_clusters) if entry["records"] > 0 else 0
            for c_idx, cname in enumerate(cat_names):
                cid = f"{kid}__c{c_idx + 1}"
                cluster_ids.append(cid)
                add_node(
                    nid=cid,
                    parent_id=kid,
                    folder=cname,
                    path=f"{dirs[kid]['path']}/{cname}",
                    area=area,
                    role=role,
                    coverage=cov,
                    epistemic=ep,
                    evidence="sanitized_category_cluster",
                    worker=WORKERS_ANON[(idx + c_idx) % len(WORKERS_ANON)],
                    run_id="kb-clusters-2",
                    records=per_cluster_rec,
                    bucket=kb_count_bucket(per_cluster_rec),
                )

            sat_budget = quota - len(cluster_ids)
            for s_idx in range(sat_budget):
                parent_cid = cluster_ids[s_idx % len(cluster_ids)]
                parent_name = dirs[parent_cid]["folder"]
                sat_num = (s_idx // len(cluster_ids)) + 1
                sname = f"{parent_name}-{sat_num:02d}"
                sid = f"{parent_cid}__s{sat_num}"
                add_node(
                    nid=sid,
                    parent_id=parent_cid,
                    folder=sname,
                    path=f"{dirs[parent_cid]['path']}/{sname}",
                    area=area,
                    role=role,
                    coverage=cov,
                    epistemic=ep,
                    evidence="synthetic_cluster_star",
                    worker=WORKERS_ANON[(idx + s_idx) % len(WORKERS_ANON)],
                    run_id="kb-satellites-3",
                )

    areas_count = len({n["area"] for n in dirs.values() if n["parent_id"] is not None})
    meta: Dict[str, Any] = {
        "dataset": "kb-constellation",
        "schema": SCHEMA_KB_CONSTELLATION if use_spine else SCHEMA_SAMPLE,
        "total_kbs": len(kb_entries),
        "raw_records": raw_total,
        "unique_records": unique_total,
        "dedup_overlap": dedup_overlap,
        "sample_nodes": len(dirs),
        "sample_zones": areas_count,
        "cross_links": cross_links,
        "spine_links": len(kb_entries) if use_spine else 0,
        "mode": mode,
        "preset": preset,
        "sanitized": mode == "sanitize",
        "sanitization": "strict_allowlist_metadata_only_zero_private_titles" if mode == "sanitize" else "local_metadata_only_no_abs_paths",
        "work_mode": False,
        "source_updated": "2026-12-24",
    }

    snapshot: Dict[str, Any] = {
        "dirs": dirs,
        "edges": edges,
        "trail": trail,
        "runs": runs,
        "meta": meta,
    }
    if use_spine:
        snapshot["native_geometry"] = _compute_orbital_geometry(dirs, trail, spine_id=spine_id)
        snapshot["links"] = links
    return snapshot, areas_count


def _merge_folder_and_kb_snapshots(
    folder_snap: Dict[str, Any],
    folder_zones: int,
    kb_snap: Dict[str, Any],
    *,
    mode: str,
    preset: str,
) -> Tuple[Dict[str, Any], int]:
    """Combine a folder constellation and a KB registry constellation cleanly under one spine."""
    spine_id = "local-starmap-spine"
    use_spine = preset == "constellation"
    dirs: Dict[str, Dict[str, Any]] = {}
    edges: Dict[str, Dict[str, Any]] = {}
    trail: List[Dict[str, Any]] = []
    links: List[Dict[str, Any]] = []
    runs: List[Dict[str, Any]] = list(folder_snap["runs"])

    # Copy folder nodes
    for step in folder_snap["trail"]:
        nid = step["to"]
        dirs[nid] = dict(folder_snap["dirs"][nid])
        edges[nid] = dict(folder_snap["edges"][nid])
        trail.append(dict(step))

    if use_spine:
        links.extend(dict(lnk) for lnk in folder_snap.get("links", ()))

    # Attach KB nodes under the unified spine (or as separate roots in sample preset)
    kb_spine = "kb-spine"
    id_map: Dict[str, str] = {}
    for step in kb_snap["trail"]:
        old_id = step["to"]
        if use_spine and old_id == kb_spine:
            id_map[old_id] = spine_id
            continue
        new_id = old_id if old_id not in dirs else f"kb-{old_id}"
        id_map[old_id] = new_id
        node = dict(kb_snap["dirs"][old_id])
        node["id"] = new_id
        old_pid = node["parent_id"]
        new_pid = id_map.get(old_pid) if old_pid is not None else (spine_id if use_spine else None)
        node["parent_id"] = new_pid
        relation = "contains_folder" if new_pid is not None else "seed_folder"
        dirs[new_id] = node
        edges[new_id] = {"from": new_pid, "to": new_id, "relation": relation, "evidence": node["evidence"]}
        trail.append({
            "seq": len(trail) + 1,
            "from": new_pid,
            "to": new_id,
            "relation": relation,
            "worker": step["worker"],
            "time": step["time"],
            "run": step["run"] if any(r["id"] == step["run"] for r in runs) else runs[-1]["id"],
            "evidence": node["evidence"],
        })

    if use_spine:
        for lnk in kb_snap.get("links", ()):
            src = id_map.get(lnk["from"], lnk["from"])
            dst = id_map.get(lnk["to"], lnk["to"])
            if src in dirs and dst in dirs and src != dst:
                new_lnk = dict(lnk)
                new_lnk["from"] = src
                new_lnk["to"] = dst
                links.append(new_lnk)

    # Refresh spine metadata
    if use_spine and spine_id in dirs:
        dirs[spine_id]["kb_count"] = kb_snap["meta"]["total_kbs"]
        dirs[spine_id]["raw_records"] = kb_snap["meta"]["raw_records"]
        dirs[spine_id]["unique_records"] = kb_snap["meta"]["unique_records"]
        dirs[spine_id]["dedup_overlap"] = kb_snap["meta"]["dedup_overlap"]

    total_zones = folder_zones + kb_snap["meta"]["total_kbs"]
    meta = dict(folder_snap["meta"])
    meta.update({
        "dataset": "unified-constellation",
        "total_kbs": kb_snap["meta"]["total_kbs"],
        "raw_records": kb_snap["meta"]["raw_records"],
        "unique_records": kb_snap["meta"]["unique_records"],
        "dedup_overlap": kb_snap["meta"]["dedup_overlap"],
        "cross_links": kb_snap["meta"]["cross_links"],
        "spine_links": sum(1 for lnk in links if lnk.get("relation") == "spine_member"),
        "sample_nodes": len(dirs),
        "sample_zones": total_zones,
    })

    out: Dict[str, Any] = {
        "dirs": dirs,
        "edges": edges,
        "trail": trail,
        "runs": runs,
        "meta": meta,
    }
    if use_spine:
        out["native_geometry"] = _compute_orbital_geometry(dirs, trail, spine_id=spine_id)
        out["links"] = links
    return out, total_zones


def render_output(snapshot: Dict[str, Any], fmt: str, global_name: Optional[str] = None) -> str:
    """Serialize snapshot as standalone JSON or global JS bundle."""
    if fmt == "json":
        return json.dumps(snapshot, ensure_ascii=False, separators=(",", ":")) + "\n"
    if fmt != "js":
        raise ValueError(f"unsupported_format: {fmt}")

    gname = (global_name or "SpiderCustomConstellation").strip()
    if not SAFE_GLOBAL_NAME_RE.fullmatch(gname):
        raise ValueError("invalid_global_name")

    meta_json = json.dumps(snapshot["meta"], ensure_ascii=False, separators=(",", ":"))
    links_json = json.dumps(snapshot.get("links", []), ensure_ascii=False, separators=(",", ":"))
    snap_json = json.dumps(snapshot, ensure_ascii=False, separators=(",", ":"))
    mode_label = "strictly desensitized" if snapshot["meta"].get("sanitized") else "local loopback only"

    if gname == "SpiderSanitizedSample":
        body = (
            f"/* Generated by SpiderMap constellation.py ({mode_label}). */\n"
            f"(function(root){{\n"
            f"  'use strict';\n"
            f"  const DATA = {snap_json};\n"
            f"  function clone(v){{ return JSON.parse(JSON.stringify(v)); }}\n"
            f"  const api = {{ meta: {meta_json}, buildSanitizedSnapshot: () => clone(DATA) }};\n"
            f"  if (typeof module !== 'undefined' && module.exports) module.exports = api;\n"
            f"  else root.{gname} = api;\n"
            f"}})(typeof globalThis !== 'undefined' ? globalThis : this);\n"
        )
    elif gname == "SpiderKBConstellation":
        body = (
            f"/* Generated by SpiderMap constellation.py ({mode_label}). */\n"
            f"(function(root){{\n"
            f"  'use strict';\n"
            f"  const DATA = {snap_json};\n"
            f"  function clone(v){{ return JSON.parse(JSON.stringify(v)); }}\n"
            f"  const api = {{ meta: {meta_json}, links: {links_json}, buildConstellationSnapshot: () => clone(DATA) }};\n"
            f"  if (typeof module !== 'undefined' && module.exports) module.exports = api;\n"
            f"  else root.{gname} = api;\n"
            f"}})(typeof globalThis !== 'undefined' ? globalThis : this);\n"
        )
    else:
        body = (
            f"/* Generated by SpiderMap constellation.py ({mode_label}). */\n"
            f"(function(root){{\n"
            f"  'use strict';\n"
            f"  const DATA = {snap_json};\n"
            f"  function clone(v){{ return JSON.parse(JSON.stringify(v)); }}\n"
            f"  const api = {{\n"
            f"    meta: {meta_json},\n"
            f"    links: {links_json},\n"
            f"    snapshot: DATA,\n"
            f"    buildConstellationSnapshot: () => clone(DATA),\n"
            f"    buildSanitizedSnapshot: () => clone(DATA)\n"
            f"  }};\n"
            f"  if (typeof module !== 'undefined' && module.exports) module.exports = api;\n"
            f"  else root.{gname} = api;\n"
            f"}})(typeof globalThis !== 'undefined' ? globalThis : this);\n"
        )
    return body


def resolve_format(out_path: str, fmt: str = "auto") -> str:
    fmt = (fmt or "auto").strip().casefold()
    if fmt == "auto":
        ext = Path(out_path).suffix.casefold()
        return "js" if ext in (".js", ".mjs") else "json"
    if fmt in ("json", "js"):
        return fmt
    raise ValueError(f"invalid_format: {fmt}")


def _atomic_write_text(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(content, encoding="utf-8")
    os.replace(tmp, path)


def export_constellation(
    *,
    out_path: str,
    state_dir: Optional[str] = None,
    input_path: Optional[str] = None,
    kb_registry_path: Optional[str] = None,
    mode: str = "sanitize",
    preset: str = "constellation",
    fmt: str = "auto",
    max_nodes: int = MAX_NODES_DEFAULT,
    global_name: Optional[str] = None,
) -> Dict[str, Any]:
    """Read-only export pipeline with fail-closed privacy audit in sanitize mode."""
    mode = (mode or "sanitize").strip().casefold()
    preset = (preset or "constellation").strip().casefold()
    if mode not in ("sanitize", "local"):
        raise ValueError(f"invalid_mode: {mode}")
    if preset not in ("constellation", "sample"):
        raise ValueError(f"invalid_preset: {preset}")
    if type(max_nodes) is not int or not (MAX_NODES_MIN <= max_nodes <= MAX_NODES_MAX):
        raise ValueError(f"invalid_max_nodes: expected {MAX_NODES_MIN}..{MAX_NODES_MAX}")
    if not state_dir and not input_path and not kb_registry_path:
        raise ValueError("missing_input: specify --state, --input, or --kb-registry")

    resolved_fmt = resolve_format(out_path, fmt)
    has_folder = bool(state_dir or input_path)
    has_kb = bool(kb_registry_path)

    if has_folder and has_kb:
        folder_doc = _load_foldermap_doc(state_dir=state_dir, input_path=input_path)
        parsed = _parse_foldermap(folder_doc)
        kb_entries, raw_links, dedup_overlap = _load_kb_registry(kb_registry_path or "")
        # Split node budget sensibly between folder scan and KB hubs
        kb_budget = min(max(len(kb_entries) + 1, max_nodes // 3), max_nodes // 2)
        folder_budget = max(10, max_nodes - kb_budget)
        folder_snap, folder_zones = _build_folder_snapshot(parsed, mode=mode, preset=preset, max_nodes=folder_budget)
        kb_snap, _ = _build_kb_snapshot(kb_entries, raw_links, dedup_overlap, mode=mode, preset=preset, max_nodes=kb_budget)
        snapshot, zone_count = _merge_folder_and_kb_snapshots(folder_snap, folder_zones, kb_snap, mode=mode, preset=preset)
    elif has_kb:
        kb_entries, raw_links, dedup_overlap = _load_kb_registry(kb_registry_path or "")
        snapshot, zone_count = _build_kb_snapshot(kb_entries, raw_links, dedup_overlap, mode=mode, preset=preset, max_nodes=max_nodes)
    else:
        folder_doc = _load_foldermap_doc(state_dir=state_dir, input_path=input_path)
        parsed = _parse_foldermap(folder_doc)
        snapshot, zone_count = _build_folder_snapshot(parsed, mode=mode, preset=preset, max_nodes=max_nodes)

    rendered = render_output(snapshot, resolved_fmt, global_name=global_name)
    hits = audit_privacy(rendered)
    if mode == "sanitize" and hits:
        raise PrivacyAuditError(hits)

    out_file = Path(out_path).expanduser().resolve()
    _atomic_write_text(out_file, rendered)
    encoded_bytes = len(rendered.encode("utf-8"))

    return {
        "out": str(out_file),
        "bytes": encoded_bytes,
        "nodes": len(snapshot["dirs"]),
        "edges": len(snapshot["edges"]),
        "zones": zone_count,
        "links": len(snapshot.get("links", ())),
        "mode": mode,
        "preset": preset,
        "format": resolved_fmt,
        "privacy_hits": len(hits),
    }
