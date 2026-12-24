---
name: spidermap
description: Launch SpiderMap's calm 2D/3D knowledge-graph companion & export desensitized star-maps (zero deps, heavy lifting in CLI, scanning opt-in via --enable-work).
---

# SpiderMap Skill

SpiderMap v0.5.0 separates real directory mapping (on-demand CLI) from the calm desktop companion (lightweight 2D/3D web UI with zero background daemons or noisy panels).

## Default Safe Commands (Zero Surprise Disk Access)

1. **Check mode status** (verifies `work_features_enabled: false`):
   ```sh
   python3 -B spidermap.py status
   ```
2. **Launch local 2D/3D Knowledge Graph & 9-Robot Skin Market**:
   ```sh
   python3 -B spidermap.py play --open
   ```
3. **Export a strictly desensitized star-map from an existing scan (read-only, no `--enable-work`)**:
   ```sh
   python3 -B spidermap.py export-constellation --state ./state --out my-starmap.json
   python3 -B spidermap.py play --data my-starmap.json --open
   ```
4. **Fictional demo snapshot JSON**:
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
