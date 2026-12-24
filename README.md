# SpiderMap（小蜘蛛）

**12-KB 知识星图、2D / 3D 交互拓扑 & 9 款免费小机器人游乐场（v0.4.0）。**

默认以 **纯娱乐模式（Pure Play）** 运行——打开浏览器就能漫游 **12-KB Agent OS 知识星图**、**脱敏实扫版图（46,046 目录）** 与 **轻量演示**，带小蜘蛛自由巡游，在皮肤市场拖拽把玩 9 款原创矢量灵体与八足机器人。**所有本机目录扫描、后台监听、Agent 协同等「干活」功能默认全部关闭**，绝不私自碰你的磁盘。

[![License: MIT](https://img.shields.io/badge/License-MIT-191c1d.svg)](LICENSE)
[![Version: v0.4.0](https://img.shields.io/badge/Version-v0.4.0-2563eb.svg)](VERSION)
[![Mode: Pure Play Default](https://img.shields.io/badge/Mode-Pure%20Play%20Default-2563eb.svg)](https://harzva.github.io/spidermap/#play-mode)
[![Zero Dependencies](https://img.shields.io/badge/Zero%20Deps-HTML5%20%2B%20Python%203.9%2B-191c1d.svg)](spidermap.py)
[![Live Playground](https://img.shields.io/badge/Live-GitHub%20Pages-2563eb.svg)](https://harzva.github.io/spidermap/)

**[打开在线游乐场（GitHub Pages）](https://harzva.github.io/spidermap/)** · **[直达 9 款免费皮肤市场](https://harzva.github.io/spidermap/#skins)** · **[查看默认关闭清单](https://harzva.github.io/spidermap/#play-mode)** · **[下载离线 ZIP](https://github.com/Harzva/spidermap/archive/refs/heads/main.zip)** · **[English README](README.en.md)**

![SpiderMap 2D/3D 交互式知识图谱与星芒小机器人实时触点互动](docs/screens/social-preview.png)

---

## v0.4.0 新增：三大内置脱敏数据集（一键切换）

顶部工具栏内置三档零依赖纯前端数据集，2D/3D 视图均即时切换、全 9 款小机器人同步巡游：

| 数据集 | 默认 | 规模与来源 | 隐私与真实性口径 |
| :--- | :---: | :--- | :--- |
| **12-KB 知识星图** | **默认** | **332 节点**（`1` 个中枢 `agent-os-kb-spine` + `12` 个 KB 核心节点 + 匿名类别星簇）· **`16` 条结构/跨库连接**（含 `4` 条跨库关联：`experiment-kb → research-project-kb → paper-kb`、`sound-kb ↔ asset-kb` [123 去重重叠]、`gov-ai-policy-kb ↔ bigscreen-kb` [75 双视角]） | **`12 KBs · 6,581 raw / 6,458 unique · metadata/protocol-only`**；零私有笔记标题/正文，零虚构实验分数或投稿状态 |
| **脱敏实扫版图** | 一键切换 | **1,319 节点 · 8 大匿名功能区**（抽样自本地扩展后的 **`46,046` 目录 / `20,531` 已查首层 / `21` 个扩展根 / `3,395` 批次**；较 v0.3.1 的 `45,347 / 20,243 / 5 根` 新增 `+699` 目录、`+288` 已查、`+16` 根、`+80` 信号） | 严格正向白名单脱敏（`Zone-A..H` + `pkg/dir/kb-topic` 匿名编号），零路径、零用户名、零私有工程名 |
| **轻量演示** | 一键切换 | **87 节点** · 5 座虚构创意知识群岛 | 纯虚构示例，适合快速体验 2D/3D 与轨迹回放 |

> 👆 **100% 静态零后端、严格隐私脱敏**：`web/kb-constellation.js`（`40.7 KiB`）与 `web/sanitized-sample.js`（`40.6 KiB`）均通过原始 + Unicode + URL + HTML 双重解码扫描，零个人主目录绝对路径、零外置卷路径或文件内容。

---

## 9 款小机器人皮肤市场 & 深色 3D 巡游实图

| 9 款免费灵体 & 八足机器人试穿间（支持物理拖拽回弹） | 深色模式 3D WebGL 星图 + `▷ 巡游`（点击 / WASD 控蛛） |
| :---: | :---: |
| ![小机器人皮肤市场 9 款免费造型](docs/screens/skin-market.png) | ![深色模式 3D 知识图谱与星芒巡游](docs/screens/graph-dark-3d.png) |

---

## 默认纯娱乐，不让你「干活」：功能开关边界

SpiderMap v0.4.0 明确区分 **纯娱乐观赏体验** 与 **可选只读建图工具**；后者默认全部关闭，不主动启用就不会访问磁盘、不建后台、不写状态：

| 能力模块 | 默认状态 | 说明 |
| :--- | :---: | :--- |
| **2D / 3D 三档知识图谱（12-KB 知识星图 / 脱敏实扫版图 / 轻量演示）** | **默认开启** | 默认加载 `12-KB 知识星图`，顶部三段切换直达 `脱敏实扫版图` 与 `轻量演示`；支持 2D/3D WebGL 旋转、跨库虚线关联、小地图、足迹收藏与轨迹回放 |
| **9 款小机器人 & 灵体皮肤市场** | **默认开启** | 全程序化 Canvas 矢量绘制，灵体支持物理拖拽回弹，机器人支持 5 套角色装备 |
| **`▷ 巡游`（鼠标 / WASD 操控）** | **默认开启** | 在图谱上自由散步并探触邻近节点，纯前端视觉反馈，不写入任何任务或日志 |
| **本地 JSON 内存预览** | **默认开启（仅手动）** | 仅在你主动选择 JSON 文件时于浏览器内存渲染，零上传、零扫盘 |
| **本机目录扫描（`scan <dir>`）** | **默认关闭** | 未显式传入 `--enable-work` 时直接拒绝访问磁盘（退出码 `3`） |
| **多盘蚁群建图（`colony-init` / `colony-step`）** | **默认关闭** | 需显式 `--enable-work`（或 `SPIDERMAP_ENABLE_WORK=1`）才解锁 |
| **FSEvents 哨兵 / 后台守护 / Agent 协同工作台** | **默认关闭** | 不安装定时任务或常驻进程，不暴露写接口，不采集或上传任何本机信息 |

---

## 9 款原创免费小机器人 & 灵体

全部由 `web/swarm-motion.js` 纯原生矢量算法实时绘制，零外部图片包、零远程商店请求：

| 分类 | 造型 | 互动玩法 |
| :--- | :--- | :--- |
| **灵体（5 款）** | **小墨** | 纯黑六触手物理弹簧，拖拉任意触手松手回弹；支持 `30%–100%` 中心圆滑杆调节 |
| | **星芒** | 四角渐变弹性星体，按住大角拉长/侧弯/回弹；内置 **5 套配色**（四色/海湾/晚霞/极光/冰川）与 **4–8 根小触须**，支持图谱邻近节点触点动效 |
| | **极光水母** | 八缕流光触丝随半透明伞盖轻柔舒展呼吸 |
| | **日蚀环** | 金色日冕与公转星光环绕安静暗面，拖动轻摆 |
| | **樱花** | 双层五瓣动态樱花与暖光花心 |
| **八足机器人（4 款）** | **糖果釉面** / **陶瓷白壳** / **经典描线** / **原版机器人** | 真实八足逆运动学交替步态（`SpiderRig`），可在皮肤市场切换 **5 套角色装备**（指南针背包、旋转雷达、安全帽、精装书+眼镜、迷你终端） |

---

## 10 秒本地启动（纯娱乐模式）

无需 `npm install`、无需任何第三方 Python 包（仅需 Python 3.9+ 标准库）：

```sh
# 1. 克隆仓库
git clone https://github.com/Harzva/spidermap
cd spidermap

# 2. 启动本地纯娱乐 Web 端（仅环回只读静态服务，零扫盘、零干活）
python3 -B spidermap.py play --open

# 3. 查看当前模式状态（确认 work_features_enabled = false）
python3 -B spidermap.py status

# 4. 输出一份纯虚构示例 JSON（可直接在网页侧栏「导入 JSON」试玩）
python3 -B spidermap.py scan --demo
```

---

## 给 Agent 的提示词（直接复制发送，默认不扫盘）

把下面这段直接发给 **Dot**、Codex、Claude Code 或 Antigravity，即可在本地装好并停在纯娱乐模式：

```text
请在我已授权的本机环境安装并试用 SpiderMap（官方仓库：https://github.com/Harzva/spidermap）。

1. 确认存放位置：先核对目标目录；若我未指定，先问我放在哪里。若已有同名目录不要覆盖；否则克隆到 spidermap。
2. 先读规范：阅读 README.md、AGENTS.md 与 .agents/skills/spidermap/SKILL.md。保持默认纯娱乐模式（不传 --enable-work，不扫描任何真实目录，不装全局依赖，不建后台任务）。
3. 离线验收：运行 python3 -B -m unittest discover -s tests、python3 -B spidermap.py status 与 python3 -B spidermap.py scan --demo，确认 work_features_enabled 为 false 且测试全通过。
4. 如实汇报并停在纯娱乐态：告诉我版本、测试结果，并提示我可以运行 python3 -B spidermap.py play --open 打开本地 2D/3D 12-KB 知识星图与 9 款小机器人游乐场。
```

---

## 可选工作模式（默认关闭）

如果你**明确希望**把 SpiderMap 用作「只看文件夹名、不读文件内容」的目录建图引擎，可在命令行显式追加 `--enable-work`（或设置环境变量 `SPIDERMAP_ENABLE_WORK=1`）解锁；不加该参数时所有扫盘命令均保持关闭：

```sh
# 显式解锁：单目录相对路径只读快照（兼容本页「导入 JSON」）
python3 -B spidermap.py scan "你的已授权目录" --depth 2 --limit 60 --enable-work > spider.local.json

# 显式解锁：多目录分批防塌缩建图 + 离线轨迹验真
python3 -B spidermap.py colony-init --roots "目录A" "目录B" --state ./state --enable-work
python3 -B spidermap.py colony-step --state ./state --budget 6 --extra 1 --enable-work
python3 -B spidermap.py verify --state ./state
```

更多只读建图原理见：[算法说明](ALGORITHM.md) · [数据结构](FOLDER-SCHEME.md) · [架构选择](docs/OPEN-SOURCE-ARCHITECTURE.md) · [知识自生长边界](docs/KNOWLEDGE-GROWTH.md) · [DotCrew 总仓](https://github.com/Harzva/dot-autoloop)。

---

## 仓库结构

```text
spidermap/
├── index.html                    GitHub Pages 与本地纯娱乐 Web 端入口（v0.4.0）
├── web/
│   ├── play-app.js               2D/3D 图谱游乐场、三档数据集切换、巡游操控、皮肤市场 SPA
│   ├── play-style.css            Codex 灰浅色 + 高对比深色双主题样式
│   ├── swarm-motion.js           9 款原创灵体/八足机器人渲染与弹簧物理引擎
│   ├── model.js                  确定性图谱投影与空间裁剪索引
│   ├── gpu.js                    WebGL 光栅加速（自动回退 Canvas 2D）
│   ├── action-map.js             小机器人停靠排布与星芒触点算法
│   ├── kb-constellation.js       12-KB Agent OS 知识星图（332 节点，6,581 raw / 6,458 unique）
│   ├── sanitized-sample.js       扩盘脱敏实扫拓扑（1,319 节点，抽样自 46,046 目录 / 21 根）
│   ├── demo-graph.js             5 座虚构创意知识群岛（87 节点）+ 本地 JSON 内存转换器
│   └── mascots.svg               原版 5 角色小蜘蛛矢量精灵图
├── spidermap.py                  零依赖 CLI（默认 play / status；扫盘命令需 --enable-work）
├── colony.py                     可选工作模式：自适应防塌缩前沿调度
├── directory_policy.py           可选工作模式：会话/敏感目录排除策略
├── verify_folder_trail.py        离线物理父子链与轨迹验真器
├── docs/screens/                 真实实机验收截图
├── .agents/skills/spidermap/     Agent 可直接加载的纯娱乐优先技能规范
└── tests/                        单元测试、默认关闭守卫与双数据集脱敏检查
```

## 运行测试

```sh
python3 -B -m unittest discover -s tests -v
```

## 许可

[MIT](LICENSE) © 2026 Harzva
