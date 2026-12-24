"""Adaptive folder-frontier scheduler. Does not access the filesystem."""
import math
from pathlib import PurePath

DECAY=0.75
LIMIT=8.0

def bucket(path):
    p=PurePath(path)
    # Scope reinforcement to one project under a workspace area, not the entire disk.
    if len(p.parts)>=5 and p.parts[1]=="Volumes":
        return str(PurePath(*p.parts[:5]))
    return str(PurePath(*p.parts[:4]))

def strength(table, key, tick):
    q=table.get(key, {})
    return float(q.get('level',0))*DECAY**max(0,tick-int(q.get('tick',tick)))

def route(row, rank):
    if rank(row)[0]<4:
        return 'knowledge'
    if row['role'] in ('project','project_or_workspace_candidate','source_code') or rank(row)[0]==4:
        return 'engineering'
    return 'unclassified'

def pick(rows, budget, *, rank, trail_order, signals, tick):
    if budget<=0:return []
    remaining={r['id']:r for r in rows}
    selected=[]; counts={}
    def by_age(x):
        return trail_order.get(x['id'],10**12),x['path']
    def use(x,reason):
        del remaining[x['id']]
        b=bucket(x['path']);counts[b]=counts.get(b,0)+1
        selected.append((x,reason))
    # Deterministic exploration: at least one of every three slots, rounded up.
    # Oldest globally among this disk wins regardless of score.
    for _ in range(min(len(remaining), math.ceil(budget/3))):
        use(min(remaining.values(),key=by_age),'oldest_frontier')
    # Use remaining slots in alternating route preference. On empty routes, lend the slot.
    prefer=('knowledge','engineering') if tick%2==0 else ('engineering','knowledge')
    for i in range(budget-len(selected)):
        if not remaining:break
        options=list(remaining.values())
        spread=[x for x in options if counts.get(bucket(x['path']),0)<2]
        if spread:options=spread
        role=prefer[i%2]
        group=[x for x in options if route(x,rank)==role]
        pool=group or options
        def score(x):
            b=bucket(x['path']);prior=4/(1+rank(x)[0])
            learned=strength(signals,b,tick)
            return -(prior+learned-1.25*counts.get(b,0)),by_age(x)
        use(min(pool,key=score),('route_'+role) if group else 'cross_route_fallback')
    return selected

def reward(table, parent_path, classes, status, tick):
    b=bucket(parent_path)
    points=min(4, classes.get('knowledge_candidate',0)*2.0)+min(2,classes.get('documentation',0))*0.8
    points+=min(1,classes.get('source_code',0))*0.35
    # Missing permission or a truncated listing is not evidence that the branch is empty.
    if status not in ('first_layer_checked','budget_capped'):return 0
    if status=='budget_capped' and points==0:return 0
    value=round(min(LIMIT,strength(table,b,tick)+points),5)
    table[b]={'level':value,'tick':tick}
    return points

def pick_hybrid(rows,budget,*,rank,trail_order,signals,tick):
    """Keep most legacy priority. Leave one quiet-route slot per large batch."""
    if budget<=0 or not rows:return []
    ordered=sorted({x['id']:x for x in rows}.values(),key=rank)
    if len(ordered)<=budget:return [(x,'static_primary') for x in ordered]
    tail=2 if budget>=6 else 1 if budget>=3 else 0
    primary=[(x,'static_primary') for x in ordered[:budget-tail]]
    remaining=ordered[budget-tail:]
    if tail and (budget>=6 or tick%2==0):
        oldest=min(remaining,key=lambda x:(trail_order.get(x['id'],10**12),x['path']))
        primary.append((oldest,'oldest_frontier'))
        remaining=[x for x in remaining if x['id']!=oldest['id']]
    if len(primary)<budget:
        counts={}
        for x,_ in primary:
            b=bucket(x['path']);counts[b]=counts.get(b,0)+1
        uncovered=[x for x in remaining if counts.get(bucket(x['path']),0)<2]
        pool=uncovered or remaining
        # If no branch has earned feedback, this slot advances neglected work instead.
        if not any(strength(signals,bucket(x['path']),tick)>0 for x in pool):
            x=min(pool,key=lambda x:(trail_order.get(x['id'],10**12),x['path']))
            primary.append((x,'oldest_frontier'))
        else:
            x=min(pool,key=lambda x:(-(4/(1+rank(x)[0])+strength(signals,bucket(x['path']),tick)-1.25*counts.get(bucket(x['path']),0)),rank(x)))
            primary.append((x,'bounded_feedback'))
    return primary

def pick_guarded(rows,base_budget,*,rank,trail_order,extra_exploration=1):
    if base_budget<=0:return []
    records=sorted({x['id']:x for x in rows}.values(),key=rank)
    primary=[(r,'static_primary') for r in records[:base_budget]]
    tail=sorted(records[base_budget:],key=lambda r:(trail_order.get(r['id'],10**12),r['path']))
    # Exploration is additive: it may not consume a slot used by the existing policy.
    return primary+[(r,'oldest_extra') for r in tail[:max(0,min(extra_exploration,1))]]
