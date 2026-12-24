# SpiderMap（小蜘蛛）

**只看文件夹、不读文件内容**的多盘目录知识地图与轨迹验真引擎。纯 Python 3.9+ 标准库实现，零第三方依赖，可独立运行，也可无缝接入 **[DotCrew](https://github.com/Harzva/dot-autoloop)** 场景库。

**[在线试用折叠树](https://harzva.github.io/dot-autoloop/scenes.html#spider) · [48 检查点实录](https://harzva.github.io/dot-autoloop/story.html#spider) · [DotCrew 总仓](https://github.com/Harzva/dot-autoloop) · [算法说明](ALGORITHM.md) · [数据结构](FOLDER-SCHEME.md)**

## 给 Agent 的提示词（直接复制发送）

把下面这段直接发给 **Dot**，或任意支持本机目录的 Agent（Codex / Claude Code / Antigravity 等），即可在本机克隆并完成离线演示验收：

```text
请在我已授权的本机环境安装并试用 SpiderMap（官方仓库：https://github.com/Harzva/spidermap）。

1. 确认存放位置：先核对目标目录；若我未指定，先问我放在哪里。若已有同名目录不要覆盖；否则克隆到 spidermap。
2. 先读规范：阅读 README.md、AGENTS.md 与 .agents/skills/spidermap/SKILL.md。仅在项目目录内操作，不装全局依赖、不扫描私人目录。
3. 离线验收：运行 python3 -B -m unittest discover -s tests 与 python3 -B spidermap.py scan --demo，确认全部通过。
4. 如实汇报并停在演示态：告诉我版本、测试结果和推荐的第一步命令，等我明确指定目标目录后再执行真实扫描。
```

## 为什么做 SpiderMap

盘里攒了几十个项目、几万个文件夹，直接让 Agent 扫全文又慢又费额度，还容易误读隐私文件。SpiderMap 遵循 **Folder-Only（只看目录）** 原则：

- **不读文件内容**：只使用目录枚举（`os.scandir`）与文件系统元数据（`lstat`），不打开普通文件，不记录文件名。
- **不跟链接、不跨盘**：启用 `O_NOFOLLOW`、`follow_symlinks=False` 与同设备号（`st_dev`）校验。
- **自动避开敏感目录**：内置 `directory_policy.py` 与敏感词过滤，跳过隐藏目录、会话记录、密钥与常见系统目录。
- **防蚁群塌缩的自适应探索**：`colony.py` 提供 `pick_guarded`，在保持原有优先级的同时为久未展开的老前沿预留附加探索槽位，避免只盯着热门目录打转。
- **离线轨迹验真**：`verify_folder_trail.py` 在不重扫源盘的前提下校验 `foldermap.json` 与 `folder-trail.jsonl` 的严格一致性与物理父子链。

## 快速上手

### 模式一：单目录快速快照（兼容 DotCrew `scenes.html#spider`）

```sh
# 1. 输出虚构样例（不访问你的任何目录）
python3 -B spidermap.py scan --demo

# 2. 扫描你已授权的普通目录，生成相对路径 JSON 快照
python3 -B spidermap.py scan "你的资料目录" --depth 2 --limit 60 > spider.local.json
```

生成的 `spider.local.json` 不包含绝对路径和文件内容，可直接导入 [DotCrew · Spider 折叠树页面](https://harzva.github.io/dot-autoloop/scenes.html#spider) 查看。

### 模式二：多目录分批建图 + 轨迹验真

```sh
# 1. 初始化状态（状态文件写入独立 ./state 目录，默认被 .gitignore 忽略）
python3 -B spidermap.py colony-init --roots "目录A" "目录B" --state ./state

# 2. 每轮有界展开一批目录（默认每盘 6 个主槽 + 1 个老前沿探索槽）
python3 -B spidermap.py colony-step --state ./state --budget 6 --extra 1

# 3. 离线验真物理父子链与 sidecar 轨迹一致性（不触碰源目录）
python3 -B spidermap.py verify --state ./state
```

每次 `colony-step` 会通过 `.scan.lock` 文件锁和原子写入更新 `foldermap.json`、`folder-trail.jsonl` 与 `FOLDERS.md`，并将 `first_layer_checked`、`budget_capped`、`permission_boundary`、`missing_or_unmounted` 分开统计。

## 仓库结构

```text
spidermap/
├── spidermap.py                  统一 CLI（scan / colony-init / colony-step / verify）
├── colony.py                     自适应前沿调度（含 pick_guarded 防塌缩策略）
├── directory_policy.py           会话/敏感目录排除与目录特征启发式标注
├── verify_folder_trail.py        离线轨迹与物理父子链验真器
├── FOLDER-SCHEME.md              目录卡片、边与轨迹字段说明
├── ALGORITHM.md                  调度与衰减奖励算法说明
├── docs/
│   ├── OPEN-SOURCE-ARCHITECTURE.md
│   └── KNOWLEDGE-GROWTH.md
├── .agents/skills/spidermap/     Agent 可直接加载的技能说明
└── tests/                        单元测试与脱敏守卫测试
```

## 与 DotCrew 的关系

SpiderMap 是 **[DotCrew（`Harzva/dot-autoloop`）](https://github.com/Harzva/dot-autoloop)** 生态中的独立开源插件仓库：

- 在 [DotCrew 48 条检查点实录](https://harzva.github.io/dot-autoloop/story.html#spider)中，目录卡从 **43,756 增至 45,343**，已查首层从 **19,247 增至 20,237**（本公开仓库仅包含纯净算法、CLI 与文档，不含任何私人目录数据或本地运行快照）。
- 若只想在 DotCrew 仓内零安装试用单文件快照，仓库 `plugins/spider/` 仍保留轻量版本。

## 运行测试

```sh
python3 -B -m unittest discover -s tests -v
```

## 许可

[MIT](LICENSE) © 2026 Harzva
