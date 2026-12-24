/* SpiderMap Play Mode SPA: 2D/3D interactive knowledge graph + 9 free little robots & Skin Market.
   100% static, zero backend polling, zero disk access, work features OFF by default. */
'use strict';

(() => {
  const M = window.SpiderModel;
  const SM = window.SpiderMotion;
  const SA = window.SpiderActions;
  const DG = window.SpiderDemoGraph;
  const SS = window.SpiderSanitizedSample;
  const KC = window.SpiderKBConstellation;
  const actors = SM.characters;

  const $ = id => document.getElementById(id);
  const el = (tag, text = '', cls = '') => {
    const e = document.createElement(tag);
    if (text) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  };
  const num = n => Number(n).toLocaleString('zh-CN');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  // ===== Theme Management (Codex Gray Light default + High-Contrast Dark toggle) =====
  const THEME_KEY = 'spidermap-play-theme-v1';
  let theme = 'light';
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') theme = saved;
  } catch {}

  function applyTheme(next, persist = true) {
    theme = next === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    for (const btn of document.querySelectorAll('[data-theme-pick]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.themePick === theme));
    }
    const mobileTheme = $('mobileThemeBtn');
    if (mobileTheme) mobileTheme.textContent = theme === 'dark' ? '浅色' : '深色';
    if (persist) {
      try { localStorage.setItem(THEME_KEY, theme); } catch {}
    }
    baseKey = null;
    if (model) drawSync();
  }

  for (const btn of document.querySelectorAll('[data-theme-pick]')) {
    btn.onclick = () => applyTheme(btn.dataset.themePick);
  }
  $('mobileThemeBtn').onclick = () => applyTheme(theme === 'dark' ? 'light' : 'dark');

  // ===== View Navigation (Graph / Skins / Play-Mode Boundary) =====
  let activeView = 'graph';
  const validViews = new Set(['graph', 'skins', 'play-mode']);

  function setView(next, pushHash = true) {
    const target = validViews.has(next) ? next : 'graph';
    activeView = target;
    for (const panel of document.querySelectorAll('.view-panel')) {
      panel.classList.toggle('is-active', panel.id === 'view-' + target);
    }
    for (const nav of document.querySelectorAll('[data-view-nav]')) {
      const isCur = nav.dataset.viewNav === target;
      if (isCur) nav.setAttribute('aria-current', 'page');
      else nav.removeAttribute('aria-current');
    }
    $('sidebarTreeWrap').hidden = target !== 'graph';
    if (pushHash) {
      const hash = target === 'graph' ? '#graph' : '#' + target;
      if (location.hash !== hash) history.replaceState(null, '', hash);
    }
    if (target === 'graph') {
      requestAnimationFrame(() => {
        resizeCanvas();
        if (autoFit) fit();
        else drawSync();
      });
    } else if (target === 'skins' && marketApi) {
      marketApi.activate();
    }
  }

  for (const nav of document.querySelectorAll('[data-view-nav]')) {
    nav.onclick = () => setView(nav.dataset.viewNav);
  }

  // ===== Graph State =====
  let marketApi = null;
  const canvas = $('graph');
  const baseCanvas = $('graphBase');
  const baseCtx = baseCanvas.getContext('2d');
  const overlayCtx = canvas.getContext('2d', { willReadFrequently: true });
  const gpu = window.SpiderGPU.create($('graphGpu'));
  const trailField = new SM.Field();
  const actionSprite = new Image();
  actionSprite.src = './web/mascots.svg';
  actionSprite.onload = () => {
    if (model) requestDraw();
    if (marketApi) marketApi.onSpriteLoad();
  };

  let ctx = baseCtx;
  let model = null;
  let geometry = null;
  let cursor = 0;
  let following = true;
  let playing = false;
  let selected = null;
  let focus = null;
  let mode = 'graph'; // graph | cover | knowledge
  let dimension = 2;
  let spiderActions = true;
  let spiderSkin = 'inkling';
  let motionPreset = 'smooth';
  let touchEnabled = true;

  let expanded = new Set();
  let treeFocus = null;
  let treeRows = [];
  let matches = [];
  let matchSet = new Set();
  let matchRevision = 0;
  let matchCache = null;
  let sceneCache = null;
  let cameraCache = null;
  let baseKey = null;
  let basePoints = null;
  let hitPoints = [];
  let hitGrid = null;
  let hitGridDirty = true;
  let nodeLabels = [];
  let actionHitBoxes = [];
  let chosenActionKey = null;
  let pulses = [];
  let zoom = 1, panX = 0, panY = 0, cx = 0, cy = 0, cz = 0;
  let yaw = -0.18, pitch = 0.42;
  let drag = null, hover = null;
  let raf = 0, lastFrame = 0, acc = 0, autoFit = true;
  let size = { w: 0, h: 0, dpr: 1 };
  let showMinimap = false;
  let isCustomImport = false;
  let customLabel = '本地星图';
  let currentDataset = 'kb-constellation'; // kb-constellation | real-sanitized | creative-demo | custom-import

  function isConstellationLike() {
    if (!model) return false;
    if (currentDataset === 'kb-constellation' && !isCustomImport) return true;
    const m = model.raw?.meta;
    if (m && (m.preset === 'constellation' || m.dataset === 'kb-constellation' || m.total_kbs > 0)) return true;
    if (Array.isArray(model.raw?.links) && model.raw.links.some(l => l && l.relation !== 'spine_member')) return true;
    return model.nodes.some(n => typeof n.epistemic === 'string' || typeof n.records === 'number' || typeof n.display_label === 'string');
  }

  const workerPalette = ['#3b82f6', '#0ea5e9', '#f59e0b', '#8b5cf6', '#ec4899'];
  const workerColor = w => workerPalette[[...w].reduce((h, c) => (h * 31 + c.codePointAt(0)) >>> 0, 0) % workerPalette.length];
  const nodeName = id => model?.byId.get(id)?.folder || '星图';
  const dotClass = n => M.status(n) === 2 ? 'boundary' : M.isKnowledge(n) ? 'knowledge' : M.status(n) === 0 ? 'checked' : 'pending';
  const motionMode = () => reduced.matches ? 'quiet' : motionPreset;

  function themeColors() {
    const s = getComputedStyle(document.documentElement);
    return {
      checked: s.getPropertyValue('--node-checked').trim() || '#2563eb',
      pending: s.getPropertyValue('--node-pending').trim() || '#64748b',
      knowledge: s.getPropertyValue('--node-knowledge').trim() || '#7c3aed',
      boundary: s.getPropertyValue('--node-boundary').trim() || '#b45309',
      edge: s.getPropertyValue('--stage-edge').trim() || '#94a3b8',
      edgeHi: s.getPropertyValue('--stage-edge-hi').trim() || '#2563eb',
      ring: s.getPropertyValue('--stage-ring').trim() || 'rgba(37,99,235,0.16)',
      labelBg: s.getPropertyValue('--stage-label-bg').trim() || '#ffffff',
      labelInk: s.getPropertyValue('--stage-label-ink').trim() || '#202123',
      cardBg: s.getPropertyValue('--card-stage-bg').trim() || '#ffffff',
      cardInk: s.getPropertyValue('--card-stage-ink').trim() || '#202123'
    };
  }

  function nodeColor(n, tc) {
    if (M.status(n) === 2) return tc.boundary;
    if (M.isKnowledge(n)) return tc.knowledge;
    return M.status(n) === 0 ? tc.checked : tc.pending;
  }

  // ===== Bookmarks & Footprints (pure localStorage) =====
  const SAVED_KEY = 'spidermap-play-bookmarks-v1';
  let bookmarks = new Set();
  try {
    const raw = JSON.parse(localStorage.getItem(SAVED_KEY) || '[]');
    if (Array.isArray(raw)) bookmarks = new Set(raw.filter(v => typeof v === 'string'));
  } catch {}
  const visitHistory = [];

  function recordVisit(id) {
    if (!id || visitHistory[visitHistory.length - 1] === id) return;
    visitHistory.push(id);
    if (visitHistory.length > 40) visitHistory.shift();
  }

  function toggleBookmark(id) {
    if (!id) return;
    if (bookmarks.has(id)) bookmarks.delete(id);
    else bookmarks.add(id);
    try { localStorage.setItem(SAVED_KEY, JSON.stringify([...bookmarks])); } catch {}
    renderNodeStrip();
  }

  // ===== Filters & Tree =====
  const filters = () => ({
    q: $('search').value,
    area: $('areaFilter').value,
    coverage: '',
    knowledge: mode === 'knowledge'
  });

  const inFocus = n => !focus || M.ancestors(model, n.id).includes(focus);

  function refreshMatches() {
    if (!model) return;
    const f = filters();
    const key = JSON.stringify([f.q, f.area, f.knowledge, focus]);
    if (matchCache?.model !== model || matchCache.key !== key) {
      const list = M.matching(model, f, model.trail.length)
        .filter(n => inFocus(n))
        .sort((a, b) => model.events.get(a.id).seq - model.events.get(b.id).seq);
      matchCache = { model, key, list, index: 0 };
      matches = [];
      matchSet = new Set();
      matchRevision++;
    }
    const list = matchCache.list;
    let lo = 0, hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (model.events.get(list[mid].id).seq <= cursor) lo = mid + 1;
      else hi = mid;
    }
    if (lo !== matchCache.index) {
      matches = list.slice(0, lo);
      matchSet = new Set(matches.map(n => n.id));
      matchCache.index = lo;
      matchRevision++;
    }
    $('emptyGraph').hidden = matches.length > 0 || mode === 'cover';
  }

  function reveal(id) {
    for (const a of M.ancestors(model, id).slice(1)) expanded.add(a);
  }

  function renderTree() {
    if (!model) return;
    const tree = $('tree');
    const allowed = new Set();
    const f = filters();
    const activeFilter = Boolean(f.q || f.area || f.knowledge || focus);
    for (const n of matches) {
      let id = n.id;
      while (model.byId.has(id) && !allowed.has(id)) {
        allowed.add(id);
        id = model.byId.get(id).parent_id;
      }
    }
    const rows = [];
    const stack = model.roots.slice().reverse().map(id => [id, 1]);
    while (stack.length) {
      const [id, level] = stack.pop();
      if (!allowed.has(id)) continue;
      const kids = model.children.get(id).filter(k => allowed.has(k));
      const open = activeFilter ? true : expanded.has(id);
      rows.push({ id, level, has: kids.length > 0, open, kids });
      if (open) {
        for (let i = kids.length - 1; i >= 0; i--) stack.push([kids[i], level + 1]);
      }
    }
    treeRows = rows;
    if (!rows.some(r => r.id === treeFocus)) {
      treeFocus = rows.find(r => r.id === selected)?.id || rows[0]?.id || null;
    }
    const frag = document.createDocumentFragment();
    for (const r of rows.slice(0, 400)) {
      const n = model.byId.get(r.id);
      const b = el('button', '', 'tree-row');
      b.type = 'button';
      b.dataset.node = r.id;
      b.title = n.path;
      b.style.paddingLeft = `${6 + Math.min(r.level - 1, 8) * 12}px`;
      b.setAttribute('role', 'treeitem');
      b.setAttribute('aria-level', String(r.level));
      b.setAttribute('aria-selected', String(r.id === selected));
      if (r.has) b.setAttribute('aria-expanded', String(r.open));
      const ch = el('span', r.has ? (r.open ? '▾' : '▸') : '', 'chev');
      ch.setAttribute('aria-hidden', 'true');
      const dot = el('i', '', `dot ${dotClass(n)}`);
      dot.setAttribute('aria-hidden', 'true');
      b.append(ch, dot, el('span', n.folder, 'folder-name'));
      if (r.has) b.append(el('span', String(r.kids.length), 'count'));
      b.onclick = e => {
        treeFocus = r.id;
        if (r.has && e.target === ch) {
          if (!activeFilter) {
            if (expanded.has(r.id)) expanded.delete(r.id);
            else expanded.add(r.id);
            renderTree();
          }
          return;
        }
        selectNode(r.id, true);
      };
      frag.append(b);
    }
    tree.replaceChildren(frag);
    $('treeCount').textContent = `${num(matches.length)} 个节点`;
    $('collapseTree').disabled = activeFilter;
  }

  // ===== Robot Crew & Action Dock =====
  function actionRows() {
    if (!model || !spiderActions) return { entries: [], totalWorkers: 0, shownWorkers: 0 };
    return SA.rows(model, cursor, id => model.byId.has(id), following && cursor === model.trail.length, 'all', true);
  }

  function renderCrewBar() {
    const host = $('robotCrew');
    if (!model || !spiderActions || mode === 'cover') {
      host.replaceChildren();
      starSprites.clear();
      return;
    }
    const r = actionRows();
    const frag = document.createDocumentFragment();
    for (const row of r.entries) {
      const btn = el('button', '', 'crew-chip' + (row.key === chosenActionKey ? ' is-chosen' : ''));
      btn.type = 'button';
      btn.dataset.actionKey = row.key;
      btn.title = `${row.worker} · 当前停靠：${row.location?.folder || '星图'}`;
      const av = el('span', '', 'crew-avatar');
      av.dataset.role = row.role;
      av.setAttribute('aria-hidden', 'true');
      actors.portrait(av, spiderSkin, row.role);
      btn.append(av, el('span', row.worker));
      btn.onclick = () => {
        chosenActionKey = row.key;
        if (row.node_id) selectNode(row.node_id, true);
        renderCrewBar();
      };
      frag.append(btn);
    }
    host.replaceChildren(frag);
    starSprites.refresh(true);
  }

  // ===== Spark Ambient Sprites & Node Touch =====
  const starSprites = (() => {
    const layer = el('div', '', 'star-markers');
    layer.setAttribute('aria-hidden', 'true');
    canvas.after(layer);
    const markers = new Map();
    let placed = [], touch = null, nextAt = 0, turn = 0, lastTarget = null;
    let cards = [], timer = 0, inView = true;

    const enabled = () => !roamCtrl.active && touchEnabled && mode === 'graph' && following && !playing && !drag && cursor === model?.trail.length;
    const moving = () => activeView === 'graph' && spiderSkin === 'spark' && spiderActions && mode !== 'cover' && !document.hidden && inView && motionMode() !== 'quiet';

    function eligible(id) {
      return matchSet.has(id) && (model.events.get(id)?.seq <= cursor);
    }
    function cancel() {
      if (touch) {
        const item = markers.get(touch.key);
        touch = null;
        if (item) renderItem(item, moving() ? performance.now() / 1000 : 0);
      }
    }
    function probe(t) {
      if (!enabled()) { cancel(); return; }
      if (touch) {
        if (t - touch.start < 1.55) return;
        touch = null;
        nextAt = t + (motionMode() === 'vivid' ? 0.45 : 1.15);
      }
      if (!placed.length || t < nextAt) return;
      nextAt = t + 0.9;
      for (let n = 0; n < placed.length; n++) {
        const a = placed[turn++ % placed.length];
        if (!eligible(a.node_id)) continue;
        const nearby = pointIndex().near(a.sx, a.sy, 92);
        const pick = SA.touchTarget(a, placed, nearby, size.w, size.h, eligible, lastTarget);
        if (!pick) continue;
        touch = { ...pick, key: a.key, source: a.node_id, start: t };
        lastTarget = pick.id;
        return;
      }
    }
    function renderItem(item, t) {
      const action = touch && item.key === touch.key ? { dx: touch.dx, dy: touch.dy, elapsed: t - touch.start } : null;
      const surface = item.surface;
      const extent = action ? 416 : 96;
      if (surface.width !== extent) {
        surface.width = surface.height = extent;
        surface.classList.toggle('is-reaching', !!action);
      }
      actors.sparkFrame(item.pen, extent, item.look, t, action ? 2 : 1, action);
    }
    function make(surface, key) {
      const item = { surface, pen: surface.getContext('2d'), look: actors.sparkLook(key), visible: true };
      renderItem(item, moving() ? performance.now() / 1000 : 0);
      return item;
    }
    function stop() { clearTimeout(timer); timer = 0; }
    function start() {
      if (timer || !moving() || (!cards.length && !markers.size)) return;
      timer = setTimeout(() => {
        timer = 0;
        if (!moving()) return;
        const t = performance.now() / 1000;
        probe(t);
        for (const item of markers.values()) renderItem(item, t);
        for (const item of cards) renderItem(item, t);
        if (markers.size || cards.length) start();
      }, motionMode() === 'vivid' ? 42 : 66);
    }
    function clear() {
      stop();
      touch = null;
      placed = [];
      cards = [];
      markers.clear();
      layer.replaceChildren();
    }
    function refresh(keep = false) {
      if (!keep || spiderSkin !== 'spark' || !spiderActions || mode === 'cover') clear();
      else cards = [];
      if (spiderSkin !== 'spark' || !spiderActions || mode === 'cover') return;
      for (const btn of $('robotCrew').querySelectorAll('button[data-action-key]')) {
        const c = btn.querySelector('canvas');
        if (!c) continue;
        c.width = c.height = 96;
        cards.push(make(c, btn.dataset.actionKey));
      }
      start();
    }
    function place(items) {
      if (spiderSkin !== 'spark') return;
      placed = items;
      if (touch) {
        const from = items.find(a => a.key === touch.key && a.node_id === touch.source);
        const p = basePoints?.get(touch.id);
        if (!enabled() || !from || !p || Math.hypot(p.x - from.sx - touch.dx, p.y - from.sy - touch.dy) > 0.6) cancel();
      }
      const keep = new Set();
      for (const { key, sx, sy } of items) {
        keep.add(key);
        if (!markers.has(key)) {
          const c = el('canvas');
          c.width = c.height = 96;
          layer.append(c);
          markers.set(key, { ...make(c, key), key });
        }
        markers.get(key).surface.style.transform = `translate(${sx - 16}px,${sy - 16}px)`;
      }
      for (const [key, row] of markers) {
        if (!keep.has(key)) { row.surface.remove(); markers.delete(key); }
      }
      start();
    }
    new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      if (inView) start(); else stop();
    }).observe($('stage'));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { stop(); cancel(); } else start();
    });
    return { refresh, clear, place, cancel };
  })();

  // ===== Camera & Projection =====
  function resizeCanvas() {
    const rect = $('stage').getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(devicePixelRatio || 1, 2);
    if (w !== size.w || h !== size.h || dpr !== size.dpr) {
      size = { w, h, dpr };
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      baseCanvas.width = canvas.width;
      baseCanvas.height = canvas.height;
      baseKey = null;
    }
    return size;
  }

  function camera() {
    const key = [dimension, zoom, panX, panY, cx, cy, cz, yaw, pitch, size.w, size.h].join('|');
    if (cameraCache?.key === key) return cameraCache;
    return cameraCache = {
      key, dimension, zoom, cx, cy, cz,
      ox: size.w / 2 + panX,
      oy: size.h / 2 + panY,
      c: Math.cos(yaw), s: Math.sin(yaw),
      cp: Math.cos(pitch), sp: Math.sin(pitch),
      distance: Math.max(500, 1600 / Math.max(zoom, 0.05))
    };
  }

  function projectWith(p, c) {
    let x = p.x - c.cx, y = p.y - c.cy, z = p.z - c.cz, scale = 1;
    if (c.dimension === 3) {
      const xx = x * c.c + z * c.s;
      const zz = -x * c.s + z * c.c;
      const yy = y * c.cp - zz * c.sp;
      z = y * c.sp + zz * c.cp;
      x = xx;
      y = yy;
      scale = Math.max(0.35, Math.min(2.5, c.distance / (c.distance + z)));
    }
    return { x: c.ox + x * c.zoom * scale, y: c.oy + y * c.zoom * scale, z, scale };
  }
  const project = p => projectWith(p, camera());

  function fit() {
    if (!geometry) return;
    autoFit = true;
    resizeCanvas();
    const list = matches.map(n => geometry.pos.get(n.id)).filter(Boolean);
    if (!list.length || !size.w || !size.h) return;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of list) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
    cx = (minX + maxX) / 2;
    cy = (minY + maxY) / 2;
    cz = 0;
    panX = panY = 0;
    zoom = Math.min(2.8, Math.max(0.08, Math.min((size.w - 64) / Math.max(120, maxX - minX), (size.h - 68) / Math.max(120, maxY - minY))));
    baseKey = null;
    drawSync();
  }

  function pointIndex() {
    if (hitGridDirty || !hitGrid) {
      hitGrid = M.hitIndex(hitPoints);
      hitGridDirty = false;
    }
    return hitGrid;
  }

  // ===== Drawing Base & Overlay =====
  function graphScene() {
    const f = filters();
    const detailed = Boolean(focus || zoom > 0.14 || mode === 'knowledge' || f.q || f.area || model.nodes.length <= 1600);
    const active = [...pulses.map(p => p.event.to), ...actionRows().entries.map(r => r.node_id).filter(Boolean)];
    const key = [matchRevision, detailed, selected, active.join(',')].join('|');
    if (sceneCache?.key === key && sceneCache.model === model) return sceneCache;
    const ids = M.scene(model, matchSet, detailed, selected, active);
    if (detailed) {
      for (const id of matchSet) {
        let k = id;
        while (model.byId.has(k) && !ids.has(k)) { ids.add(k); k = model.byId.get(k).parent_id; }
      }
    }
    return sceneCache = { key, model, ids, detailed };
  }

  function drawBase(scene, cam) {
    const { w, h, dpr } = size;
    const tc = themeColors();
    ctx = baseCtx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const ids = scene.ids;
    const pts = new Map();
    const useGPU = gpu.begin(w, h, dpr, dimension === 3 || ids.size > 3000);
    $('sceneCount').textContent = `${num(ids.size)} 节点 · ${dimension}D${useGPU ? ' WebGL' : ''}`;

    for (const id of ids) {
      const p = geometry.pos.get(id);
      if (p) pts.set(id, projectWith(p, cam));
    }

    const local = hover || selected;
    const neighborhood = new Set(local ? M.ancestors(model, local) : []);
    if (local && model.children.has(local)) {
      for (const k of model.children.get(local)) neighborhood.add(k);
    }

    const on = (p, margin = 30) => p && p.x >= -margin && p.x <= w + margin && p.y >= -margin && p.y <= h + margin;

    // Subtle island rings in 2D
    if (dimension === 2) {
      ctx.strokeStyle = tc.ring;
      ctx.lineWidth = 1;
      for (const [id, r] of geometry.regions) {
        const p = pts.get(id);
        if (!p) continue;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(16, r.r * zoom * 0.62), 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Edges
    ctx.lineWidth = 1;
    ctx.strokeStyle = tc.edge;
    ctx.globalAlpha = theme === 'dark' ? 0.56 : 0.44;
    ctx.beginPath();
    for (const id of ids) {
      const n = model.byId.get(id);
      const a = pts.get(id);
      const b = pts.get(n.parent_id);
      if (a && b && (on(a) || on(b))) {
        if (useGPU) gpu.line(a, b, tc.edge, theme === 'dark' ? 0.54 : 0.4);
        else { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
      }
    }
    ctx.stroke();

    if (local) {
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = tc.edgeHi;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (const id of neighborhood) {
        const n = model.byId.get(id);
        const a = pts.get(id);
        const b = pts.get(n?.parent_id);
        if (a && b && neighborhood.has(n.parent_id)) { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
      }
      ctx.stroke();
    }

    // Verified inter-KB cross-links (additive links beyond spanning tree)
    const crossLinks = Array.isArray(model.raw?.links)
      ? model.raw.links.filter(l => l && l.relation !== 'spine_member')
      : [];
    const crossLinkLabels = [];
    if (crossLinks.length) {
      ctx.save();
      for (const l of crossLinks) {
        if (!ids.has(l.from) || !ids.has(l.to)) continue;
        const a = pts.get(l.from), b = pts.get(l.to);
        if (!a || !b || (!on(a, 120) && !on(b, 120))) continue;
        const hi = local && (local === l.from || local === l.to);
        const relColor = l.relation === 'dedup_overlap'
          ? (theme === 'dark' ? '#38bdf8' : '#0284c7')
          : l.relation === 'dual_lens'
            ? (theme === 'dark' ? '#a78bfa' : '#7c3aed')
            : tc.edgeHi;
        ctx.strokeStyle = hi ? tc.edgeHi : relColor;
        ctx.globalAlpha = hi ? 0.96 : 0.72;
        ctx.lineWidth = hi ? 2.2 : 1.5;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        if (hi) {
          crossLinkLabels.push({
            mx: (a.x + b.x) / 2,
            my: (a.y + b.y) / 2,
            lbl: l.label || (l.overlap ? `${l.overlap} shared` : l.relation),
            color: relColor
          });
        }
      }
      ctx.restore();
    }

    // Nodes
    const order = dimension === 3 ? [...pts].sort((a, b) => b[1].z - a[1].z) : pts;
    hitPoints = [];
    const occupied = showMinimap ? [{ x: w - 170, y: h - 118, w: 162, h: 108 }] : [];
    const labels = [];
    const dense = ids.size > 400;
    const isKb = isConstellationLike();

    for (const [id, p] of order) {
      if (!on(p, 16)) continue;
      const n = model.byId.get(id);
      const depth = model.depth.get(id);
      const active = id === local || id === selected;
      let radius = depth === 0 ? 7.5 : depth === 1 ? (isKb ? 5.8 : (dense ? 3.8 : 4.4)) : (dense ? 2.2 : 3);
      radius *= dimension === 3 ? Math.sqrt(p.scale) : 1;
      if (active) radius = Math.max(6.4, radius + 1.4);
      const alpha = active ? 1 : local && !neighborhood.has(id) ? 0.32 : (dense && depth > 1 ? 0.78 : 0.92);
      const color = nodeColor(n, tc);
      if (useGPU) gpu.point(p, color, alpha, radius);
      else {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      if (active) {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = tc.edgeHi;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius + 4, 0, Math.PI * 2);
        ctx.stroke();
      }
      hitPoints.push({ id, x: p.x, y: p.y, r: Math.max(8, radius + 4) });
      if (active || depth === 0 || (isKb && depth === 1 && labels.length < 24) || (depth === 1 && zoom > (dense ? 0.45 : 0.55) && labels.length < 34)) {
        labels.push({ p, n, id, depth, active });
      }
    }

    let labelCount = 0;
    for (const { p, n, id, depth, active } of labels.sort((a, b) => Number(b.active) - Number(a.active) || a.depth - b.depth)) {
      if (!active && depth > 0 && labelCount >= 28) continue;
      ctx.font = (depth === 0 || active || (isKb && depth === 1) ? '600 12px ' : '11px ') + 'system-ui, -apple-system, sans-serif';
      const rawLabel = isKb && n.display_label ? n.display_label : n.folder;
      const short = rawLabel.length > 26 ? rawLabel.slice(0, 24) + '…' : rawLabel;
      const t = depth === 0 && w >= 520 ? `${short} · ${num(model.sizes.get(id))}` : short;
      const tw = Math.min(w - 24, ctx.measureText(t).width + 10);
      for (const [dx, dy] of [[10, -18], [10, 4], [-tw - 10, -18], [-tw - 10, 4], [-tw / 2, 12], [-tw / 2, -26]]) {
        const r = { x: p.x + dx, y: p.y + dy, w: tw, h: 18 };
        if (r.x < 4 || r.x + tw > w - 4 || r.y < 38 || r.y + 18 > h - 26) continue;
        if (occupied.some(o => r.x < o.x + o.w + 3 && r.x + tw + 3 > o.x && r.y < o.y + o.h + 3 && r.y + 20 > o.y)) continue;
        ctx.globalAlpha = active || depth === 0 ? 0.96 : 0.86;
        ctx.fillStyle = tc.labelBg;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(r.x, r.y, tw, 18, 4);
        else ctx.rect(r.x, r.y, tw, 18);
        ctx.fill();
        ctx.fillStyle = tc.labelInk;
        ctx.fillText(t, r.x + 5, r.y + 13, tw - 8);
        occupied.push(r);
        labelCount++;
        break;
      }
    }

    // Render hovered/selected cross-link labels only where collision-free against occupied rects
    if (crossLinkLabels.length && w >= 520) {
      ctx.save();
      ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      for (const { mx, my, lbl, color } of crossLinkLabels) {
        const lw = Math.min(w - 24, ctx.measureText(lbl).width + 10);
        for (const [ox, oy] of [[0, 0], [0, -18], [0, 18], [0, -34], [0, 34], [-lw * 0.45, -18], [lw * 0.45, -18], [-lw * 0.45, 18], [lw * 0.45, 18]]) {
          const r = { x: mx - lw / 2 + ox, y: my - 8 + oy, w: lw, h: 16 };
          if (r.x < 4 || r.x + r.w > w - 4 || r.y < 40 || r.y + r.h > h - 30) continue;
          if (occupied.some(o => r.x < o.x + o.w + 4 && r.x + r.w + 4 > o.x && r.y < o.y + o.h + 4 && r.y + r.h + 4 > o.y)) continue;
          ctx.globalAlpha = 0.96;
          ctx.fillStyle = tc.labelBg;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(r.x, r.y, r.w, r.h, 4);
          else ctx.rect(r.x, r.y, r.w, r.h);
          ctx.fill();
          ctx.strokeStyle = color;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = tc.labelInk;
          ctx.fillText(lbl, r.x + 5, r.y + 11.5, r.w - 10);
          occupied.push(r);
          break;
        }
      }
      ctx.restore();
    }

    nodeLabels = occupied;
    if (useGPU) gpu.flush();
    ctx.globalAlpha = 1;
    basePoints = pts;
    hitGridDirty = true;
    hitGrid = null;
  }

  function spiderGlyph(x, y, color, role = 'Explorer', diameter = 30) {
    if (spiderSkin !== 'original') {
      actors.stamp(ctx, spiderSkin, role, x, y, diameter);
      return;
    }
    if (actionSprite.complete && actionSprite.naturalWidth) {
      const i = Math.max(0, actors.roles.indexOf(role));
      ctx.drawImage(actionSprite, i * 96, 0, 96, 96, x - diameter / 2, y - diameter / 2, diameter, diameter);
      return;
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawRoleMarkers(pts) {
    actionHitBoxes = [];
    if (!spiderActions || roamCtrl.active) {
      starSprites.place([]);
      return;
    }
    const tc = themeColors();
    const anchors = [];
    for (const row of actionRows().entries) {
      if (!row.node_id || !matchSet.has(row.node_id)) continue;
      if (motionMode() !== 'quiet' && pulses.some(p => p.event.to === row.node_id && performance.now() - p.start < SM.PRESETS[motionMode()].duration)) continue;
      const p = pts.get(row.node_id) || (geometry.pos.has(row.node_id) ? project(geometry.pos.get(row.node_id)) : null);
      if (!p) continue;
      ctx.font = '600 11px system-ui';
      const maxCardW = size.w < 600 ? 116 : 156;
      const w = Math.min(maxCardW, Math.max(94, ctx.measureText(row.worker).width + 42));
      anchors.push({ ...row, px: p.x, py: p.y, w, title: row.worker, shortState: row.location?.folder || '图谱漫游' });
    }
    const placed = SA.place(anchors, size.w, size.h, nodeLabels);
    const padX = 6, topPad = 40, botPad = size.w < 600 ? 68 : 36;
    for (const a of placed) {
      a.x = Math.max(padX, Math.min(Math.max(padX, size.w - a.w - padX), a.x));
      a.y = Math.max(topPad, Math.min(Math.max(topPad, size.h - a.h - botPad), a.y));
      a.flip = spiderSkin === 'spark' && a.px > a.x + a.w;
      a.sx = Math.round(a.x + (a.flip ? a.w - 18 : 18));
      a.sy = Math.round(a.y + 16);
    }
    starSprites.place(placed);

    for (const a of placed) {
      const color = SA.palette[a.role] || '#3b82f6';
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(a.px, a.py);
      ctx.lineTo(Math.max(a.x + 4, Math.min(a.x + a.w - 4, a.px)), Math.max(a.y + 4, Math.min(a.y + a.h - 4, a.py)));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(a.px, a.py, 3, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = tc.cardBg;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(a.x, a.y, a.w, a.h, 7);
      else ctx.rect(a.x, a.y, a.w, a.h);
      ctx.fill();
      ctx.stroke();

      const x = a.x + 18, y = a.y + a.h / 2;
      if (spiderSkin !== 'spark') spiderGlyph(x, y, color, a.role, 30);

      const textX = a.x + (a.flip ? 7 : 35);
      ctx.save();
      ctx.beginPath();
      ctx.rect(textX, a.y + 2, a.w - 40, a.h - 4);
      ctx.clip();
      ctx.fillStyle = tc.cardInk;
      ctx.font = '600 10.5px system-ui';
      ctx.fillText(a.title, textX, a.y + 13);
      ctx.fillStyle = color;
      ctx.font = '10px system-ui';
      ctx.fillText(a.shortState, textX, a.y + 25);
      ctx.restore();
      ctx.restore();

      actionHitBoxes.push({ id: a.node_id, key: a.key, x: a.x, y: a.y, w: a.w, h: a.h, title: `${a.title} · ${a.shortState}` });
    }
  }

  function drawOverlay() {
    const { w, h, dpr } = size;
    const pts = basePoints;
    if (!pts) return;
    ctx = overlayCtx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.globalAlpha = 1;
    if (!spiderActions) {
      actionHitBoxes = [];
      return;
    }
    if (motionMode() !== 'quiet') {
      SM.render(
        ctx, trailField, pulses,
        id => pts.get(id) || (geometry.pos.has(id) ? project(geometry.pos.get(id)) : null),
        id => matchSet.has(id),
        performance.now(), motionMode(), workerColor, w, h, spiderSkin
      );
    }
    drawRoleMarkers(pts);
  }

  // ===== Minimap =====
  const miniCanvas = $('miniMap');
  const miniDots = document.createElement('canvas');
  miniCanvas.width = miniDots.width = 304;
  miniCanvas.height = miniDots.height = 196;
  const miniPen = miniCanvas.getContext('2d');
  let miniRev = -1, miniLoc = null;

  function drawMinimap() {
    miniCanvas.hidden = !showMinimap || mode === 'cover' || !matches.length;
    if (miniCanvas.hidden) return;
    if (miniRev !== matchRevision) {
      const c = miniDots.getContext('2d');
      c.clearRect(0, 0, 304, 196);
      const pts = [];
      let x = Infinity, y = Infinity, X = -Infinity, Y = -Infinity;
      for (const n of matches) {
        const p = geometry.pos.get(n.id);
        if (!p) continue;
        x = Math.min(x, p.x); X = Math.max(X, p.x);
        y = Math.min(y, p.y); Y = Math.max(Y, p.y);
        pts.push(p);
      }
      if (!pts.length) return;
      const s = Math.min(276 / Math.max(1, X - x), 168 / Math.max(1, Y - y));
      const u = 152 - s * (x + X) / 2;
      const v = 98 - s * (y + Y) / 2;
      miniLoc = { s, u, v };
      c.fillStyle = theme === 'dark' ? '#60a5fa' : '#2563eb';
      for (const p of pts) c.fillRect(u + s * p.x - 1.5, v + s * p.y - 1.5, 3, 3);
      miniRev = matchRevision;
    }
    if (!miniLoc) return;
    const { s, u, v } = miniLoc;
    miniPen.clearRect(0, 0, 304, 196);
    miniPen.drawImage(miniDots, 0, 0);
    const x = u + s * (cx - panX / zoom);
    const y = v + s * (cy - panY / zoom);
    const rw = s * size.w / zoom;
    const rh = s * size.h / zoom;
    miniPen.lineWidth = 2;
    miniPen.strokeStyle = theme === 'dark' ? '#93c5fd' : '#2563eb';
    miniPen.fillStyle = 'rgba(37, 99, 235, 0.14)';
    if (dimension === 2) {
      miniPen.fillRect(x - rw / 2, y - rh / 2, rw, rh);
      miniPen.strokeRect(x - rw / 2, y - rh / 2, rw, rh);
    } else {
      miniPen.beginPath();
      miniPen.arc(u + s * cx, v + s * cy, 8, 0, Math.PI * 2);
      miniPen.stroke();
    }
    const sel = geometry.pos.get(selected);
    if (sel && matchSet.has(selected)) {
      miniPen.fillStyle = '#f59e0b';
      miniPen.beginPath();
      miniPen.arc(u + s * sel.x, v + s * sel.y, 5, 0, Math.PI * 2);
      miniPen.fill();
    }
  }

  function panMinimap(e) {
    if (!miniLoc || miniCanvas.hidden) return;
    const r = miniCanvas.getBoundingClientRect();
    autoFit = false;
    cx = ((e.clientX - r.left) * 304 / r.width - miniLoc.u) / miniLoc.s;
    cy = ((e.clientY - r.top) * 196 / r.height - miniLoc.v) / miniLoc.s;
    panX = panY = 0;
    requestDraw();
  }
  miniCanvas.onpointerdown = e => { if (e.button === 0) { miniCanvas.setPointerCapture(e.pointerId); panMinimap(e); } };
  miniCanvas.onpointermove = e => { if (miniCanvas.hasPointerCapture(e.pointerId)) panMinimap(e); };

  // ===== Synchronous Draw & Frame Loop =====
  function drawSync() {
    if (!model || document.hidden || activeView !== 'graph') return;
    $('zoomLevel').textContent = Math.round(zoom * 100) + '%';
    if (mode === 'cover') return;
    resizeCanvas();
    if (!size.w || !size.h) return;
    const scene = graphScene();
    const cam = camera();
    const key = [scene.key, cam.key, hover, selected, size.dpr, theme, showMinimap].join('|');
    if (baseKey !== key || !basePoints) {
      drawBase(scene, cam);
      baseKey = key;
    }
    drawOverlay();
    drawMinimap();
  }

  function frame(t) {
    raf = 0;
    if (document.hidden || activeView !== 'graph') return;
    const dt = lastFrame ? Math.min(t - lastFrame, 100) : 0;
    lastFrame = t;
    const spec = SM.PRESETS[motionMode()];
    if (playing && model) {
      const stepMs = spiderActions && spec.duration ? Math.max(180, spec.duration * 0.55) : 140;
      acc += dt * Number($('speed').value);
      const steps = Math.floor(acc / stepMs);
      if (steps) {
        acc %= stepMs;
        moveCursor(Math.min(model.trail.length, cursor + steps), false, true);
        if (cursor >= model.trail.length) {
          playing = false;
          acc = 0;
          syncPlayback();
          renderCursorUI();
        }
      }
    }
    pulses = pulses.filter(p => t - p.start < spec.duration + 500);
    drawSync();
    const hasMotion = spiderActions && spec.max && (pulses.length || trailField.active(t, motionMode()));
    if (playing || hasMotion) requestDraw();
    else lastFrame = 0;
  }

  function requestDraw() {
    if (!raf && !document.hidden && activeView === 'graph') {
      raf = requestAnimationFrame(frame);
    }
  }

  // ===== Roam Playground Mode (▷ 巡游) =====
  const roamCtrl = (() => {
    const layer = $('rover');
    const c = layer.getContext('2d');
    const hud = $('roamHud');
    const msg = $('roamMsg');
    const pauseBtn = $('roamPause');
    let state = null, frameId = 0;

    const ready = () => mode !== 'cover' && !playing && spiderActions && motionMode() !== 'quiet' && matches.length > 0;
    const side = (x, y) => Math.abs(y) >= Math.abs(x) ? (y < 0 ? 0 : 2) : (x > 0 ? 1 : 3);
    const visible = p => p.x > 34 && p.x < size.w - 34 && p.y > 52 && p.y < size.h - 56;
    const pointOf = id => {
      const p = geometry?.pos.get(id);
      if (!p || !matchSet.has(id)) return null;
      const q = project(p);
      return visible(q) ? q : null;
    };

    function chooseNext(s) {
      let best = null, bestScore = Infinity;
      const angle = (s.turn++) * 2.4;
      for (const p of hitPoints) {
        if (!visible(p)) continue;
        const x = p.x - s.x, y = p.y - s.y, d = Math.hypot(x, y);
        const rank = Math.abs(d - 135) - 44 * Math.cos(Math.atan2(y, x) - angle);
        if (rank < bestScore) { bestScore = rank; best = p.id; }
      }
      s.target = best;
      if (!best) s.wait = s.clock + 0.7;
    }

    function reachNearby(s) {
      const targets = new Map();
      const radius = motionMode() === 'vivid' ? 148 : 122;
      for (const p of pointIndex().near(s.x, s.y, radius)) {
        if (!visible(p)) continue;
        const x = p.x - s.x, y = p.y - s.y, d = Math.hypot(x, y), i = side(x, y);
        if (d < 40) continue;
        const score = Math.abs(radius * 0.78 - d) + Math.min(Math.abs(x), Math.abs(y)) * 0.6;
        if (!targets.has(i) || targets.get(i).score > score) targets.set(i, { id: p.id, i, score });
      }
      s.probes = [...targets.values()].map((p, j) => ({ ...p, start: s.clock + j * 0.09 }));
      s.wait = s.clock + 1.85;
    }

    function drawFilament(dx, dy, elapsed, i) {
      const k = SM.ease(elapsed / 0.55) * (1 - SM.ease((elapsed - 0.74) / 0.43));
      const d = Math.max(1, Math.hypot(dx, dy));
      const bend = 15 * Math.sin(4.5 * elapsed + i) * k;
      c.save();
      c.rotate(Math.atan2(dy, dx));
      c.fillStyle = spiderSkin === 'inkling' ? (theme === 'dark' ? '#e5edff' : '#111315') : '#3b82f6';
      c.beginPath();
      c.moveTo(0, -4.5);
      c.quadraticCurveTo(d * k * 0.6, bend - 2, d * k, 0);
      c.quadraticCurveTo(d * k * 0.6, bend + 2, 0, 4.5);
      c.fill();
      c.restore();
      if (elapsed > 0.54 && elapsed < 0.97) {
        c.save();
        c.globalAlpha = 1 - (elapsed - 0.54) / 0.43;
        c.strokeStyle = '#60a5fa';
        c.lineWidth = 1.6;
        c.beginPath();
        c.arc(dx, dy, 5 + 24 * (elapsed - 0.54), 0, Math.PI * 2);
        c.stroke();
        c.restore();
      }
    }

    function wake() {
      if (state && !state.paused && !document.hidden && activeView === 'graph' && !frameId) {
        frameId = requestAnimationFrame(tick);
      }
    }

    function tick(now) {
      frameId = 0;
      const s = state;
      if (!s || s.paused || document.hidden || activeView !== 'graph') return;
      if (!ready()) { stop(); return; }
      const dt = s.last ? Math.min(0.08, (now - s.last) / 1000) : 0.016;
      s.last = now;
      s.clock += dt;
      s.x = Math.max(34, Math.min(s.x, size.w - 34));
      s.y = Math.max(52, Math.min(s.y, size.h - 56));
      if (!s.manual && !s.target && s.clock > s.wait) chooseNext(s);
      let q = s.target ? pointOf(s.target) : s.goal;
      if (s.target && !q) { s.target = null; s.wait = 0; }
      if (q) {
        const d = Math.hypot(q.x - s.x, q.y - s.y);
        if (d < 3) { s.target = s.goal = null; reachNearby(s); }
        else {
          const speed = Math.min(1, dt * Math.min(6.8, 175 / d));
          s.x += (q.x - s.x) * speed;
          s.y += (q.y - s.y) * speed;
        }
      } else if (s.manual && s.clock > s.wait) {
        reachNearby(s);
      }
      if (layer.width !== canvas.width || layer.height !== canvas.height) {
        layer.width = canvas.width;
        layer.height = canvas.height;
      }
      const t = s.clock, diameter = 64, f = 32 / diameter;
      c.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
      c.clearRect(0, 0, size.w, size.h);
      c.save();
      c.translate(s.x, s.y);
      const radius = (motionMode() === 'vivid' ? 148 : 122) + 2 * Math.sin(t * 4);
      const glow = c.createRadialGradient(0, 0, 6, 0, 0, radius);
      glow.addColorStop(0, 'rgba(59, 130, 246, 0.14)');
      glow.addColorStop(1, 'rgba(59, 130, 246, 0.02)');
      c.beginPath();
      c.arc(0, 0, radius, 0, Math.PI * 2);
      c.fillStyle = glow;
      c.fill();
      c.strokeStyle = 'rgba(59, 130, 246, 0.28)';
      c.lineWidth = 1;
      c.stroke();

      const hits = [];
      if (touchEnabled || spiderSkin !== 'spark') {
        for (const p of s.probes) {
          const elapsed = t - p.start;
          const r = pointOf(p.id);
          if (!r || elapsed < 0 || elapsed > 1.55) continue;
          const dx = r.x - s.x, dy = r.y - s.y;
          if (side(dx, dy) !== p.i || Math.hypot(dx, dy) > radius + 6) continue;
          if (spiderSkin !== 'spark') drawFilament(dx, dy, elapsed, p.i);
          hits.push({ dx: dx * f, dy: dy * f, elapsed });
        }
      }
      actors.step(s.a, t * 1000);
      if (spiderSkin === 'spark') {
        c.scale(diameter / 256, diameter / 256);
        s.a.spark.draw(c, s.a.rig, 2, false, actors.sparkLook(), 122, hits);
      } else if (spiderSkin === 'original' && actionSprite.naturalWidth) {
        c.drawImage(actionSprite, 0, 0, 96, 96, -32, -32, 64, 64);
      } else {
        actors.paint(c, s.a, spiderSkin, 'Explorer', diameter, 0, 2, true);
      }
      c.restore();
      msg.textContent = `巡游中（${s.manual ? '手动引导' : '自由漫步'}）· 点击画布或 WASD 控制`;
      wake();
    }

    function start() {
      if (!ready()) return;
      state = { a: actors.actor('Walk'), x: size.w / 2, y: size.h / 2, clock: 0, last: 0, wait: 0, target: null, probes: [], manual: false, paused: false, turn: 0 };
      layer.hidden = hud.hidden = false;
      pauseBtn.textContent = '暂停';
      $('stage').classList.add('is-roaming');
      $('roamBtn').setAttribute('aria-pressed', 'true');
      $('roamBtn').textContent = '■ 退出巡游';
      starSprites.refresh();
      requestDraw();
      wake();
    }

    function stop() {
      if (!state) return;
      state = null;
      cancelAnimationFrame(frameId);
      frameId = 0;
      layer.hidden = hud.hidden = true;
      $('stage').classList.remove('is-roaming');
      $('roamBtn').setAttribute('aria-pressed', 'false');
      $('roamBtn').textContent = '▷ 巡游';
      requestDraw();
    }

    function to(x, y, id) {
      if (!state) return;
      state.manual = true;
      state.target = id && matchSet.has(id) ? id : null;
      state.wait = 0;
      state.goal = { x: Math.min(size.w - 34, Math.max(34, x)), y: Math.min(size.h - 56, Math.max(52, y)) };
      state.probes = [];
    }

    function key(e) {
      if (!state || e.ctrlKey || e.altKey || e.metaKey) return false;
      if (e.key === 'Escape') { stop(); e.preventDefault(); return true; }
      const dir = { arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0], arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1] }[e.key.toLowerCase()];
      if (!dir) return false;
      e.preventDefault();
      to(state.x + dir[0] * 96, state.y + dir[1] * 96);
      return true;
    }

    $('roamAuto').onclick = () => { if (state) { state.manual = false; state.target = state.goal = null; state.wait = 0; } };
    pauseBtn.onclick = () => { if (state) { state.paused = !state.paused; pauseBtn.textContent = state.paused ? '继续' : '暂停'; state.last = 0; wake(); } };
    $('roamExit').onclick = stop;

    return { start, stop, to, key, ready, get active() { return !!state; } };
  })();

  // ===== Node Selection & Playback =====
  function renderLegend() {
    const legend = $('stageLegend');
    if (!legend) return;
    const isKb = isConstellationLike();
    const hasCrossLinks = Array.isArray(model?.raw?.links) && model.raw.links.some(l => l && l.relation !== 'spine_member');
    const items = isKb
      ? [
          ['dot checked', '已索引 / 核心'],
          ['dot knowledge', '知识与线索'],
          ['dot pending', '类别星簇'],
          ['dot boundary', '协议/仅元数据'],
          ...(hasCrossLinks ? [['legend-dash', '跨库关联']] : [])
        ]
      : [
          ['dot checked', '已展开'],
          ['dot knowledge', '知识线索'],
          ['dot pending', '待探索'],
          ['dot boundary', '其他/待核']
        ];
    legend.replaceChildren(...items.map(([cls, label]) => {
      const span = el('span');
      const icon = el('i', '', cls);
      span.append(icon, document.createTextNode(label));
      return span;
    }));
  }

  function renderDatasetMeta() {
    const box = $('datasetMeta');
    if (!box) return;
    const m = model?.raw?.meta;
    if (isCustomImport) {
      const extra = [];
      if (m?.total_kbs) extra.push(`${m.total_kbs} KBs`);
      if (m?.mode === 'sanitize' || String(m?.sanitization || '').includes('allowlist')) extra.push('sanitized');
      else if (m?.preset === 'constellation') extra.push('orbital');
      box.textContent = `${customLabel} · ${num(model?.nodes.length || 0)} 节点${extra.length ? ' · ' + extra.join(' · ') : ''}`;
    } else if (currentDataset === 'kb-constellation' && m) {
      box.textContent = `${m.total_kbs} KBs · ${num(m.raw_records)} raw / ${num(m.unique_records)} unique · metadata/protocol-only`;
    } else if (currentDataset === 'real-sanitized' && m) {
      box.textContent = `${num(m.source_total_dirs)} dirs · ${m.source_roots} roots · ${num(m.sample_nodes)} sample (${m.sample_zones} zones)`;
    } else {
      box.textContent = `轻量演示 · ${num(model?.nodes.length || 0)} 节点 · 5 座虚构群岛`;
    }
  }

  function renderNodeStrip() {
    const m = model?.raw?.meta;
    const isKb = isConstellationLike();
    if (!model || !selected || !model.byId.has(selected)) {
      if (isCustomImport) {
        $('nodeTitle').textContent = `${customLabel}（${num(model?.nodes.length || 0)} 节点 · 仅本机内存渲染）`;
      } else if (currentDataset === 'kb-constellation' && m) {
        $('nodeTitle').textContent = `12-KB Agent OS 知识星图（${m.total_kbs} KBs · metadata/protocol-only）`;
      } else if (currentDataset === 'real-sanitized' && m) {
        $('nodeTitle').textContent = `脱敏实扫版图（抽样自 ${num(m.source_total_dirs)} 目录 · ${m.source_roots} 根）`;
      } else {
        $('nodeTitle').textContent = '点击任意节点或小机器人查看详情';
      }
      $('nodeSub').textContent = isKb && !isCustomImport && m && m.raw_records
        ? `${num(m.raw_records)} raw / ${num(m.unique_records)} unique · ${m.dedup_overlap} 去重重叠 · ${m.cross_links} 跨库关联 · 轻盈伴游 · 扫盘按需启用`
        : model
          ? `当前展示 ${num(model.nodes.length)} 节点 · ${model.roots.length} 个根区 · 拖动旋转 / 滚轮缩放 / 点击「▷ 巡游」自由操控`
          : '';
      $('nodeFocusBtn').disabled = true;
      $('nodeStarBtn').disabled = true;
      $('nodeStarBtn').textContent = '☆ 收藏';
      return;
    }
    const n = model.byId.get(selected);
    const ev = model.events.get(selected);
    const saved = bookmarks.has(selected);
    if (isKb) {
      const extras = [];
      if (typeof n.records === 'number') extras.push(`${num(n.records)} records`);
      if (n.epistemic) extras.push(n.epistemic);
      if (n.count_bucket && typeof n.records !== 'number') extras.push(`规模 ${n.count_bucket}`);
      if (n.description) extras.push(n.description);
      else extras.push(`子树 ${num(model.sizes.get(n.id))} 节点`);
      $('nodeTitle').textContent = `${n.display_label || n.folder} · ${n.area}`;
      $('nodeSub').textContent = extras.join(' · ');
    } else {
      const prefix = currentDataset === 'real-sanitized' && !isCustomImport ? '脱敏路径 ' : '路径 ';
      const bucket = n.count_bucket ? ` · 规模 ${n.count_bucket}` : '';
      $('nodeTitle').textContent = `${n.folder} · ${n.area}`;
      $('nodeSub').textContent = `${prefix}${n.path}${bucket} · 第 #${ev.seq} 步由 ${ev.worker} 途经 · 子树 ${num(model.sizes.get(n.id))} 节点`;
    }
    $('nodeFocusBtn').disabled = false;
    $('nodeFocusBtn').textContent = focus === selected ? '返回全局' : '查看子树';
    $('nodeStarBtn').disabled = false;
    $('nodeStarBtn').textContent = saved ? '★ 已收藏' : '☆ 收藏';
  }

  function selectNode(id, center = false) {
    if (!model?.byId.has(id)) return;
    selected = id;
    treeFocus = id;
    recordVisit(id);
    reveal(id);
    if (center) {
      autoFit = false;
      if (mode === 'cover') setMode('graph');
      const p = geometry.pos.get(id);
      if (p) { cx = p.x; cy = p.y; cz = p.z; panX = panY = 0; zoom = Math.max(zoom, 0.85); }
    }
    renderNodeStrip();
    renderTree();
    baseKey = null;
    requestDraw();
  }

  function syncPlayback() {
    $('playBtn').textContent = playing ? '暂停' : '播放';
    $('roamBtn').disabled = !roamCtrl.ready();
  }

  function renderCursorUI() {
    if (!model) return;
    $('scrub').value = String(cursor);
    $('position').textContent = `${num(cursor)} / ${num(model.trail.length)}`;
    const e = model.trail[cursor - 1];
    $('eventLabel').textContent = e ? `#${e.seq} · ${e.worker} · ${nodeName(e.from)} → ${nodeName(e.to)}` : '起点';
    $('prevBtn').disabled = cursor <= 0;
    $('nextBtn').disabled = cursor >= model.trail.length;
    renderTree();
    renderCrewBar();
    renderNodeStrip();
  }

  function moveCursor(v, animate = false) {
    if (!model) return;
    const old = cursor;
    cursor = Math.max(0, Math.min(model.trail.length, v));
    following = cursor === model.trail.length;
    if (cursor < old || !animate) { trailField.clear(); pulses = []; }
    if (spiderActions && motionMode() !== 'quiet' && animate && cursor > old) {
      const now = performance.now();
      for (const e of model.trail.slice(Math.max(old, cursor - 24), cursor)) {
        pulses.push({ event: e, start: now });
        trailField.deposit(e, now, motionMode());
      }
      pulses = pulses.slice(-24);
    }
    refreshMatches();
    renderCursorUI();
    baseKey = null;
    requestDraw();
  }

  function renderCoverage() {
    if (!model) return;
    const isKb = isConstellationLike();
    const host = $('coverPanel');
    const m = model.raw?.meta;
    host.replaceChildren(
      el('h2', isKb ? (isCustomImport ? `${customLabel} · 分区分布` : '12-KB 知识星图分区分布') : '知识岛屿分布'),
      el('p', isKb && !isCustomImport
        ? '12 KBs · 6,581 raw / 6,458 unique · 123 去重重叠 · research-project-kb 与 experiment-kb 仅含元数据/协议。'
        : isKb && m?.epistemic_note
          ? String(m.epistemic_note)
          : '点击任意岛屿即可聚焦该分支，或在图谱视图中自由巡游。', 'muted')
    );
    const bars = el('div', '', 'cover-bars');
    for (const [area, c] of [...M.coverage(model)].sort((a, b) => (b[1][0] + b[1][1] + b[1][2]) - (a[1][0] + a[1][1] + a[1][2]))) {
      const row = el('div');
      const head = el('div', '', 'cover-row-head');
      const btn = el('button', area);
      btn.onclick = () => { focus = null; $('areaFilter').value = area; setMode('graph'); };
      head.append(btn, el('span', isKb ? `${num(c[0])} 已索引 · ${num(c[2])} 协议/仅元` : `${num(c[0])} 已探索 · ${num(c[1])} 待探索`, 'muted'));
      const track = el('div', '', 'cover-track');
      const total = Math.max(1, c[0] + c[1] + c[2]);
      ['i', 'em', 'strong'].forEach((tag, idx) => {
        const seg = el(tag);
        seg.style.width = `${(100 * c[idx]) / total}%`;
        track.append(seg);
      });
      row.append(head, track);
      bars.append(row);
    }
    const tiles = el('div', '', 'island-tiles');
    const tileIds = isKb && model.roots.length === 1 ? model.children.get(model.roots[0]) : model.roots;
    for (const id of tileIds) {
      const n = model.byId.get(id);
      const b = el('button', '', 'island-tile');
      const desc = isKb
        ? `${num(n.records || 0)} 条 · ${n.epistemic || 'metadata'}`
        : `${num(model.sizes.get(id))} 个节点 · 点击进入子树`;
      b.append(el('b', isKb ? (n.display_label || n.folder) : n.folder), el('small', desc));
      b.onclick = () => {
        $('areaFilter').value = '';
        $('search').value = '';
        focus = id;
        selected = id;
        setMode('graph');
      };
      tiles.append(b);
    }
    host.append(bars, tiles);
  }

  function setMode(next) {
    mode = next;
    roamCtrl.stop();
    for (const [id, v] of [['graphTab', 'graph'], ['coverTab', 'cover'], ['knowledgeTab', 'knowledge']]) {
      $(id).setAttribute('aria-pressed', String(mode === v));
    }
    $('coverPanel').hidden = mode !== 'cover';
    if (mode === 'cover') {
      $('graphGpu').hidden = true;
      renderCoverage();
    }
    $('clearFocusBtn').hidden = !focus || mode === 'cover';
    const m = model?.raw?.meta;
    const defaultLabel = isCustomImport
      ? `${customLabel} · ${num(model.nodes.length)} 节点`
      : currentDataset === 'kb-constellation' && m
        ? `12-KB 知识星图 · ${num(m.raw_records)} raw / ${num(m.unique_records)} unique`
        : currentDataset === 'real-sanitized' && m
          ? `脱敏实扫版图（抽样自 ${num(m.source_total_dirs)} 目录）`
          : '轻量演示 · 奇想群岛';
    $('viewLabel').textContent = mode === 'knowledge' ? '知识线索视图' : focus ? `${nodeName(focus)} · 子树` : defaultLabel;
    renderLegend();
    renderDatasetMeta();
    refreshMatches();
    renderTree();
    renderCrewBar();
    renderNodeStrip();
    syncPlayback();
    if (mode !== 'cover') fit();
  }

  function setDimension(v) {
    dimension = v === 3 ? 3 : 2;
    $('view2d').setAttribute('aria-pressed', String(dimension === 2));
    $('view3d').setAttribute('aria-pressed', String(dimension === 3));
    $('viewHint').textContent = dimension === 3 ? '拖动旋转 3D · 滚轮缩放' : '滚轮缩放 · 拖动平移';
    baseKey = null;
    drawSync();
  }

  function syncTouchBtn() {
    const b = $('touchToggle');
    b.hidden = spiderSkin !== 'spark';
    b.setAttribute('aria-pressed', String(touchEnabled));
    b.textContent = touchEnabled ? '触点动效：开' : '触点动效：关';
  }

  function selectDataset(kind) {
    currentDataset = kind === 'creative-demo'
      ? 'creative-demo'
      : kind === 'real-sanitized'
        ? 'real-sanitized'
        : 'kb-constellation';
    for (const btn of document.querySelectorAll('[data-dataset-pick]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.datasetPick === currentDataset));
    }
    const snap = currentDataset === 'kb-constellation' && KC
      ? KC.buildConstellationSnapshot()
      : currentDataset === 'real-sanitized' && SS
        ? SS.buildSanitizedSnapshot()
        : DG.createDemoSnapshot();
    loadSnapshot(snap, false);
  }

  for (const btn of document.querySelectorAll('[data-dataset-pick]')) {
    btn.onclick = () => selectDataset(btn.dataset.datasetPick);
  }

  // ===== Load Snapshot =====
  function loadSnapshot(raw, custom = false) {
    roamCtrl.stop();
    isCustomImport = custom;
    if (custom) {
      for (const btn of document.querySelectorAll('[data-dataset-pick]')) {
        btn.setAttribute('aria-pressed', 'false');
      }
    }
    model = M.snapshot(raw);
    geometry = M.projection(model);
    cursor = model.trail.length;
    following = true;
    playing = false;
    focus = null;
    selected = model.roots[0] || null;
    expanded = new Set(model.roots.slice(0, 1));
    matchCache = null;
    sceneCache = null;
    baseKey = null;
    miniRev = -1;

    const areaSel = $('areaFilter');
    areaSel.replaceChildren(
      new Option('全部分区', ''),
      ...[...new Set(model.nodes.map(n => n.area))].sort().map(v => new Option(v, v))
    );
    $('scrub').max = String(model.trail.length);
    $('resetDemoBtn').hidden = !custom;

    refreshMatches();
    setMode('graph');
    renderCursorUI();
    fit();
  }

  // ===== Canvas Pointer & Keyboard Interaction =====
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    autoFit = false;
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left - size.w / 2;
    const y = e.clientY - r.top - size.h / 2;
    const z = Math.max(0.12, Math.min(12, zoom * Math.exp(-e.deltaY * 0.0015)));
    panX = x - (x - panX) * z / zoom;
    panY = y - (y - panY) * z / zoom;
    zoom = z;
    requestDraw();
  }, { passive: false });

  canvas.onpointerdown = e => {
    if (e.button !== 0 || e.isPrimary === false || drag) return;
    drag = { id: e.pointerId, moved: false, x: e.clientX, y: e.clientY, px: panX, py: panY, yaw, pitch };
    canvas.setPointerCapture(e.pointerId);
  };

  canvas.onpointermove = e => {
    if (drag) {
      if (e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) <= 4) return;
      drag.moved = true;
      autoFit = false;
      if (dimension === 3 && !e.shiftKey) {
        yaw = drag.yaw + dx * 0.006;
        pitch = Math.max(-1.45, Math.min(1.45, drag.pitch + dy * 0.006));
      } else {
        panX = drag.px + dx;
        panY = drag.py + dy;
      }
      requestDraw();
      return;
    }
    const r = canvas.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    const mark = actionHitBoxes.find(b => mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h);
    if (mark) { canvas.title = mark.title; return; }
    const id = pointIndex().hit(mx, my);
    if (id !== hover) {
      hover = id;
      canvas.title = id ? nodeName(id) : '';
      requestDraw();
    }
  };

  canvas.onpointerleave = () => { if (hover) { hover = null; requestDraw(); } };
  canvas.onpointercancel = canvas.onlostpointercapture = e => { if (drag?.id === e.pointerId) drag = null; };
  canvas.onpointerup = e => {
    if (!drag || drag.id !== e.pointerId) return;
    const d = drag;
    drag = null;
    if (!d.moved && e.button === 0 && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) {
      const r = canvas.getBoundingClientRect();
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      const mark = actionHitBoxes.find(b => mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h);
      if (mark) {
        chosenActionKey = mark.key;
        selectNode(mark.id, true);
        renderCrewBar();
        return;
      }
      const id = pointIndex().hit(mx, my);
      if (roamCtrl.active) { roamCtrl.to(mx, my, id); return; }
      if (id) selectNode(id, false);
      else { selected = null; renderNodeStrip(); renderTree(); requestDraw(); }
    }
  };

  canvas.ondblclick = e => {
    if (roamCtrl.active) return;
    const r = canvas.getBoundingClientRect();
    const id = pointIndex().hit(e.clientX - r.left, e.clientY - r.top);
    if (id) { focus = id; selected = id; setMode('graph'); }
  };

  canvas.onkeydown = e => {
    if (roamCtrl.active && roamCtrl.key(e)) return;
    if (e.metaKey || e.ctrlKey || e.altKey || mode === 'cover') return;
    const dir = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (dir) {
      e.preventDefault();
      autoFit = false;
      const step = e.shiftKey ? 120 : 40;
      panX += step * dir[0];
      panY += step * dir[1];
      requestDraw();
    }
  };

  // Synchronous canvas redraw on resize (prevents blank flicker or aspect stretch)
  function handleStageResize() {
    if (activeView !== 'graph' || !model || mode === 'cover') return;
    resizeCanvas();
    if (autoFit) fit();
    else drawSync();
  }
  new ResizeObserver(handleStageResize).observe($('stage'));
  window.addEventListener('resize', handleStageResize);

  // ===== Controls Wiring =====
  $('graphTab').onclick = () => setMode('graph');
  $('coverTab').onclick = () => setMode('cover');
  $('knowledgeTab').onclick = () => setMode('knowledge');
  $('view2d').onclick = () => setDimension(2);
  $('view3d').onclick = () => setDimension(3);
  $('zoomIn').onclick = () => { autoFit = false; zoom = Math.min(12, zoom * 1.3); drawSync(); };
  $('zoomOut').onclick = () => { autoFit = false; zoom = Math.max(0.12, zoom / 1.3); drawSync(); };
  $('fitBtn').onclick = fit;
  $('minimapBtn').onclick = () => {
    showMinimap = !showMinimap;
    $('minimapBtn').setAttribute('aria-pressed', String(showMinimap));
    baseKey = null;
    drawSync();
  };
  $('roamBtn').onclick = () => roamCtrl.active ? roamCtrl.stop() : roamCtrl.start();
  $('clearFocusBtn').onclick = () => { focus = null; setMode('graph'); };

  $('search').oninput = () => { refreshMatches(); renderTree(); if (mode !== 'cover') fit(); };
  $('areaFilter').onchange = () => { refreshMatches(); renderTree(); if (mode !== 'cover') fit(); };
  $('collapseTree').onclick = () => { expanded.clear(); renderTree(); };

  $('spiderToggle').onclick = () => {
    spiderActions = !spiderActions;
    if (!spiderActions) roamCtrl.stop();
    $('spiderToggle').setAttribute('aria-pressed', String(spiderActions));
    $('spiderToggle').textContent = spiderActions ? '小机器人：开' : '小机器人：关';
    renderCrewBar();
    syncPlayback();
    drawSync();
  };

  $('motionPreset').onchange = () => {
    motionPreset = $('motionPreset').value;
    if (motionMode() === 'quiet') roamCtrl.stop();
    trailField.clear();
    pulses = [];
    starSprites.refresh();
    syncPlayback();
    drawSync();
  };

  $('touchToggle').onclick = () => {
    touchEnabled = !touchEnabled;
    starSprites.cancel();
    syncTouchBtn();
  };

  $('prevBtn').onclick = () => { playing = false; syncPlayback(); moveCursor(cursor - 1, false); };
  $('nextBtn').onclick = () => { playing = false; syncPlayback(); moveCursor(cursor + 1, true); };
  $('scrub').oninput = () => { playing = false; syncPlayback(); moveCursor(Number($('scrub').value), false); };
  $('playBtn').onclick = () => {
    if (!model) return;
    roamCtrl.stop();
    if (!playing && cursor >= model.trail.length) moveCursor(0, false);
    playing = !playing;
    acc = 0;
    syncPlayback();
    if (playing) requestDraw();
  };
  $('replayRecentBtn').onclick = () => {
    if (!model) return;
    roamCtrl.stop();
    moveCursor(Math.max(0, model.trail.length - 22), false);
    playing = true;
    acc = 0;
    syncPlayback();
    requestDraw();
  };

  $('nodeFocusBtn').onclick = () => {
    if (!selected) return;
    focus = focus === selected ? null : selected;
    setMode('graph');
  };
  $('nodeStarBtn').onclick = () => toggleBookmark(selected);

  // ===== Command Palette (⌘K) =====
  const cmdDlg = $('commandDialog');
  const cmdInput = $('commandInput');
  const cmdList = $('commandList');
  const cmdCount = $('commandCount');
  let cmdRows = [], cmdIdx = 0;

  function renderCmdResults() {
    const q = cmdInput.value.trim().toLowerCase();
    const items = [
      { kind: 'cmd', label: '▷ 开始 / 退出小蜘蛛巡游', sub: '在图谱中用鼠标或 WASD 自由操控', run: () => { setView('graph'); roamCtrl.active ? roamCtrl.stop() : roamCtrl.start(); } },
      { kind: 'cmd', label: '切换到 12-KB 知识星图 (332 节点)', sub: '12 KBs · 6,581 raw / 6,458 unique · metadata/protocol-only', run: () => { setView('graph'); selectDataset('kb-constellation'); } },
      { kind: 'cmd', label: '切换到脱敏实扫版图 (1,319 节点)', sub: '抽样自真实 46,046 目录 / 21 根扫描 · 严格白名单脱敏', run: () => { setView('graph'); selectDataset('real-sanitized'); } },
      { kind: 'cmd', label: '切换到轻量演示 (87 节点)', sub: '5 座轻量创意主题知识群岛', run: () => { setView('graph'); selectDataset('creative-demo'); } },
      { kind: 'cmd', label: '切换 2D / 3D 图谱视图', sub: '体验三维星图旋转', run: () => { setView('graph'); setDimension(dimension === 2 ? 3 : 2); } },
      { kind: 'cmd', label: '打开小机器人皮肤市场 (9款免费)', sub: '试穿小墨、星芒、极光水母、日蚀环、樱花与 4 款机器人', run: () => setView('skins') },
      { kind: 'cmd', label: '查看轻盈伴游边界与按需开关清单', sub: '扫描与后台能力默认待命，需要时命令行启用', run: () => setView('play-mode') },
      { kind: 'cmd', label: '切换浅色 / 深色主题', sub: 'Codex 灰浅色 · 高对比深色', run: () => applyTheme(theme === 'dark' ? 'light' : 'dark') }
    ];
    if (model) {
      for (const n of model.nodes) {
        items.push({ kind: 'node', label: n.folder, sub: `${n.area} · ${n.path}`, run: () => { setView('graph'); selectNode(n.id, true); } });
      }
    }
    cmdRows = items.filter(it => !q || it.label.toLowerCase().includes(q) || it.sub.toLowerCase().includes(q)).slice(0, 16);
    cmdIdx = 0;
    cmdList.replaceChildren();
    cmdRows.forEach((r, i) => {
      const b = el('button', '', 'dlg-item');
      b.type = 'button';
      b.setAttribute('aria-selected', String(i === 0));
      const main = el('span', '', 'dlg-item-main');
      main.append(el('strong', r.label), el('small', r.sub));
      b.append(main, el('span', r.kind === 'node' ? '节点' : '命令', 'muted'));
      b.onclick = () => { cmdDlg.close(); r.run(); };
      cmdList.append(b);
    });
    if (!cmdRows.length) cmdList.append(el('p', '没有找到匹配的节点或操作。', 'muted'));
    cmdCount.textContent = `${cmdRows.length} 条结果`;
  }

  function openCmd() {
    cmdInput.value = '';
    cmdDlg.showModal();
    renderCmdResults();
    cmdInput.focus();
  }
  cmdInput.oninput = renderCmdResults;
  cmdInput.onkeydown = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!cmdRows.length) return;
      cmdIdx = (cmdIdx + (e.key === 'ArrowDown' ? 1 : cmdRows.length - 1)) % cmdRows.length;
      [...cmdList.children].forEach((c, i) => c.setAttribute('aria-selected', String(i === cmdIdx)));
      cmdList.children[cmdIdx]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && cmdRows[cmdIdx]) {
      e.preventDefault();
      cmdDlg.close();
      cmdRows[cmdIdx].run();
    }
  };
  $('cmdOpenBtn').onclick = openCmd;
  $('cmdCloseBtn').onclick = () => cmdDlg.close();

  // ===== Footprints & Bookmarks Dialog =====
  const footDlg = $('footprintDialog');
  $('footprintBtn').onclick = () => {
    const body = $('footprintList');
    body.replaceChildren();
    const groups = [
      ['已收藏节点', [...bookmarks].reverse()],
      ['最近访问足迹', [...new Set(visitHistory.slice().reverse())]]
    ];
    for (const [title, ids] of groups) {
      body.append(el('div', title, 'muted'));
      let count = 0;
      for (const id of ids) {
        const n = model?.byId.get(id);
        if (!n) continue;
        const b = el('button', '', 'dlg-item');
        b.type = 'button';
        const main = el('span', '', 'dlg-item-main');
        main.append(el('strong', n.folder), el('small', n.path));
        b.append(main);
        b.onclick = () => { footDlg.close(); setView('graph'); selectNode(id, true); };
        body.append(b);
        count++;
      }
      if (!count) body.append(el('p', '暂无记录', 'muted'));
    }
    footDlg.showModal();
  };
  $('footprintCloseBtn').onclick = () => footDlg.close();

  // ===== Local Read-Only JSON Import & Sanitized Export (Pure Browser Memory) =====
  const SAFE_EXPORT_WORDS = new Set([
    'agent-hub', 'agents', 'api', 'app', 'apps', 'archive', 'assets', 'atlas',
    'audio', 'audio-fx', 'benchmarks', 'bin', 'build-pkg', 'catalog', 'charts',
    'cli', 'client', 'cmd', 'common', 'components', 'config', 'configs',
    'context-hub', 'context-press', 'core', 'css', 'data', 'dataset', 'datasets',
    'demos', 'design', 'doc', 'docs', 'documentation', 'domains', 'drafts',
    'eng-builds', 'engine', 'evals', 'evidence', 'examples', 'exports', 'figures',
    'fixtures', 'fonts', 'guides', 'hooks', 'i18n', 'icons', 'images', 'img',
    'instances', 'internal', 'js', 'kb-index', 'knowledge', 'layout', 'lenses',
    'lib', 'locales', 'media', 'migrations', 'models', 'modules', 'motion-lab',
    'notebooks', 'notes', 'open-source', 'outputs', 'packages', 'pages', 'papers',
    'pkg', 'plugins', 'presets', 'prompts', 'proto-spec', 'public', 'ref-projects',
    'references', 'registry', 'releases', 'renders', 'reports', 'research',
    'research-notes', 'routes', 'rsi-research', 'rules', 'runtime', 'samples',
    'sandbox-ws', 'schemas', 'scripts', 'server', 'services', 'shared', 'skills',
    'slides', 'source', 'spec-kit', 'specs', 'src', 'state', 'static', 'store',
    'styles', 'tables', 'templates', 'test', 'tests', 'themes', 'toolchains',
    'tools', 'tools-lib', 'types', 'ui', 'ui-assets', 'utils', 'video', 'viewer',
    'views', 'web', 'wiki', 'workflows', 'db', 'agent-os-kb-spine',
    'local-starmap-spine', 'kb-spine'
  ]);
  const SAFE_ANON_RE = /^(?:zone-[a-z]+|(?:project|workspace|kb|kb-topic|topic|guide|module|suite|bundle|artifact|draft|draft-set|output-set|research-notes|dir|pkg)-\d+|[a-z0-9]+(?:-[a-z0-9]+)*-kb)$/;
  const PRIVACY_LEAK_RE = /\/(?:Users|Volumes|private\/(?:var|tmp|etc))\b|file:\/\/|~\/|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|\b(?:sk-[A-Za-z0-9_-]{12,}|AIza[A-Za-z0-9_-]{12,}|gh[po]_[A-Za-z0-9]{12,}|github_pat_[A-Za-z0-9_]{12,}|xox[baprs]-[A-Za-z0-9-]{8,})|\b(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})\b|\b1[3-9]\d{9}\b/i;

  function stripOsPrefix(text) {
    const s = String(text || '').replace(/\\/g, '/').trim();
    const parts = s.split('/').filter(Boolean);
    const cleaned = parts.filter(p => !/^(?:Users|Volumes|private|var|tmp|etc|home|mnt|media|opt)$/i.test(p) && !/^[A-Za-z]:$/.test(p));
    return cleaned.join('/') || 'root';
  }

  function buildOrbitalGeometry(dirs, trail) {
    const byId = new Map(Object.entries(dirs));
    const children = new Map();
    const roots = [];
    for (const [id, n] of byId) {
      children.set(id, []);
      if (!n.parent_id || !byId.has(n.parent_id)) roots.push(id);
    }
    for (const [id, n] of byId) {
      if (n.parent_id && byId.has(n.parent_id)) children.get(n.parent_id).push(id);
    }
    const primary = roots[0] || null;
    if (!primary) return null;
    const pos = new Map();
    const golden = Math.PI * (3 - Math.sqrt(5));
    const hubs = roots.length > 1 ? roots : (children.get(primary) || []);
    pos.set(primary, [0, 0, 0]);
    const hubR = Math.max(220, Math.min(420, 120 + hubs.length * 24));
    hubs.forEach((hid, i) => {
      const ang = (Math.PI * 2 * i) / Math.max(1, hubs.length) - Math.PI / 2;
      const hx = Math.cos(ang) * hubR;
      const hy = Math.sin(ang) * hubR;
      const hz = Math.sin(i * 1.7) * 48;
      if (hid !== primary) pos.set(hid, [Math.round(hx * 10) / 10, Math.round(hy * 10) / 10, Math.round(hz * 10) / 10]);
      const queue = (children.get(hid) || []).map(c => [c, 1]);
      let idx = 0;
      for (let q = 0; q < queue.length; q++) {
        const [cid, depth] = queue[q];
        if (pos.has(cid)) continue;
        idx++;
        const a = ang + idx * golden;
        const rr = 34 + 14 * Math.sqrt(idx) + depth * 12;
        const base = pos.get(hid) || [0, 0, 0];
        pos.set(cid, [
          Math.round((base[0] + Math.cos(a) * rr) * 10) / 10,
          Math.round((base[1] + Math.sin(a) * rr) * 10) / 10,
          Math.round((base[2] + (depth * 22) * (idx % 2 ? 1 : -1)) * 10) / 10
        ]);
        for (const grand of children.get(cid) || []) queue.push([grand, depth + 1]);
      }
    });
    for (const e of trail) {
      if (!pos.has(e.to)) pos.set(e.to, [0, 0, 0]);
    }
    const maxR = Math.max(260, hubR + 180);
    return {
      schema: 1,
      regions: [[primary, 0, 0, Math.round(maxR * 10) / 10]],
      xyz: trail.map(e => pos.get(e.to) || [0, 0, 0])
    };
  }

  function fromFolderMapJson(parsed, label = '本地星图') {
    const rawDirs = parsed.dirs;
    const entries = Array.isArray(rawDirs)
      ? rawDirs.filter(d => d && typeof d === 'object').map((d, i) => [String(d.id || 'd-' + (i + 1)), d])
      : Object.entries(rawDirs || {}).filter(([, d]) => d && typeof d === 'object');
    if (!entries.length) throw new Error('foldermap JSON 中未发现有效目录节点');

    const MAX_BROWSER_NODES = 1200;
    const allMap = new Map(entries.map(([k, d]) => [String(d.id || k), { ...d, id: String(d.id || k) }]));
    const roots = [];
    const childMap = new Map();
    for (const [id, d] of allMap) {
      childMap.set(id, []);
      const pid = d.parent_id ? String(d.parent_id) : null;
      if (!pid || !allMap.has(pid) || pid === id) roots.push(id);
    }
    for (const [id, d] of allMap) {
      const pid = d.parent_id ? String(d.parent_id) : null;
      if (pid && allMap.has(pid) && pid !== id) childMap.get(pid).push(id);
    }

    // Balanced BFS sampling if huge
    const kept = [];
    const keptSet = new Set();
    const queue = roots.slice();
    while (queue.length && kept.length < MAX_BROWSER_NODES) {
      const id = queue.shift();
      if (keptSet.has(id) || !allMap.has(id)) continue;
      keptSet.add(id);
      kept.push(id);
      for (const c of childMap.get(id) || []) {
        if (!keptSet.has(c)) queue.push(c);
      }
    }

    const dirs = {};
    const edges = {};
    const trail = [];
    const needSpine = roots.filter(r => keptSet.has(r)).length > 1;
    const spineId = 'local-starmap-spine';
    const baseTime = Date.parse('2026-12-24T08:00:00.000Z');
    let seq = 0;

    if (needSpine) {
      dirs[spineId] = {
        id: spineId,
        folder: spineId,
        path: spineId,
        area: label,
        role: 'project',
        coverage: 'first_layer_checked',
        parent_id: null,
        evidence: 'imported_foldermap_spine'
      };
      edges[spineId] = { from: null, to: spineId, relation: 'seed_folder', evidence: 'imported_foldermap_spine' };
      trail.push({ seq: ++seq, from: null, to: spineId, relation: 'seed_folder', worker: '小蜘蛛-A', time: new Date(baseTime).toISOString(), run: 'import-1', evidence: 'imported_foldermap_spine' });
    }

    const links = [];
    for (const id of kept) {
      const d = allMap.get(id);
      const rawParent = d.parent_id ? String(d.parent_id) : null;
      const parentId = rawParent && keptSet.has(rawParent) && rawParent !== id
        ? rawParent
        : (needSpine ? spineId : null);
      const safePath = stripOsPrefix(d.path || d.folder || id);
      const safeFolder = stripOsPrefix(d.folder || safePath.split('/').pop() || id).split('/').pop() || id;
      const safeArea = stripOsPrefix(d.area || (rawParent ? 'Imported' : safeFolder)).split('/').pop() || label;
      const relation = parentId ? 'contains_folder' : 'seed_folder';
      dirs[id] = {
        id,
        folder: safeFolder,
        path: safePath,
        area: safeArea,
        role: typeof d.role === 'string' ? d.role : 'unclassified',
        coverage: typeof d.coverage === 'string' ? d.coverage : 'first_layer_checked',
        parent_id: parentId,
        evidence: typeof d.evidence === 'string' ? d.evidence : 'imported_foldermap',
        ...(typeof d.count_bucket === 'string' ? { count_bucket: d.count_bucket } : {})
      };
      edges[id] = { from: parentId, to: id, relation, evidence: dirs[id].evidence };
      trail.push({
        seq: ++seq,
        from: parentId,
        to: id,
        relation,
        worker: `小蜘蛛-${String.fromCharCode(65 + (seq % 6))}`,
        time: new Date(baseTime + seq * 60_000).toISOString(),
        run: 'import-1',
        evidence: dirs[id].evidence
      });
      if (needSpine && parentId === spineId) {
        links.push({ from: spineId, to: id, relation: 'spine_member', label: 'imported root' });
      }
    }

    return {
      dirs,
      edges,
      trail,
      runs: [{ id: 'import-1', started_at: new Date(baseTime).toISOString(), mode: 'browser_imported_foldermap' }],
      native_geometry: buildOrbitalGeometry(dirs, trail),
      ...(links.length ? { links } : {}),
      meta: {
        preset: 'constellation',
        source_schema: parsed.schema || 'foldermap',
        source_total_dirs: allMap.size,
        sample_nodes: kept.length + (needSpine ? 1 : 0),
        work_mode: false
      }
    };
  }

  function normalizeImportedJson(parsed, fallbackLabel = '本地星图') {
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('JSON 根节点必须是对象');
    }
    if (parsed.kind === 'spider-folders') {
      return DG.fromSpiderFoldersJson(parsed, fallbackLabel);
    }
    const hasExactSnapshot = parsed.dirs && !Array.isArray(parsed.dirs)
      && parsed.edges && !Array.isArray(parsed.edges)
      && Array.isArray(parsed.trail) && Array.isArray(parsed.runs);
    if (hasExactSnapshot) {
      try {
        M.snapshot(parsed);
        return parsed;
      } catch {}
    }
    if (parsed.dirs && (typeof parsed.dirs === 'object')) {
      return fromFolderMapJson(parsed, fallbackLabel);
    }
    throw new Error('不支持的 JSON 格式；请导入 export-constellation、foldermap.json 或 scan --demo JSON');
  }

  function buildSanitizedExport() {
    if (!model) return null;
    const rename = new Map();
    const areaMap = new Map();
    let dirSeq = 0;
    let zoneSeq = 0;
    const sanitizeToken = (raw, fallbackPrefix = 'dir') => {
      const cleaned = stripOsPrefix(raw).split('/').pop().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
      if (cleaned && (SAFE_EXPORT_WORDS.has(cleaned) || SAFE_ANON_RE.test(cleaned))) return cleaned;
      if (!rename.has(String(raw))) rename.set(String(raw), `${fallbackPrefix}-${String(++dirSeq).padStart(3, '0')}`);
      return rename.get(String(raw));
    };
    const sanitizeArea = raw => {
      const s = String(raw || '');
      if (/^Zone-[A-H]\b/.test(s) || /^[A-Za-z0-9 &_-]+$/.test(s) && !PRIVACY_LEAK_RE.test(s) && !/[/\\]/.test(s) && s.length <= 28) return s;
      if (!areaMap.has(s)) areaMap.set(s, `Zone-${String.fromCharCode(65 + (zoneSeq++ % 8))}`);
      return areaMap.get(s);
    };

    const dirs = {};
    const edges = {};
    const paths = new Map();
    const trail = model.trail.map(e => {
      const n = model.byId.get(e.to);
      const isRoot = !n.parent_id;
      const folder = isRoot && /^Zone-[A-H]\b/.test(n.folder)
        ? n.folder
        : sanitizeToken(n.folder, isRoot ? 'zone' : 'dir');
      const parentPath = n.parent_id ? (paths.get(n.parent_id) || 'root') : '';
      const path = parentPath ? `${parentPath}/${folder}` : folder;
      paths.set(n.id, path);
      dirs[n.id] = {
        id: n.id,
        folder,
        path,
        area: sanitizeArea(n.area),
        role: n.role || 'unclassified',
        coverage: n.coverage || 'first_layer_checked',
        parent_id: n.parent_id || null,
        evidence: 'sanitized_browser_export',
        ...(typeof n.count_bucket === 'string' ? { count_bucket: n.count_bucket } : {}),
        ...(typeof n.epistemic === 'string' ? { epistemic: n.epistemic } : {}),
        ...(typeof n.records === 'number' ? { records: n.records } : {})
      };
      edges[n.id] = { from: n.parent_id || null, to: n.id, relation: e.relation, evidence: 'sanitized_browser_export' };
      return {
        seq: e.seq,
        from: e.from || null,
        to: e.to,
        relation: e.relation,
        worker: `小蜘蛛-${String.fromCharCode(65 + (e.seq % 6))}`,
        time: e.time,
        run: e.run || 'export-1',
        evidence: 'sanitized_browser_export'
      };
    });

    const out = {
      dirs,
      edges,
      trail,
      runs: model.runs.length ? model.runs.map(r => ({ id: r.id, started_at: r.started_at, mode: 'sanitized_browser_export' })) : [{ id: 'export-1', started_at: new Date().toISOString(), mode: 'sanitized_browser_export' }],
      meta: {
        sanitized: true,
        sanitization: 'strict_allowlist_browser_export',
        work_mode: false,
        exported_at: new Date().toISOString(),
        sample_nodes: trail.length
      }
    };
    if (model.raw?.native_geometry?.schema === 1 && Array.isArray(model.raw.native_geometry.xyz) && model.raw.native_geometry.xyz.length === trail.length) {
      out.native_geometry = model.raw.native_geometry;
    }
    if (Array.isArray(model.raw?.links)) {
      out.links = model.raw.links
        .filter(l => l && dirs[l.from] && dirs[l.to])
        .map(l => ({
          from: l.from,
          to: l.to,
          relation: String(l.relation || 'link'),
          ...(typeof l.overlap === 'number' ? { overlap: l.overlap } : {}),
          ...(l.bidirectional ? { bidirectional: true } : {}),
          ...(typeof l.label === 'string' && !PRIVACY_LEAK_RE.test(l.label) ? { label: l.label } : {})
        }));
    }
    const json = JSON.stringify(out);
    if (PRIVACY_LEAK_RE.test(json)) {
      throw new Error('隐私自检未通过，已拦截导出');
    }
    return { out, json };
  }

  const fileInput = $('jsonImportInput');
  $('importJsonBtn').onclick = () => fileInput.click();
  $('resetDemoBtn').onclick = () => selectDataset(currentDataset);
  $('exportSanitizedBtn').onclick = () => {
    try {
      const built = buildSanitizedExport();
      if (!built) return;
      const blob = new Blob([built.json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `spidermap-sanitized-${built.out.trail.length}.json`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      $('nodeTitle').textContent = `已导出脱敏快照（${num(built.out.trail.length)} 节点）`;
      $('nodeSub').textContent = 'strict_allowlist_browser_export · 隐私自检 0 命中 · 可直接用于本地 play --data 或再次导入';
    } catch (err) {
      $('nodeTitle').textContent = '导出已拦截';
      $('nodeSub').textContent = err.message || '检测到潜在隐私特征，请改用 CLI export-constellation --mode sanitize';
    }
  };

  fileInput.onchange = async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const name = file.name.replace(/\.json$/i, '') || '本地星图';
      const snap = normalizeImportedJson(parsed, name);
      customLabel = parsed?.meta?.preset === 'constellation' ? '本地星图' : '已导入 JSON';
      loadSnapshot(snap, true);
      setView('graph');
    } catch (err) {
      $('nodeTitle').textContent = '无法解析该 JSON 文件';
      $('nodeSub').textContent = err.message || '请导入 export-constellation、foldermap.json 或 scan --demo JSON';
    }
  };

  // ===== Global Keyboard Shortcuts =====
  document.addEventListener('keydown', e => {
    if (e.isComposing || e.defaultPrevented) return;
    if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (cmdDlg.open) cmdDlg.close();
      else openCmd();
      return;
    }
    if (document.querySelector('dialog[open]') || e.target?.matches?.('input,select,textarea')) return;
    if (activeView === 'graph' && e.key.toLowerCase() === 'f') { e.preventDefault(); fit(); }
  });

  // ===== Skin Binding =====
  const skinBind = actors.bind($('spiderSkin'), (next, resizing) => {
    spiderSkin = next;
    syncTouchBtn();
    if (!resizing) for (const p of pulses) delete p.actor;
    renderCrewBar();
    baseKey = null;
    drawSync();
    if (marketApi) marketApi.syncWorn();
  });

  // ===== VIEW 2: Interactive 9-Skin Market =====
  marketApi = (() => {
    const names = new Map(actors.choices);
    const catalog = {
      inkling: ['#60a5fa', 0, '纯黑六触手灵体，按住任意触手拉长，松手弹性回弹；可调节中心圆 30%–100%。'],
      spark: ['#818cf8', 0, '四角渐变灵体，按住任意大角向外拉长或侧向弯曲，支持 5 套色系与 4–8 根小触须。'],
      aurora: ['#38bdf8', 0, '八缕流光触丝随发光伞盖轻柔舒展，像漂浮在星图里的一小片极光。'],
      eclipse: ['#fb923c', 0, '金色日冕与星环轨道环绕安静的暗面，拖动可让星环轻摆。'],
      bloom: ['#f472b6', 0, '双层五瓣动态樱花轻轻起伏，花心藏着一束暖光。'],
      glaze: ['#40afff', 0, '亮面彩釉八足机械伙伴，随 5 种角色自动切换专属装备。'],
      porcelain: ['#f59e0b', 2, '柔白陶瓷外壳，清晰衬托指南针、雷达、安全帽与书本装备。'],
      ink: ['#a78bfa', 3, '高对比经典描线风格，八足逆运动学关节一目了然。'],
      original: ['#38bdf8', 1, '保留最初的圆壳与面罩立绘，致敬 SpiderMap 第一代小蜘蛛。']
    };

    const FAV_KEY = 'spidermap-play-favorites-v1';
    const all = Object.keys(catalog);
    const cards = new Map();
    const modelCanvas = $('modelSkin');
    const roleSel = $('modelRole');
    const trialRange = $('trialCore');
    const habitatCanvas = $('habitat');
    let selectedSkin = 'inkling';
    let filter = 'all';
    let paused = reduced.matches;
    let who = actors.actor();
    let pointer = null;
    let sparkDraft = null;
    let trialDirty = false;
    let animFrame = 0, lastTs = 0;

    function readFavs() {
      try {
        const arr = JSON.parse(localStorage.getItem(FAV_KEY) || '[]');
        return new Set(Array.isArray(arr) ? arr.filter(id => names.has(id)) : []);
      } catch { return new Set(); }
    }
    let favs = readFavs();

    function paintHabitat(skin, tint) {
      const ratio = Math.min(devicePixelRatio || 1, 2);
      const w = habitatCanvas.width = Math.max(1, Math.round(habitatCanvas.clientWidth * ratio));
      const h = habitatCanvas.height = Math.max(1, Math.round(habitatCanvas.clientHeight * ratio));
      const c = habitatCanvas.getContext('2d');
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#131d36');
      g.addColorStop(0.55, '#0d1426');
      g.addColorStop(1, '#090d1a');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);

      const glow = c.createRadialGradient(w * 0.5, h * 0.34, 0, w * 0.5, h * 0.34, w * 0.55);
      glow.addColorStop(0, tint + '4a');
      glow.addColorStop(1, tint + '00');
      c.fillStyle = glow;
      c.fillRect(0, 0, w, h);

      let seed = 423;
      const rand = () => ((seed = seed * 16807 % 2147483647) / 2147483647);
      for (let i = 0; i < 120; i++) {
        const x = rand() * w, y = rand() * h * 0.78, r = ratio * (0.4 + rand() ** 3 * 1.6);
        c.fillStyle = '#e8f1ff';
        c.globalAlpha = 0.14 + rand() * 0.6;
        c.beginPath();
        c.arc(x, y, r, 0, Math.PI * 2);
        c.fill();
      }
      c.globalAlpha = 1;
    }

    function drawSkin(cv, id, roleIdx, actor, hero = false) {
      const c = cv.getContext('2d');
      const sz = cv.width;
      c.clearRect(0, 0, sz, sz);
      c.save();
      c.translate(sz / 2, sz / 2);
      if (id === 'original') {
        if (actionSprite.complete && actionSprite.naturalWidth) {
          c.drawImage(actionSprite, roleIdx * 96, 0, 96, 96, -sz / 2, -sz / 2, sz, sz);
        }
      } else {
        const roomy = hero && id === 'spark';
        if (roomy) actor.sparkLimit = 152;
        actors.paint(c, actor, id, actors.roles[roleIdx], sz * (roomy ? 0.8 : 0.92), 0, 2, false, null, hero ? trialRange.value : null);
      }
      c.restore();
    }

    function drawThumbnails() {
      for (const [id, card] of cards) {
        drawSkin(card.canvas, id, catalog[id][1], actors.actor(), false);
      }
      drawSkin($('wornCanvas'), spiderSkin, catalog[spiderSkin]?.[1] || 0, actors.actor(), false);
      $('wornName').textContent = names.get(spiderSkin) || '小墨';
    }

    function paintHero() {
      drawSkin(modelCanvas, selectedSkin, roleSel.selectedIndex, who, true);
    }

    function isRunning() {
      return activeView === 'skins' && !paused && !document.hidden && selectedSkin !== 'original';
    }

    function tick(now) {
      animFrame = 0;
      if (!isRunning()) return;
      if (now - lastTs >= 32) {
        lastTs = now;
        actors.step(who, now);
        paintHero();
      }
      animFrame = requestAnimationFrame(tick);
    }

    function syncMotion() {
      cancelAnimationFrame(animFrame);
      animFrame = 0;
      $('playSkinBtn').hidden = selectedSkin === 'original';
      $('playSkinBtn').textContent = paused ? '播放' : '暂停';
      const pullable = isRunning() && actors.spirit(selectedSkin);
      modelCanvas.classList.toggle('pullable', pullable);
      if (!pullable) releasePull();
      if (isRunning()) animFrame = requestAnimationFrame(tick);
    }

    function dragAt(x, y) {
      if (selectedSkin === 'spark') {
        who.spark.grab(SM.clamp(x / 0.8, -152, 152), SM.clamp(y / 0.8, -152, 152));
        return;
      }
      const reach = selectedSkin === 'inkling' ? 120 : 132;
      const d = Math.max(1, Math.hypot(x, y) / reach);
      const target = [x / d, y / d];
      if (who.ink.capture) who.ink.capture.target = target;
      else who.ink.grab(target);
    }

    function pointerToDrag(e) {
      const r = modelCanvas.getBoundingClientRect();
      dragAt(256 * ((e.clientX - r.left) / r.width - 0.5), 256 * ((e.clientY - r.top) / r.height - 0.5));
    }

    function releasePull() {
      pointer = null;
      who.ink.drop();
      who.spark.release();
    }

    modelCanvas.onpointerdown = e => {
      if (!isRunning() || !actors.spirit(selectedSkin) || !e.isPrimary || e.button !== 0) return;
      modelCanvas.setPointerCapture(e.pointerId);
      pointer = e.pointerId;
      pointerToDrag(e);
    };
    modelCanvas.onpointermove = e => { if (e.pointerId === pointer) pointerToDrag(e); };
    modelCanvas.onpointerup = modelCanvas.onpointercancel = modelCanvas.onlostpointercapture = releasePull;
    modelCanvas.onkeydown = e => {
      const v = { ArrowLeft: [-116, 0], ArrowRight: [116, 0], ArrowUp: [0, -116], ArrowDown: [0, 116] }[e.key];
      if (v && isRunning() && actors.spirit(selectedSkin) && pointer === null) {
        e.preventDefault();
        if (!e.repeat) who.spark.release();
        dragAt(...v);
      }
    };
    modelCanvas.onkeyup = e => { if (e.key.startsWith('Arrow') && pointer === null) releasePull(); };
    modelCanvas.onblur = releasePull;

    const sparkDirty = () => sparkDraft && JSON.stringify(sparkDraft) !== JSON.stringify(actors.readSpark());

    function syncEquipState() {
      const same = selectedSkin === spiderSkin && !(selectedSkin === 'spark' && sparkDirty()) && (selectedSkin !== 'inkling' || !trialDirty);
      $('equipBtn').disabled = same;
      $('equipBtn').textContent = same ? '✓ 已装备到图谱' : (selectedSkin === spiderSkin ? '应用当前调整' : '装备到图谱');
      $('trialCoreOut').textContent = trialRange.value + '%';
      $('marketStatus').textContent = same ? '当前造型已同步到 2D/3D 图谱与巡游模式' : '全部免费 · 装备后立即在图谱生效';
    }

    function matchesFilter(id, grp) {
      if (grp === 'saved') return favs.has(id);
      return grp === 'all' || actors.spirit(id) === (grp === 'spirit');
    }

    function renderGrid() {
      for (const btn of document.querySelectorAll('.market-filters button')) {
        const g = btn.dataset.group;
        btn.setAttribute('aria-pressed', String(g === filter));
        btn.querySelector('span').textContent = String(all.filter(id => matchesFilter(id, g)).length);
      }
      const visibleIds = all.filter(id => matchesFilter(id, filter));
      const grid = $('skinGrid');
      const useTwoCol = visibleIds.length > 0 && visibleIds.length !== 9 && visibleIds.length !== 6;
      const isOddMulti = visibleIds.length % 2 === 1 && visibleIds.length >= 3;
      grid.classList.toggle('cols-2', useTwoCol);
      grid.classList.toggle('odd-count', isOddMulti);
      const featureFirst = useTwoCol && isOddMulti;

      for (const [id, card] of cards) {
        const vis = visibleIds.includes(id);
        card.tile.hidden = !vis;
        card.tile.classList.toggle('first-visible', vis && id === visibleIds[0]);
        card.tile.classList.toggle('is-featured', featureFirst && id === visibleIds[0]);
        card.radio.checked = vis && id === selectedSkin;
        card.badge.hidden = id !== spiderSkin;
        const isFav = favs.has(id);
        card.heart.setAttribute('aria-pressed', String(isFav));
        card.heart.textContent = isFav ? '♥' : '♡';
      }
      $('noSkins').hidden = visibleIds.length > 0;
      const selFav = favs.has(selectedSkin);
      $('keepSkin').setAttribute('aria-pressed', String(selFav));
      $('keepSkin').textContent = selFav ? '♥' : '♡';
    }

    function choose(id) {
      releasePull();
      selectedSkin = id;
      who = actors.actor();
      const [tint, roleIdx, story] = catalog[id];
      roleSel.selectedIndex = roleIdx;
      roleSel.hidden = actors.spirit(id) && id !== 'inkling' && id !== 'spark';
      $('trySparkStyle').hidden = id !== 'spark';
      who.sparkStyle = sparkDraft;
      $('trialSize').hidden = id !== 'inkling';
      $('skinName').textContent = names.get(id);
      $('skinStory').textContent = story;
      paintHabitat(id, tint);
      renderGrid();
      syncEquipState();
      paintHero();
      syncMotion();
    }

    function toggleFav(id) {
      if (favs.has(id)) favs.delete(id);
      else favs.add(id);
      try { localStorage.setItem(FAV_KEY, JSON.stringify([...favs])); } catch {}
      renderGrid();
    }

    // Build all 9 tiles
    for (const id of all) {
      const tile = el('div', '', 'skin-tile');
      tile.style.setProperty('--tint', catalog[id][0]);
      const radio = el('input');
      radio.type = 'radio';
      radio.name = 'skinChoice';
      radio.id = 'skin-' + id;
      radio.value = id;
      radio.onchange = () => choose(id);

      const label = el('label');
      label.htmlFor = radio.id;
      const cv = el('canvas');
      cv.width = cv.height = 240;
      cv.setAttribute('aria-hidden', 'true');
      const cap = el('div', '', 'tile-caption');
      cap.append(el('strong', names.get(id)), el('small', actors.spirit(id) ? '可拖拽灵体' : '八足机器人'));
      label.append(cv, cap);

      const badge = el('span', '已装备', 'tile-badge');
      const heart = el('button', '♡', 'tile-heart');
      heart.type = 'button';
      heart.setAttribute('aria-label', '收藏 ' + names.get(id));
      heart.onclick = () => toggleFav(id);

      tile.append(radio, label, badge, heart);
      $('skinGrid').append(tile);
      cards.set(id, { tile, canvas: cv, radio, badge, heart });
    }

    for (const btn of document.querySelectorAll('.market-filters button')) {
      btn.onclick = () => { filter = btn.dataset.group; renderGrid(); };
    }
    $('resetFavFilter').onclick = () => { filter = 'all'; renderGrid(); };
    $('wornBtn').onclick = () => { filter = 'all'; trialDirty = false; sparkDraft = null; choose(spiderSkin); };
    $('keepSkin').onclick = () => toggleFav(selectedSkin);
    $('playSkinBtn').onclick = () => { paused = !paused; syncMotion(); };
    roleSel.onchange = paintHero;
    trialRange.oninput = () => { trialDirty = true; syncEquipState(); paintHero(); };
    trialRange.ondblclick = () => { trialRange.value = '60'; trialRange.oninput(); };

    actors.sparkEditor($('trySparkStyle'), () => sparkDraft || actors.readSpark(), draft => {
      who.sparkStyle = sparkDraft = draft;
      syncEquipState();
      paintHero();
    }, true, () => !paused);

    $('equipBtn').onclick = () => {
      if (selectedSkin === 'spark' && sparkDraft) actors.saveSpark(sparkDraft);
      skinBind.equip(selectedSkin, trialRange.value);
      trialDirty = false;
      who.sparkStyle = sparkDraft = null;
      drawThumbnails();
      renderGrid();
      syncEquipState();
    };

    new ResizeObserver(() => {
      if (activeView === 'skins') paintHabitat(selectedSkin, catalog[selectedSkin][0]);
    }).observe($('fitting'));

    drawThumbnails();
    choose('inkling');

    return {
      activate() {
        paintHabitat(selectedSkin, catalog[selectedSkin][0]);
        drawThumbnails();
        paintHero();
        syncMotion();
      },
      syncWorn() {
        drawThumbnails();
        renderGrid();
        syncEquipState();
      },
      onSpriteLoad() {
        drawThumbnails();
        paintHero();
      }
    };
  })();

  // ===== Copy Command Buttons on Boundary View =====
  for (const btn of document.querySelectorAll('[data-copy-cmd]')) {
    btn.onclick = async () => {
      const text = btn.dataset.copyCmd;
      try {
        await navigator.clipboard.writeText(text);
        const orig = btn.textContent;
        btn.textContent = '已复制';
        setTimeout(() => { btn.textContent = orig; }, 1400);
      } catch {
        btn.textContent = '请手动复制';
      }
    };
  }

  // ===== Boot =====
  applyTheme(theme, false);
  selectDataset('kb-constellation');
  syncTouchBtn();

  // Loopback-only auto-load when launched via `python3 -B spidermap.py play --data <file.json>`
  // Skipped on GitHub Pages / remote hosts / local file URLs so zero failed network requests occur there.
  (async () => {
    const isLoopback = /^https?:$/.test(location.protocol)
      && /^(?:127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname);
    if (!isLoopback) return;
    try {
      const modeRes = await fetch('/api/mode', { cache: 'no-store' });
      if (!modeRes.ok) return;
      const modeInfo = await modeRes.json();
      if (!modeInfo || modeInfo.custom_data_available !== true) return;
      const dataRes = await fetch('/api/custom-data', { cache: 'no-store' });
      if (!dataRes.ok) return;
      const payload = await dataRes.json();
      const snap = normalizeImportedJson(payload, '本地星图');
      customLabel = '本地星图';
      loadSnapshot(snap, true);
    } catch {}
  })();

  const initialHash = location.hash.replace(/^#/, '');
  const initialQuery = new URLSearchParams(location.search).get('view');
  if (initialQuery === 'skins' || initialHash === 'skins') setView('skins', false);
  else if (initialHash === 'play-mode' || initialHash === 'boundary') setView('play-mode', false);
  else setView('graph', false);

  window.addEventListener('hashchange', () => {
    const h = location.hash.replace(/^#/, '');
    if (validViews.has(h)) setView(h, false);
  });
})();
