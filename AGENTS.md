# AGENTS.md

Rules for AI agents working with **SpiderMap**:

1. **Light companion by default (scanning on demand)**: SpiderMap's CLI handles real folder mapping and constellation exports on demand, while the desktop companion / web view (`index.html` / `spidermap.py play`) intentionally stays light and quiet (`play-only` default, zero background daemons or surprise disk access). Never pass `--enable-work` or set `SPIDERMAP_ENABLE_WORK=1` unless the user explicitly asks to scan an authorized local directory.
2. **No background daemons or sentinel loops**: Do not install LaunchAgents, cron jobs, filesystem watchers, or background scanning loops.
3. **Folder-only boundary (only when user explicitly opts in)**: If the user explicitly requests work mode (`--enable-work`), only inspect directory names and filesystem metadata (`lstat`, `scandir`). Never read file contents, never record regular filenames, never follow symlinks, and never cross device boundaries (`st_dev`).
4. **Never commit private scan state**: `foldermap.json`, `folder-trail.jsonl`, `FOLDERS.md`, `.scan.lock`, `*.local.json`, `state/`, and `observatory/` must stay out of Git.
5. **Verify before reporting**: Run `python3 -B -m unittest discover -s tests -v` to confirm `work_features_enabled` defaults to `false`, work commands are blocked without `--enable-work`, and zero private paths exist in the repository.
