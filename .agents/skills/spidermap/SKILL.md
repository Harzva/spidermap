---
name: spidermap
description: Build and verify folder-only directory knowledge maps using SpiderMap (Python stdlib, zero dependencies). Use when mapping large folders across drives without reading file contents, exporting snapshots compatible with DotCrew scenes.html#spider, or resuming guarded directory expansion batches.
---

# SpiderMap Skill

Use `spidermap.py` (Python 3.9+ stdlib only) to map authorized directories safely:

1. **Demo / dry-run**:
   ```sh
   python3 -B spidermap.py scan --demo
   ```
2. **Single-folder snapshot** (compatible with DotCrew `scenes.html#spider` JSON import):
   ```sh
   python3 -B spidermap.py scan "<authorized-dir>" --depth 2 --limit 60 > spider.local.json
   ```
3. **Guarded multi-root expansion + verification**:
   ```sh
   python3 -B spidermap.py colony-init --roots "<dir1>" "<dir2>" --state ./state
   python3 -B spidermap.py colony-step --state ./state --budget 6 --extra 1
   python3 -B spidermap.py verify --state ./state
   ```

## Guardrails

- Never open regular files, record filenames, follow symlinks, or cross device boundaries.
- Never commit generated state files (`state/`, `foldermap.json`, `folder-trail.jsonl`, `*.local.json`).
- If `verify` fails, stop immediately and report the exact `TrailIssue` reason without rewriting history.
- Keep `permission_boundary`, `budget_capped`, and `missing_or_unmounted` distinct from `first_layer_checked`.
