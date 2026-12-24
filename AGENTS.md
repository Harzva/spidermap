# AGENTS.md

Rules for AI agents working with **SpiderMap**:

1. **Folder-only boundary**: Only inspect directory names and filesystem metadata (`lstat`, `scandir`). Never read file contents, never record regular filenames, never follow symlinks, and never cross device boundaries (`st_dev`).
2. **Respect exclusions**: Always keep `directory_policy.excluded()` and hidden/sensitive directory filtering enabled.
3. **Never commit scan state**: `foldermap.json`, `folder-trail.jsonl`, `FOLDERS.md`, `.scan.lock`, `*.local.json`, and `state/` may contain private folder names and must stay out of Git.
4. **Verify before and after mutations**: Run `python3 -B spidermap.py verify --state <state_dir>` (or `verify_folder_trail.validate`) on any state directory before and after expansion batches.
5. **Honest reporting**: Report `first_layer_checked`, `discovered_only`, `permission_boundary`, `budget_capped`, and `missing_or_unmounted` separately. Discovering a folder name does not mean its contents were inspected or are empty.
