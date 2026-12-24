/* Deterministic, read-only projection of a committed directory snapshot. */
(function (root) {
  'use strict';
  const C = {checked:'first_layer_checked', pending:'discovered_not_entered'};
  const labels = {first_layer_checked:'已展开',discovered_not_entered:'待探索',excluded_conversation_scope:'已排除',knowledge_candidate:'知识候选',documentation:'文档目录',project:'已知工程',project_or_workspace_candidate:'工程候选'};
  const isKnowledge = n => n.role === 'knowledge_candidate' || n.role === 'documentation';
  const status = n => n.coverage === C.checked ? 0 : n.coverage === C.pending ? 1 : 2;
  function snapshot(raw) {
    if (!raw || !raw.dirs || !raw.edges || !Array.isArray(raw.trail) || !Array.isArray(raw.runs)) throw Error('invalid snapshot shape');
    const nodes = Object.values(raw.dirs), byId = new Map(), children = new Map(), roots = [], events = new Map(), workers = new Map();
    for (const n of nodes) {
      if (!n || typeof n.id !== 'string' || raw.dirs[n.id] !== n || byId.has(n.id) || typeof n.folder !== 'string' || typeof n.path !== 'string' || typeof n.area !== 'string' || typeof n.coverage !== 'string') throw Error('invalid directory');
      byId.set(n.id,n); children.set(n.id,[]);
    }
    for (const n of nodes) {
      if (n.parent_id == null) roots.push(n.id);
      else { if (!byId.has(n.parent_id) || n.parent_id === n.id) throw Error('invalid parent'); children.get(n.parent_id).push(n.id); }
    }
    if (raw.trail.length !== nodes.length || Object.keys(raw.edges).length !== nodes.length) throw Error('inconsistent map counts');
    const edges=new Map(); for(const e of Object.values(raw.edges)){if(!e||edges.has(e.to))throw Error('duplicate edge');edges.set(e.to,e);}
    for (let i=0;i<raw.trail.length;i++) {
      const e=raw.trail[i], n=byId.get(e?.to), edge=edges.get(e?.to);
      if (!n || e.seq!==i+1 || events.has(e.to) || (e.from??null)!==(n.parent_id??null) || (e.from&&!events.has(e.from)) || !edge || edge.from!==e.from || edge.relation!==e.relation || (e.relation!==(e.from?'contains_folder':'seed_folder')) || typeof e.worker!=='string' || !Number.isFinite(Date.parse(e.time))) throw Error('invalid discovery event');
      events.set(e.to,e); if(!workers.has(e.worker))workers.set(e.worker,[]);workers.get(e.worker).push(e);
    }
    const order=(a,b)=>events.get(a).seq-events.get(b).seq;
    roots.sort(order); for(const a of children.values())a.sort(order);
    const branch=new Map(), seed=new Map(), depth=new Map(), sizes=new Map();
    for(const id of roots){const queue=[[id,id,0]];for(let i=0;i<queue.length;i++){const [k,b,d]=queue[i];if(depth.has(k))throw Error('cycle');depth.set(k,d);seed.set(k,id);branch.set(k,b);for(const child of children.get(k))queue.push([child,d===0?child:b,d+1]);}for(let i=queue.length-1;i>=0;i--){const k=queue[i][0];sizes.set(k,1+children.get(k).reduce((s,c)=>s+sizes.get(c),0));}}
    if(depth.size!==nodes.length)throw Error('unreachable node');
    return {raw,nodes,byId,children,roots,events,workers,branch,seed,depth,sizes,trail:raw.trail,runs:raw.runs};
  }
  const golden=Math.PI*(3-Math.sqrt(5));
  function layout(m,prior=null){
    const pos=new Map(), regions=new Map(), members=new Map();
    for(const n of m.nodes){const b=m.branch.get(n.id);if(n.id!==b){if(!members.has(b))members.set(b,[]);members.get(b).push(n);}}
    // Largest two root regions get the main row; stable centers survive subsequent commits.
    const ordered=[...m.roots].sort((a,b)=>m.sizes.get(b)-m.sizes.get(a)||m.events.get(a).seq-m.events.get(b).seq);
    let x=0; const large=ordered.slice(0,2);
    for(const id of large){const r=Math.max(220,75*Math.sqrt(m.children.get(id).length+1)+180);const old=prior?.regions.get(id);regions.set(id,old?{...old,r}: {x:x+r,y:0,r});x+=r*2+180;}
    let smallX=0; const bigR=Math.max(400,...large.map(id=>regions.get(id).r));
    for(const id of ordered.slice(2)){const r=Math.max(150,75*Math.sqrt(m.children.get(id).length+1)+90);const old=prior?.regions.get(id);regions.set(id,old?{...old,r}:{x:smallX+r,y:bigR+r+160,r});smallX+=r*2+150;}
    if(prior){let right=Math.max(0,...[...prior.regions.values()].map(v=>v.x+v.r));for(const id of m.roots)if(!prior.regions.has(id)){const r=regions.get(id).r;regions.set(id,{x:right+r+180,y:0,r});right+=2*r+180;}}
    for(const id of m.roots){const r=regions.get(id);pos.set(id,{x:r.x,y:r.y,z:0});const branches=m.children.get(id);branches.forEach((b,i)=>{const a=i*golden,rad=75*Math.sqrt(i+1);const bp={x:r.x+Math.cos(a)*rad,y:r.y+Math.sin(a)*rad,z:45};pos.set(b,bp);const descendants=(members.get(b)||[]).sort((a,b)=>m.events.get(a.id).seq-m.events.get(b.id).seq);descendants.forEach((n,j)=>{const t=(j+1)*golden,rr=11*Math.sqrt(j+1);pos.set(n.id,{x:bp.x+rr*Math.cos(t),y:bp.y+rr*Math.sin(t),z:45+24*(m.depth.get(n.id)-1)});});});}
    return {pos,regions};
  }
  // The native projection is indexed by verified discovery order. Keep prior centers and positions on append.
  function nativeLayout(m,prior=null){
    const g=m.raw.native_geometry;if(!g||g.schema!==1||!Array.isArray(g.xyz)||g.xyz.length!==m.trail.length||!Array.isArray(g.regions)||g.regions.length!==m.roots.length)return null;
    const regions=new Map(),nativeRegions=new Map(),pos=new Map(),rootSet=new Set(m.roots);let right=prior?Math.max(0,...[...prior.regions.values()].map(v=>v.x+v.r)):0;
    for(const v of g.regions){if(!Array.isArray(v)||v.length!==4||!rootSet.has(v[0])||nativeRegions.has(v[0])||!v.slice(1).every(Number.isFinite)||v[3]<=0)return null;const [id,x,y,r]=v;nativeRegions.set(id,{x,y,r});const old=prior?.regions.get(id);if(old)regions.set(id,{x:old.x,y:old.y,r});else if(prior){regions.set(id,{x:right+r+180,y:0,r});right+=2*r+180;}else regions.set(id,{x,y,r});}
    for(let i=0;i<m.trail.length;i++){const v=g.xyz[i],id=m.trail[i].to;if(!Array.isArray(v)||v.length!==3||!v.every(Number.isFinite))return null;const seed=m.seed.get(id),n=nativeRegions.get(seed),r=regions.get(seed);if(!n||!r)return null;const old=prior?.pos.get(id);pos.set(id,old||{x:v[0]+r.x-n.x,y:v[1]+r.y-n.y,z:v[2]});}
    return {pos,regions,engine:'Rust'};
  }
  function projection(m,prior=null){return nativeLayout(m,prior)||{...layout(m,prior),engine:'JS'};}
  function applyDelta(raw,d,base,target){
    if(!raw||!d||d.kind!=='delta-v1'||d.base!==base||d.tag!==target||d.from_seq!==raw.trail.length||d.from_runs!==raw.runs.length)throw Error('delta base mismatch');
    if(!d.dirs||Array.isArray(d.dirs)||!d.edges||Array.isArray(d.edges)||!Array.isArray(d.trail)||!Array.isArray(d.runs)||!d.counts||!d.geometry)throw Error('invalid delta');
    for(const [id,n] of Object.entries(d.dirs)){const old=raw.dirs[id];if(old&&['id','path','parent_id'].some(k=>old[k]!==n[k]))throw Error('delta directory identity changed');}
    const next={dirs:{...raw.dirs,...d.dirs},edges:{...raw.edges,...d.edges},trail:raw.trail.concat(d.trail),runs:raw.runs.concat(d.runs)};
    if(d.geometry.mode==='replace'){if(d.geometry.value)next.native_geometry=d.geometry.value;}
    else if(d.geometry.mode==='append'&&raw.native_geometry?.schema===d.geometry.schema&&Array.isArray(d.geometry.xyz)&&Array.isArray(d.geometry.regions)){next.native_geometry={schema:d.geometry.schema,regions:d.geometry.regions,xyz:raw.native_geometry.xyz.concat(d.geometry.xyz)};}
    else throw Error('invalid delta geometry');
    for(const k of ['dirs','edges','trail','runs'])if((Array.isArray(next[k])?next[k].length:Object.keys(next[k]).length)!==d.counts[k])throw Error('delta count mismatch');
    return next;
  }
  function compatible(old,next){return !old || (old.trail.length<=next.trail.length&&old.trail.every((e,i)=>{const v=next.trail[i];return v.seq===e.seq&&v.to===e.to&&v.from===e.from&&v.worker===e.worker&&v.time===e.time&&v.run===e.run&&v.relation===e.relation;}));}
  function coverage(m){const groups=new Map();for(const n of m.nodes){const key=n.area;if(!groups.has(key))groups.set(key,[0,0,0]);groups.get(key)[status(n)]++;}return groups;}
  function matching(m,filters,cursor){const q=(filters.q||'').trim().toLowerCase();return m.nodes.filter(n=>m.events.get(n.id).seq<=cursor&&(!filters.area||n.area===filters.area)&&(!filters.coverage||n.coverage===filters.coverage)&&(!filters.knowledge||isKnowledge(n))&&(!q||n.path.toLowerCase().includes(q)||n.folder.toLowerCase().includes(q)));}
  function ancestors(m,id){const out=[];while(m.byId.has(id)){out.push(id);id=m.byId.get(id).parent_id;}return out;}
  function scene(m,ids,detail,selected,pulseIds=[]){const out=new Set(), own=new Set(ids);for(const id of own){out.add(detail?id:m.branch.get(id));out.add(m.seed.get(id));}for(const id of [selected,...pulseIds])if(id&&own.has(id))for(const k of ancestors(m,id))out.add(k);return out;}
  // World-space index for viewport culling; nodes/edges remain exact and searchable.
  function spatialIndex(pos,ids){
    let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity,count=0;
    for(const id of ids){const p=pos.get(id);if(!p)continue;count++;minX=Math.min(minX,p.x);minY=Math.min(minY,p.y);maxX=Math.max(maxX,p.x);maxY=Math.max(maxY,p.y);}
    const span=Math.max(1,maxX-minX,maxY-minY),cell=Math.max(8,span/Math.max(1,Math.sqrt(count/24))),buckets=new Map();
    for(const id of ids){const p=pos.get(id);if(!p)continue;const key=`${Math.floor(p.x/cell)},${Math.floor(p.y/cell)}`;let b=buckets.get(key);if(!b)buckets.set(key,b=[]);b.push(id);}
    return {count,cell,buckets,bounds:{minX,minY,maxX,maxY},covers(x0,y0,x1,y1){return count>0&&x0<=minX&&y0<=minY&&x1>=maxX&&y1>=maxY;},query(x0,y0,x1,y1){
      const out=new Set();if(!count)return out;
      x0=Math.max(x0,minX);x1=Math.min(x1,maxX);y0=Math.max(y0,minY);y1=Math.min(y1,maxY);if(x1<x0||y1<y0)return out;
      const a=Math.floor(x0/cell),b=Math.floor(x1/cell),c=Math.floor(y0/cell),d=Math.floor(y1/cell);
      const add=items=>{for(const id of items){const p=pos.get(id);if(p.x>=x0&&p.x<=x1&&p.y>=y0&&p.y<=y1)out.add(id);}};
      if((b-a+1)*(d-c+1)>buckets.size*2){add(ids);return out;}
      for(let y=c;y<=d;y++)for(let x=a;x<=b;x++){const items=buckets.get(`${x},${y}`);if(items)add(items);}
      return out;
    }};
  }
  function hitIndex(points,cell=24){const buckets=new Map();for(const p of points){const key=`${Math.floor(p.x/cell)},${Math.floor(p.y/cell)}`;let b=buckets.get(key);if(!b)buckets.set(key,b=[]);b.push(p);}return {
   // Reuse the hit-test buckets. Inspect only a bounded sample of dense cells.
   *near(x,y,radius){
    for(let j=Math.floor((y-radius)/cell);j<=Math.floor((y+radius)/cell);j++){
     for(let i=Math.floor((x-radius)/cell);i<=Math.floor((x+radius)/cell);i++){
      const bucket=buckets.get(i+','+j);if(!bucket)continue;
      for(let k=bucket.length-1;k>=Math.max(0,bucket.length-16);k--){
       const p=bucket[k];if((p.x-x)**2+(p.y-y)**2<=radius*radius)yield p;
      }
     }
    }
   },
   hit(x,y){let best=null,dist=Infinity;const a=Math.floor(x/cell),b=Math.floor(y/cell);for(let j=b-1;j<=b+1;j++)for(let i=a-1;i<=a+1;i++)for(const p of buckets.get(`${i},${j}`)||[]){const d=(x-p.x)**2+(y-p.y)**2;if(d<p.r*p.r&&d<dist){best=p.id;dist=d;}}return best;}};}
  function aggregate(m,ids,focus=null){const out=new Set(),memo=new Map(),limit=focus?m.depth.get(focus)+1:1;
    function representative(id){const original=id,chain=[];while(m.depth.get(id)>limit&&!memo.has(id)){chain.push(id);id=m.byId.get(id).parent_id;}const rep=memo.get(id)||id;for(const k of chain)memo.set(k,rep);memo.set(original,rep);return rep;}
    for(const id of ids){const rep=representative(id);for(const k of ancestors(m,rep)){if(out.has(k))break;out.add(k);}}return out;
  }
  const api={C,labels,status,isKnowledge,snapshot,layout,projection,nativeLayout,applyDelta,compatible,coverage,matching,ancestors,scene,spatialIndex,hitIndex,aggregate};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.SpiderModel=api;
})(globalThis);
