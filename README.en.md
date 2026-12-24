# SpiderMap

**Interactive 2D/3D 12-KB Knowledge Constellation, Desensitized Directory Topology & 9 Free Procedural Little Robots (`v0.5.0`) — Heavy Lifting in the CLI, Calm Companion on Your Screen.**

SpiderMap builds real directory maps and knowledge constellations through its zero-dependency Python CLI. The desktop companion / web view intentionally stays light and distraction-free — zero background daemons, zero surprise disk access, zero noisy control panels. Explore the **12-KB Agent OS knowledge constellation** and an **expanded desensitized 46,046-directory topology sample** right in your browser, or turn your own scan / KB registry into the exact same orbital 2D/3D star-map in **3 commands**.

[![License: MIT](https://img.shields.io/badge/License-MIT-191c1d.svg)](LICENSE)
[![Version: v0.5.0](https://img.shields.io/badge/Version-v0.5.0-2563eb.svg)](VERSION)
[![Mode: Light Companion](https://img.shields.io/badge/Mode-Light%20Companion-2563eb.svg)](https://harzva.github.io/spidermap/#play-mode)
[![Zero Dependencies](https://img.shields.io/badge/Zero%20Deps-HTML5%20%2B%20Python%203.9%2B-191c1d.svg)](spidermap.py)
[![Live Playground](https://img.shields.io/badge/Live-GitHub%20Pages-2563eb.svg)](https://harzva.github.io/spidermap/)

**[Open Live Star-Map](https://harzva.github.io/spidermap/)** · **[9 Free Robot Skins](https://harzva.github.io/spidermap/#skins)** · **[On-Demand Boundary](https://harzva.github.io/spidermap/#play-mode)** · **[中文 README](README.md)**

![SpiderMap interactive 2D/3D knowledge graph with live Spark creatures](docs/screens/social-preview.png)

## 3-Command End-User Constellation Pipeline (`v0.5.0`)

Zero third-party dependencies. Supports `spidermap.foldermap.v1`, `spider-folder-discovery-v0`, and `--kb-registry` JSON:

```sh
# 1. Optional read-only scan (OFF by default; requires --enable-work; folder names only)
python3 -B spidermap.py colony-init --roots "<dirA>" --state ./my-map --enable-work
python3 -B spidermap.py colony-step --state ./my-map --budget 12 --extra 2 --enable-work

# 2. Export a strictly desensitized orbital constellation (read-only, NO --enable-work needed)
python3 -B spidermap.py export-constellation --state ./my-map --out my-starmap.json
#    Or publish directly to your GitHub Pages fork from a KB registry:
python3 -B spidermap.py export-constellation --kb-registry ./kb-registry.json --out web/kb-constellation.js --global-name SpiderKBConstellation

# 3. Launch locally (or drop my-starmap.json into the live site via "导入 JSON")
python3 -B spidermap.py play --data my-starmap.json --open
```

- **`--mode sanitize` (default)**: strict allowlist-only names (`dir-NNN`, `pkg-NNN`, `kb-topic-NNN`, ≤8 `Zone-A..H`) with a built-in fail-closed privacy audit (raw + decoded; exits `4` on any hit).
- **`--mode local`**: personal loopback viewing only; keeps short basenames while still stripping OS absolute prefixes.
- **Browser Import & Export**: `导入 JSON` accepts `export-constellation` JSON, raw `foldermap.json`, and `scan --demo` JSON; `导出脱敏图` downloads a strictly sanitized JSON snapshot straight from the browser.

## Three Built-In Sanitized Datasets

| Dataset | Default | Scale & Structure | Sanitization & Epistemic Scope |
| :--- | :---: | :--- | :--- |
| **12-KB Knowledge Constellation** (`web/kb-constellation.js`) | **Default** | **332 nodes** (`agent-os-kb-spine` + 12 KB hubs + anonymized category clusters) · **16 links** (incl. **4 inter-KB links**: `experiment-kb → research-project-kb → paper-kb`, `sound-kb ↔ asset-kb` [123 overlap], `gov-ai-policy-kb ↔ bigscreen-kb` [75 dual-lens]) | **`12 KBs · 6,581 raw / 6,458 unique · metadata/protocol-only`**; zero private note titles/bodies, zero fabricated scores |
| **Expanded Real-Scan Topology** (`web/sanitized-sample.js`) | 1-click | **1,319 nodes across 8 anonymized zones** sampled from an expanded **46,046-dir / 20,531-checked / 21-root / 3,395-run** local scan (up from `45,347 / 20,243 / 5` roots in v0.3.1: `+699` dirs, `+288` checked, `+16` roots, `+80` colony signals) | Strict allowlist-only names (`Zone-A..H` + generic/synthetic aliases), zero private paths |
| **Lightweight Demo** (`web/demo-graph.js`) | 1-click | **87 nodes** across 5 fictional creative knowledge islands | Purely fictional sandbox |

## Light Companion, On-Demand Scanning

SpiderMap separates real directory mapping (on-demand CLI) from the calm desktop companion (static 2D/3D UI):

| Capability | Default | Notes |
| :--- | :---: | :--- |
| **2D / 3D Interactive Knowledge Graph + `play --data`** | **ON** | Loads `12-KB` constellation by default (auto-loads single-file read-only snapshot when started with `play --data`), dashed inter-KB links, minimap, bookmarks, and playback |
| **Read-Only `export-constellation` & Browser Sanitized Export** | **ON** | No `--enable-work` needed; fail-closed privacy check enabled by default |
| **9 Free Procedural Skins & Fitting Room** | **ON** | 5 draggable spring-physics spirits (**Inkling**, **Spark**, **Aurora Jelly**, **Eclipse**, **Blossom**) + 4 8-leg IK robots (**Glaze**, **Porcelain**, **Ink**, **Original**) |
| **Roam Mode (`▷ 巡游`)** | **ON** | Click the canvas or use WASD / arrow keys to wander across islands and touch nearby nodes |
| **Local JSON Preview** | **ON (manual)** | Supports `export-constellation`, raw `foldermap.json`, and `spider-folders` JSON in browser memory only |
| **Disk Scanning (`scan <dir>`)** | **OFF** | Blocked by default (exit code `3`); requires explicit `--enable-work` |
| **Colony Mapping (`colony-init` / `colony-step`)** | **OFF** | Requires explicit `--enable-work` or `SPIDERMAP_ENABLE_WORK=1` |
| **FSEvents Sentinel / Background Daemons / Agent Workbench** | **OFF** | Not started, not installed, no write endpoints |

## Tests

```sh
python3 -B -m unittest discover -s tests -v
```

[MIT License](LICENSE) © 2026 Harzva
