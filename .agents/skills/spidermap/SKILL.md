---
name: spidermap
description: Launch SpiderMap's pure-play 2D/3D interactive knowledge graph and 9 free procedural robot skins (zero dependencies, work/scanning disabled by default). Only enables folder-only directory mapping when the user explicitly opts in with --enable-work.
---

# SpiderMap Skill

SpiderMap v0.3.0 runs in **Pure Play mode by default** — all disk-scanning and background work capabilities are disabled unless the user explicitly requests them.

## Default Pure-Play Commands (Safe, Zero Disk Access)

1. **Check mode status** (verifies `work_features_enabled: false`):
   ```sh
   python3 -B spidermap.py status
   ```
2. **Launch local 2D/3D Knowledge Graph & 9-Robot Skin Market**:
   ```sh
   python3 -B spidermap.py play --open
   ```
3. **Fictional demo snapshot JSON**:
   ```sh
   python3 -B spidermap.py scan --demo
   ```

## Opt-In Work Mode (ONLY when explicitly requested by user)

Do **NOT** run these commands unless the user explicitly asks to map an authorized directory:

```sh
python3 -B spidermap.py scan "<authorized-dir>" --depth 2 --limit 60 --enable-work > spider.local.json
python3 -B spidermap.py colony-init --roots "<dir1>" "<dir2>" --state ./state --enable-work
python3 -B spidermap.py colony-step --state ./state --budget 6 --extra 1 --enable-work
python3 -B spidermap.py verify --state ./state
```

## Guardrails

- Keep work mode OFF by default; never pass `--enable-work` unprompted.
- Never install background daemons, LaunchAgents, or file watchers.
- Never commit generated state files (`state/`, `foldermap.json`, `folder-trail.jsonl`, `*.local.json`).
