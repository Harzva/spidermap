# SpiderMap

**Interactive 2D/3D 12-KB Knowledge Constellation, Desensitized Directory Topology & 9 Free Procedural Little Robots Playground (`v0.4.0`) — Pure Play by Default.**

Open the static web playground right in your browser to explore the **12-KB Agent OS knowledge constellation**, an **expanded desensitized 46,046-directory topology sample**, and a **lightweight creative demo**, guide roaming little robots with your mouse or WASD keys, and drag-and-bounce 9 original procedural vector skins. **All disk-scanning, background watching, and agent work capabilities are DISABLED by default** — zero telemetry, zero background daemons, zero surprise filesystem access.

[![License: MIT](https://img.shields.io/badge/License-MIT-191c1d.svg)](LICENSE)
[![Version: v0.4.0](https://img.shields.io/badge/Version-v0.4.0-2563eb.svg)](VERSION)
[![Mode: Pure Play Default](https://img.shields.io/badge/Mode-Pure%20Play%20Default-2563eb.svg)](https://harzva.github.io/spidermap/#play-mode)
[![Zero Dependencies](https://img.shields.io/badge/Zero%20Deps-HTML5%20%2B%20Python%203.9%2B-191c1d.svg)](spidermap.py)
[![Live Playground](https://img.shields.io/badge/Live-GitHub%20Pages-2563eb.svg)](https://harzva.github.io/spidermap/)

**[Open Live Playground](https://harzva.github.io/spidermap/)** · **[9 Free Robot Skins](https://harzva.github.io/spidermap/#skins)** · **[Work-Off Boundary](https://harzva.github.io/spidermap/#play-mode)** · **[中文 README](README.md)**

![SpiderMap interactive 2D/3D knowledge graph with live Spark creatures](docs/screens/social-preview.png)

## Three Built-In Sanitized Datasets (`v0.4.0`)

Switch instantaneously in the top toolbar across both 2D and 3D modes:

| Dataset | Default | Scale & Structure | Sanitization & Epistemic Scope |
| :--- | :---: | :--- | :--- |
| **12-KB Knowledge Constellation** (`web/kb-constellation.js`) | **Default** | **332 nodes** (`agent-os-kb-spine` + 12 KB hubs + anonymized category clusters) · **16 links** (incl. **4 inter-KB links**: `experiment-kb → research-project-kb → paper-kb`, `sound-kb ↔ asset-kb` [123 overlap], `gov-ai-policy-kb ↔ bigscreen-kb` [75 dual-lens]) | **`12 KBs · 6,581 raw / 6,458 unique · metadata/protocol-only`**; zero private note titles/bodies, zero fabricated scores |
| **Expanded Real-Scan Topology** (`web/sanitized-sample.js`) | 1-click | **1,319 nodes across 8 anonymized zones** sampled from an expanded **46,046-dir / 20,531-checked / 21-root / 3,395-run** local scan (up from `45,347 / 20,243 / 5` roots in v0.3.1: `+699` dirs, `+288` checked, `+16` roots, `+80` colony signals) | Strict allowlist-only names (`Zone-A..H` + generic/synthetic aliases), zero private paths |
| **Lightweight Demo** (`web/demo-graph.js`) | 1-click | **87 nodes** across 5 fictional creative knowledge islands | Purely fictional sandbox |

## Pure Play by Default (Work Features OFF)

| Capability | Default | Notes |
| :--- | :---: | :--- |
| **2D / 3D Interactive Knowledge Graph** | **ON** | Loads the `12-KB` constellation by default with 1-click switching to the expanded desensitized topology (`1,319` nodes) and lightweight demo (`87` nodes), dashed inter-KB links, minimap, bookmarks, and playback |
| **9 Free Procedural Skins & Fitting Room** | **ON** | 5 draggable spring-physics spirits (**Inkling**, **Spark**, **Aurora Jelly**, **Eclipse**, **Blossom**) + 4 8-leg IK robots (**Glaze**, **Porcelain**, **Ink**, **Original**) |
| **Roam Mode (`▷ 巡游`)** | **ON** | Click the canvas or use WASD / arrow keys to wander across islands and touch nearby nodes |
| **Local JSON Preview** | **ON (manual)** | Renders user-picked `spider-folders` JSON in browser memory only; never uploads |
| **Disk Scanning (`scan <dir>`)** | **OFF** | Blocked by default (exit code `3`); requires explicit `--enable-work` |
| **Colony Mapping (`colony-init` / `colony-step`)** | **OFF** | Requires explicit `--enable-work` or `SPIDERMAP_ENABLE_WORK=1` |
| **FSEvents Sentinel / Background Daemons / Agent Workbench** | **OFF** | Not started, not installed, no write endpoints |

## 10-Second Local Launch

Requires only Python 3.9+ stdlib (zero third-party dependencies):

```sh
git clone https://github.com/Harzva/spidermap
cd spidermap

# Start local read-only Pure Play web playground
python3 -B spidermap.py play --open

# Verify work features are OFF by default
python3 -B spidermap.py status

# Generate fictional demo snapshot JSON (zero disk access)
python3 -B spidermap.py scan --demo
```

## Optional Work Mode (Opt-In Only)

If you explicitly want folder-only directory mapping (enumerates directory names only; never reads file contents, never follows symlinks, never crosses device boundaries), append `--enable-work`:

```sh
python3 -B spidermap.py scan "<authorized-dir>" --depth 2 --limit 60 --enable-work > spider.local.json
python3 -B spidermap.py colony-init --roots "<dirA>" "<dirB>" --state ./state --enable-work
python3 -B spidermap.py colony-step --state ./state --budget 6 --extra 1 --enable-work
python3 -B spidermap.py verify --state ./state
```

## Tests

```sh
python3 -B -m unittest discover -s tests -v
```

[MIT License](LICENSE) © 2026 Harzva
