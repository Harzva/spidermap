/* Purely fictional creative knowledge islands for Play Mode (zero private paths). */
(function(root){
  'use strict';

  const ISLANDS = [
    {
      name: '星际工坊',
      area: '星际工坊',
      role: 'project',
      worker: '小墨 · 01',
      branches: [
        { name: '光学棱镜', role: 'source_code', children: [
          { name: '折射曲线', role: 'source_code', coverage: 'first_layer_checked' },
          { name: '极光分光', role: 'knowledge_candidate', coverage: 'first_layer_checked' },
          { name: '色散实验', role: 'documentation', coverage: 'first_layer_checked' },
          { name: '玻璃标本', role: 'unclassified', coverage: 'discovered_not_entered' }
        ]},
        { name: '齿轮乐盒', role: 'project_or_workspace_candidate', children: [
          { name: '发条节拍', role: 'source_code', coverage: 'first_layer_checked' },
          { name: '音梳音阶', role: 'knowledge_candidate', coverage: 'first_layer_checked' },
          { name: '黄铜共鸣', role: 'documentation', coverage: 'discovered_not_entered' }
        ]},
        { name: '星图投影', role: 'knowledge_candidate', children: [
          { name: '双层坐标', role: 'source_code', coverage: 'first_layer_checked' },
          { name: '三维轨道', role: 'source_code', coverage: 'first_layer_checked' },
          { name: '黄金螺线', role: 'knowledge_candidate', coverage: 'first_layer_checked' },
          { name: '视口裁剪', role: 'documentation', coverage: 'first_layer_checked' }
        ]},
        { name: '微小行星仪', role: 'project_or_workspace_candidate', children: [
          { name: '日蚀周期', role: 'knowledge_candidate', coverage: 'first_layer_checked' },
          { name: '星环倾角', role: 'source_code', coverage: 'first_layer_checked' },
          { name: '微光尘埃', role: 'unclassified', coverage: 'discovered_not_entered' }
        ]},
        { name: '力学草图', role: 'documentation', children: [
          { name: '阻尼弹簧', role: 'knowledge_candidate', coverage: 'first_layer_checked' },
          { name: '弹性形变', role: 'source_code', coverage: 'first_layer_checked' },
          { name: '软体触须', role: 'source_code', coverage: 'first_layer_checked' }
        ]}
      ]
    },
    {
      name: '奇想图鉴',
      area: '奇想图鉴',
      role: 'knowledge_candidate',
      worker: '星芒 · 02',
      branches: [
        { name: '灵体档案', role: 'knowledge_candidate', children: [
          { name: '小墨 · 六触手', role: 'knowledge_candidate', coverage: 'first_layer_checked' },
          { name: '星芒 · 四角星', role: 'knowledge_candidate', coverage: 'first_layer_checked' },
          { name: '极光水母', role: 'knowledge_candidate', coverage: 'first_layer_checked' },
          { name: '日蚀环', role: 'knowledge_candidate', coverage: 'first_layer_checked' },
          { name: '双层樱花', role: 'knowledge_candidate', coverage: 'first_layer_checked' }
        ]},
        { name: '机械伙伴', role: 'project_or_workspace_candidate', children: [
          { name: '糖果釉面', role: 'documentation', coverage: 'first_layer_checked' },
          { name: '陶瓷白壳', role: 'documentation', coverage: 'first_layer_checked' },
          { name: '经典描线', role: 'documentation', coverage: 'first_layer_checked' },
          { name: '原版立绘', role: 'documentation', coverage: 'first_layer_checked' }
        ]},
        { name: '八足步态', role: 'source_code', children: [
          { name: '交替支撑', role: 'source_code', coverage: 'first_layer_checked' },
          { name: '逆运动学', role: 'knowledge_candidate', coverage: 'first_layer_checked' },
          { name: '转向预测', role: 'source_code', coverage: 'discovered_not_entered' }
        ]},
        { name: '角色装备', role: 'documentation', children: [
          { name: '指南针背包', role: 'unclassified', coverage: 'first_layer_checked' },
          { name: '旋转雷达', role: 'unclassified', coverage: 'first_layer_checked' },
          { name: '安全帽与扳手', role: 'unclassified', coverage: 'first_layer_checked' },
          { name: '圆框眼镜与精装书', role: 'knowledge_candidate', coverage: 'first_layer_checked' }
        ]}
      ]
    },
    {
      name: '灵感花园',
      area: '灵感花园',
      role: 'documentation',
      worker: '极光 · 03',
      branches: [
        { name: '色彩标本', role: 'knowledge_candidate', children: [
          { name: '四色经典', role: 'documentation', coverage: 'first_layer_checked' },
          { name: '海湾晴蓝', role: 'documentation', coverage: 'first_layer_checked' },
          { name: '晚霞绯紫', role: 'documentation', coverage: 'first_layer_checked' },
          { name: '冰川微光', role: 'documentation', coverage: 'first_layer_checked' }
        ]},
        { name: '声景采样', role: 'unclassified', children: [
          { name: '雨滴玻璃', role: 'unclassified', coverage: 'first_layer_checked' },
          { name: '木琴叮咚', role: 'unclassified', coverage: 'discovered_not_entered' },
          { name: '纸页翻动', role: 'documentation', coverage: 'first_layer_checked' }
        ]},
        { name: '折纸几何', role: 'source_code', children: [
          { name: '多面展开', role: 'knowledge_candidate', coverage: 'first_layer_checked' },
          { name: '对称折痕', role: 'source_code', coverage: 'first_layer_checked' },
          { name: '镂空灯影', role: 'unclassified', coverage: 'discovered_not_entered' }
        ]},
        { name: '手绘草稿', role: 'documentation', children: [
          { name: '墨水笔触', role: 'documentation', coverage: 'first_layer_checked' },
          { name: '留白节奏', role: 'knowledge_candidate', coverage: 'first_layer_checked' }
        ]}
      ]
    },
    {
      name: '故事群岛',
      area: '故事群岛',
      role: 'knowledge_candidate',
      worker: '樱花 · 04',
      branches: [
        { name: '纸船航海志', role: 'documentation', children: [
          { name: '灯塔日记', role: 'knowledge_candidate', coverage: 'first_layer_checked' },
          { name: '洋流地图', role: 'documentation', coverage: 'first_layer_checked' },
          { name: '云端邮局', role: 'unclassified', coverage: 'discovered_not_entered' }
        ]},
        { name: '微缩剧场', role: 'project_or_workspace_candidate', children: [
          { name: '幕布切换', role: 'source_code', coverage: 'first_layer_checked' },
          { name: '聚光灯轨', role: 'source_code', coverage: 'first_layer_checked' },
          { name: '角色台词', role: 'documentation', coverage: 'discovered_not_entered' }
        ]},
        { name: '时间胶囊', role: 'knowledge_candidate', children: [
          { name: '四季邮票', role: 'unclassified', coverage: 'first_layer_checked' },
          { name: '旧胶片盒', role: 'unclassified', coverage: 'first_layer_checked' },
          { name: '手写书签', role: 'knowledge_candidate', coverage: 'first_layer_checked' }
        ]}
      ]
    },
    {
      name: '像素游乐场',
      area: '像素游乐场',
      role: 'project',
      worker: '日蚀 · 05',
      branches: [
        { name: '自由巡游', role: 'source_code', children: [
          { name: '键盘方向控制', role: 'source_code', coverage: 'first_layer_checked' },
          { name: '鼠标点击牵引', role: 'source_code', coverage: 'first_layer_checked' },
          { name: '邻近节点探触', role: 'knowledge_candidate', coverage: 'first_layer_checked' }
        ]},
        { name: '轨迹剧场', role: 'project_or_workspace_candidate', children: [
          { name: '信息素淡出', role: 'source_code', coverage: 'first_layer_checked' },
          { name: '倍速回放', role: 'source_code', coverage: 'first_layer_checked' },
          { name: '镜头平缓跟随', role: 'documentation', coverage: 'first_layer_checked' }
        ]},
        { name: '纯娱乐边界', role: 'documentation', children: [
          { name: '零盘符访问', role: 'documentation', coverage: 'first_layer_checked' },
          { name: '无后台驻留', role: 'documentation', coverage: 'first_layer_checked' },
          { name: '工作模式默认关闭', role: 'knowledge_candidate', coverage: 'first_layer_checked' }
        ]}
      ]
    }
  ];

  function createDemoSnapshot(){
    const dirs = {};
    const edges = {};
    const trail = [];
    const runs = [];
    const baseTime = Date.parse('2026-12-24T04:00:00.000Z');
    let seq = 0;

    for (let r = 1; r <= 5; r++) {
      runs.push({
        id: 'play-batch-' + r,
        started_at: new Date(baseTime + (r - 1) * 3600_000).toISOString(),
        mode: 'fictional_play_seed'
      });
    }

    function addNode({ id, folder, path, area, role, coverage, parentId, worker, batch, evidence }) {
      seq += 1;
      const relation = parentId ? 'contains_folder' : 'seed_folder';
      const time = new Date(baseTime + seq * 42_000).toISOString();
      const run = 'play-batch-' + Math.min(5, Math.max(1, batch));
      dirs[id] = {
        id,
        folder,
        path,
        area,
        role,
        coverage,
        parent_id: parentId,
        evidence
      };
      const edge = { from: parentId, to: id, relation, evidence };
      edges[id] = edge;
      trail.push({ seq, from: parentId, to: id, relation, worker, time, run, evidence });
    }

    // 1. Seed all 5 island roots first
    const rootIds = [];
    ISLANDS.forEach((island, i) => {
      const id = 'island-' + (i + 1);
      rootIds.push(id);
      addNode({
        id,
        folder: island.name,
        path: 'demo://' + island.name,
        area: island.area,
        role: island.role,
        coverage: 'first_layer_checked',
        parentId: null,
        worker: island.worker,
        batch: 1,
        evidence: 'fictional_demo_island'
      });
    });

    // 2. Interleave branch discoveries so replay feels lively across all 5 robots
    const maxBranches = Math.max(...ISLANDS.map(x => x.branches.length));
    const branchQueue = [];
    for (let b = 0; b < maxBranches; b++) {
      ISLANDS.forEach((island, i) => {
        const br = island.branches[b];
        if (!br) return;
        const id = 'br-' + (i + 1) + '-' + (b + 1);
        addNode({
          id,
          folder: br.name,
          path: 'demo://' + island.name + '/' + br.name,
          area: island.area,
          role: br.role,
          coverage: 'first_layer_checked',
          parentId: rootIds[i],
          worker: island.worker,
          batch: b < 2 ? 2 : 3,
          evidence: 'fictional_demo_branch'
        });
        branchQueue.push({ island, branch: br, parentId: id, prefix: id });
      });
    }

    // 3. Interleave leaf discoveries
    const maxLeaves = Math.max(...branchQueue.map(x => x.branch.children.length));
    for (let c = 0; c < maxLeaves; c++) {
      branchQueue.forEach((item, idx) => {
        const leaf = item.branch.children[c];
        if (!leaf) return;
        const id = item.prefix + '-c' + (c + 1);
        addNode({
          id,
          folder: leaf.name,
          path: 'demo://' + item.island.name + '/' + item.branch.name + '/' + leaf.name,
          area: item.island.area,
          role: leaf.role,
          coverage: leaf.coverage || 'first_layer_checked',
          parentId: item.parentId,
          worker: item.island.worker,
          batch: c < 2 ? 4 : 5,
          evidence: 'fictional_demo_node'
        });
      });
    }

    return { dirs, edges, trail, runs };
  }

  function classifyFolderName(name) {
    const low = String(name || '').toLowerCase();
    if (/(kb|knowledge|wiki|notes?|research|paper|ref|知识|资料|笔记|参考|灵感|图鉴)/.test(low)) return 'knowledge_candidate';
    if (/(docs?|guide|spec|readme|文档|说明|脚本)/.test(low)) return 'documentation';
    if (/(src|lib|web|app|code|tool|test|插件|代码)/.test(low)) return 'source_code';
    return 'project_or_workspace_candidate';
  }

  function fromSpiderFoldersJson(data, rootLabel = '导入目录图') {
    if (!data || data.kind !== 'spider-folders' || !Array.isArray(data.folders)) {
      throw new Error('仅支持 SpiderMap 相对路径 JSON（kind: "spider-folders"）或兼容快照 JSON');
    }
    const dirs = {};
    const edges = {};
    const trail = [];
    const baseTime = Date.now() - Math.max(1, data.folders.length) * 1000;
    let seq = 0;
    const workers = ['小墨 · 01', '星芒 · 02', '极光 · 03'];
    const idByPath = new Map();

    function ensure(relPath) {
      if (idByPath.has(relPath)) return idByPath.get(relPath);
      const isRoot = relPath === '';
      const parts = isRoot ? [] : relPath.split('/').filter(Boolean);
      const parentRel = parts.length <= 1 ? (isRoot ? null : '') : parts.slice(0, -1).join('/');
      const parentId = parentRel === null ? null : ensure(parentRel);
      seq += 1;
      const id = 'imp-' + seq;
      const folder = isRoot ? rootLabel : parts[parts.length - 1];
      const area = isRoot ? rootLabel : parts[0];
      const relation = parentId ? 'contains_folder' : 'seed_folder';
      const worker = workers[(seq - 1) % workers.length];
      const time = new Date(baseTime + seq * 1000).toISOString();
      const coverage = isRoot || parts.length === 1 ? 'first_layer_checked' : 'discovered_not_entered';
      dirs[id] = {
        id,
        folder,
        path: isRoot ? rootLabel : rootLabel + '/' + relPath,
        area,
        role: isRoot ? 'project' : classifyFolderName(folder),
        coverage,
        parent_id: parentId,
        evidence: 'local_browser_memory_import'
      };
      edges[id] = { from: parentId, to: id, relation, evidence: 'local_browser_memory_import' };
      trail.push({ seq, from: parentId, to: id, relation, worker, time, run: 'import-1', evidence: 'local_browser_memory_import' });
      idByPath.set(relPath, id);
      return id;
    }

    ensure('');
    for (const raw of data.folders.slice(0, 2000)) {
      const clean = String(raw || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
      if (clean && !clean.includes('..')) ensure(clean);
    }
    return {
      dirs,
      edges,
      trail,
      runs: [{ id: 'import-1', started_at: new Date(baseTime).toISOString(), mode: 'local_memory_only' }]
    };
  }

  const api = { createDemoSnapshot, fromSpiderFoldersJson };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SpiderDemoGraph = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
