# 开源借鉴：发现、结构、检索、自生长

| 方面 | 可借鉴的原项目 | 小蜘蛛采纳 | 不直接照搬 |
|---|---|---|---|
| 首次发现 | [sharkdp/fd](https://github.com/sharkdp/fd)：目录遍历、忽略规则、类型过滤 | 按授权根、盘、深度和预算裁切，优先剪枝，基本元数据分页取回 | `.gitignore` 是噪声过滤而非授权；不跟软链，不把所有盘同时跑满 |
| 持续发现 | [Watchman 的 clockspec 和 since 查询](https://facebook.github.io/watchman/docs/file-query)、[Syncthing 扫描](https://docs.syncthing.net/users/syncing)、[Apple FSEvents](https://developer.apple.com/library/archive/documentation/Darwin/Conceptual/FSEvents_ProgGuide/UsingtheFSEventsFramework/UsingtheFSEventsFramework.html) | 游标 + 合并脏目录 + 只补受影响的分支；事件丢失、新实例或无可靠事件源时做授权范围内分片校对。目录在 NAS 不默认能实时收到 Mac FSEvents | 不把 events 当完整事实日志，不装守护进程，不按任意路径监控，也不复制 Syncthing 的跨端同步 |
| 知识结构 | [Dendron 的层级、Schema 与 backlinks](https://github.com/dendronhq/dendron)、[Logseq 的页/块与类型属性](https://github.com/logseq/docs/blob/master/db-version.md)、[W3C PROV-O](https://www.w3.org/TR/prov-o/) | 用目录树导航，另设知识图；稳定 ID、类型、证据和命名模板，来源和处理动作能追溯；现有平面 notes 不强行迁移 | 目录层级不是语义关系；Markdown 可用来展示和导出，不等于正式协议；不为 v0.1 引入 RDF 引擎 |
| 本地检索 | [SQLite 查询规划](https://www.sqlite.org/queryplanner.html)、[FTS5](https://www.sqlite.org/fts5.html) | 本地 SQLite 投影，`parent_id/name_key` 查子目录，`root_id/seq` 查增量；边按起点/类型索引、限制层数。对已获批且收录的知识条目才建全文索引、验证分词 | 现阶段不建文件全文、向量库、全图常驻内存；不在 NAS 上放 SQLite WAL 数据库 |
| 持续长知识 | [OpenRefine 的半自动对账](https://openrefine.org/docs/manual/reconciling) + [Dendron 反向链接](https://github.com/dendronhq/dendron) + PROV-O 派生链 | 只对变化做增量候选、匹配实体、复核、带原证据记版本；原资料修改/删除/撤权会触发失效检查 | 这些项目是可重组的机制，不是自动生成真知识的证明；不自动合并同名实体、覆盖旧知识或发布 |

## 文件增量：读取“变化”，不是把全盘装入内存

现在可以回答目录图“哪一组新增了子目录”；不能回答“有哪些新文件”，因为明确还没建文件基线。未来某个文件夹获批后：
1. 读取一次授权目录的**元数据基线**，流式枚举，按小批写 SQLite。初始信息标“首次看见”，不是历史上的创建时间。
2. 事件通常只用作提示：将反复提到的路径归并成有上限的脏目录队列，回读这个目录的一层元数据，计算 added / removed / modified。观察不到不等于删了；重命名没有稳定身份或证据时记为两条观察，不强猜成一条移动。
3. 每次用同一事务提交去重后的变化、目录差异和该根的新游标，再回执。重启可重放，不重复产生同一事实。收到 fresh instance、丢事件、卷离线或重挂载、权限/根路径变化时，区分过期、未知和真正删除。NAS 只有受授权、可靠的远端通知才做实时；否则定时有界比快照。
4. 查询“最近某目录增了什么”，走已建的 folder_id + 变更序号索引、限量分页，不再扫文件。CPU/内存花在小批变更和分页，不会缓存所有文件内容；内存仍和队列、缓存、单个巨大目录上限有关，不能保证为零。

## 版本路线
- v0.1：目录图、证据、真实轨迹、低并发和续跑，已用。
- v0.2（候选）：本地 SQLite 单写者、批处理、有界队列及条目游标，只投影目录和边；JSONL 用作导出或可重建轨迹，不每批把全图重写。把 rename、删除、断流、离线、恢复、权限变化放进验收。
- v0.3（另行授权）：对少数目录做文件元数据变化试点，开关按根独立。性能先测增量重扫 P50/P95、峰值 RSS 和索引磁盘占用；查询测本地冷/热 P95、中文关键词效果、重建耗时、耗电与 NAS 对照。
- v0.4（实现后再定）：知识条目版本、证据和冲突闭环；稳定后再定开放协议，保留版本化 JSONL、Markdown 链接及可选的 PROV-O 映射。
