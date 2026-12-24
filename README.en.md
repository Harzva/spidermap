# SpiderMap

**Interactive 2D/3D Knowledge Graph & 9 Free Procedural Little Robots Playground — Pure Play by Default.**

Open the static web playground right in your browser to explore a 2D/3D constellation graph, guide roaming little robots with your mouse or WASD keys, and drag-and-bounce 9 original procedural vector skins. **All disk-scanning, background watching, and agent work capabilities are DISABLED by default** — zero telemetry, zero background daemons, zero surprise filesystem access.

[![License: MIT](https://img.shields.io/badge/License-MIT-191c1d.svg)](LICENSE)
[![Mode: Pure Play Default](https://img.shields.io/badge/Mode-Pure%20Play%20Default-2563eb.svg)](https://harzva.github.io/spidermap/#play-mode)
[![Zero Dependencies](https://img.shields.io/badge/Zero%20Deps-HTML5%20%2B%20Python%203.9%2B-191c1d.svg)](spidermap.py)
[![Live Playground](https://img.shields.io/badge/Live-GitHub%20Pages-2563eb.svg)](https://harzva.github.io/spidermap/)

**[Open Live Playground](https://harzva.github.io/spidermap/)** · **[9 Free Robot Skins](https://harzva.github.io/spidermap/#skins)** · **[Work-Off Boundary](https://harzva.github.io/spidermap/#play-mode)** · **[中文 README](README.md)**

![SpiderMap interactive 2D/3D knowledge graph with live Spark creatures](docs/screens/social-preview.png)

## Pure Play by Default (Work Features OFF)

| Capability | Default | Notes |
| :--- | :---: | :--- |
| **2D / 3D Interactive Knowledge Graph** | **ON** | Defaults to a **1,096-node strictly desensitized topology** sampled from a real 45,347-directory 5-disk scan (allowlist-only generic names + anonymous aliases, zero private paths), plus a 1-click toggle to the 87-node Creative Islands demo |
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
