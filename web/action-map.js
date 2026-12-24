/* Play-mode robot placement, friendly role labels, and Spark touch-target helpers. */
(function(root){
  'use strict';
  const palette={
    Explorer:'#4f8ef7',
    Sentinel:'#2cb1d4',
    Maintainer:'#e5983b',
    'Knowledge Worker':'#9b7ce8',
    'Agent Scout':'#e86593'
  };
  const roleNames={
    Explorer:'漫游探索者',
    Sentinel:'星环守望者',
    Maintainer:'齿轮维修员',
    'Knowledge Worker':'图鉴编织者',
    'Agent Scout':'信号领航员'
  };
  const stateNames={
    last_discovery:'图谱漫游',
    replay_record:'轨迹回放',
    checking:'巡游观察',
    last_observation:'安静停留',
    ready:'自由待命',
    disabled:'已休眠',
    listening:'轻声聆听',
    last_notification:'星标停靠',
    periodic_only:'慢速巡航',
    waiting_review:'翻阅图鉴',
    idle_no_review:'自由发呆',
    catalog_ready:'漫游打卡',
    idle_no_candidate:'原地打盹',
    unknown:'自由漫游'
  };
  const rank={checking:0,waiting_review:1,last_notification:2,last_observation:3,last_discovery:4,replay_record:4,catalog_ready:5};

  function lastAt(rows,cursor,allowed){
    let lo=0,hi=rows.length;
    while(lo<hi){const m=(lo+hi)>>>1;if(rows[m].seq<=cursor)lo=m+1;else hi=m;}
    for(let i=lo-1;i>=0;i--)if(allowed(rows[i].to))return rows[i];
    return null;
  }

  const workerRoleMap=['Explorer','Sentinel','Maintainer','Knowledge Worker','Agent Scout'];

  function workers(model,cursor,allowed,following,limit=12){
    const out=[];
    let idx=0;
    for(const [worker,events] of model.workers){
      const e=lastAt(events,cursor,allowed);
      const role=workerRoleMap[idx%workerRoleMap.length];
      idx++;
      if(!e)continue;
      const n=model.byId.get(e.to);
      let owner=n;
      while(owner&&!['project','project_or_workspace_candidate'].includes(owner.role))owner=model.byId.get(owner.parent_id);
      out.push({
        key:'explorer:'+worker,
        role,
        worker,
        state:following?'last_discovery':'replay_record',
        node_id:e.to,
        observed_at:e.time,
        seq:e.seq,
        location:{
          node_id:e.to,
          folder:n.folder,
          project_id:owner?.id||null,
          project_name:owner?.folder||null,
          area:n.area,
          discovery_seq:e.seq
        }
      });
    }
    return out.sort((a,b)=>b.seq-a.seq).slice(0,limit);
  }

  function rows(model,cursor,allowed,following,role,expanded){
    const w=workers(model,cursor,allowed,following);
    const filtered=w.filter(r=>role==='all'||r.role===role);
    const shown=expanded?filtered:filtered.slice(0,5);
    return {entries:shown,totalWorkers:filtered.length,shownWorkers:shown.length};
  }

  function overlaps(a,b){return a.x<b.x+b.w+3&&a.x+a.w+3>b.x&&a.y<b.y+b.h+3&&a.y+a.h+3>b.y;}

  function place(anchors,width,height,labels=[]){
    const out=[],used=labels.slice(),max=10;
    for(const {px,py} of anchors.slice(0,12)){
      if(Number.isFinite(px)&&Number.isFinite(py))used.push({x:px-6,y:py-6,w:12,h:12});
    }
    if(width<110||height<100)return out;
    for(const a of [...anchors].sort((a,b)=>(rank[a.state]??9)-(rank[b.state]??9))){
      if(out.length>=max||!Number.isFinite(a.px)||!Number.isFinite(a.py)||a.px<0||a.px>width||a.py<0||a.py>height)continue;
      const w=Math.min(Math.max(92,a.w||112),Math.max(92,width-16)),h=32;
      const offsets=[[12,-h-11],[12,10],[-w-12,-h-11],[-w-12,10],[-w/2,-h-24],[-w/2,24],[25,-h-32],[-w-25,-h-32],[25,35],[-w-25,35]];
      for(const r of [52,92,132,172])for(const x of [12,-w-12,-w/2,53,-w-53])
        offsets.push([x,-h-r],[x,r]);
      for(const [dx,dy] of offsets){
        const b={x:Math.max(5,Math.min(width-w-5,a.px+dx)),y:Math.max(44,Math.min(height-h-30,a.py+dy)),w,h};
        if(b.y<44||b.y+h>height-24||used.some(x=>overlaps(b,x)))continue;
        used.push(b);out.push({...a,...b});break;
      }
    }
    return out;
  }

  function touchTarget(origin,boxes,points,width,height,eligible,previous){
    const {sx,sy,flip}=origin;
    let best=null,score=Infinity;
    for(const p of points){
      const dx=p.x-sx,dy=p.y-sy,d=Math.hypot(dx,dy);
      if(p.x<12||p.x>width-12||p.y<50||p.y>height-38||d<25||d>92)continue;
      if((flip?-dx:dx)>Math.abs(dy)*.53||!eligible(p.id))continue;
      const rankScore=(p.id===previous?80:0)+(p.id===origin.node_id?24:0)+Math.abs(d-54);
      if(rankScore>=score)continue;
      const blocked=boxes.some(b=>{
        if(p.x>b.x-6&&p.x<b.x+b.w+6&&p.y>b.y-6&&p.y<b.y+b.h+6)return true;
        if(b.key===origin.key)return false;
        for(let step=1;step<=8;step++){
          const x=sx+dx*step/9,y=sy+dy*step/9;
          if(x>b.x-6&&x<b.x+b.w+6&&y>b.y-6&&y<b.y+b.h+6)return true;
        }
        return false;
      });
      if(!blocked){best={id:p.id,dx,dy};score=rankScore;}
    }
    return best;
  }

  const api={palette,roleNames,stateNames,lastAt,workers,rows,place,touchTarget};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else root.SpiderActions=api;
})(typeof globalThis!=='undefined'?globalThis:this);
