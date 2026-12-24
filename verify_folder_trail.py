"""Validate a saved folder map and its actual discovery trail; never inspect source folders."""
import argparse
import collections
import fcntl
import json
import pathlib
import sys


class TrailIssue(ValueError):
    pass


def validate(doc, sidecar):
    cards, steps, edges = doc['dirs'], doc['trail'], doc['edges']
    if steps != sidecar:
        raise TrailIssue('sidecar_mismatch')
    if len(cards) != len(steps) or len(edges) != len(steps):
        raise TrailIssue('count_mismatch')
    known, roots, longest = {}, 0, 0
    edges_by_target = {x['to']: x for x in edges.values()}
    for i, step in enumerate(steps, 1):
        target, parent = step['to'], step['from']
        if step['seq'] != i or target in known or target not in cards:
            raise TrailIssue('order_or_duplicate')
        card = cards[target]
        if card['id'] != target or card['parent_id'] != parent:
            raise TrailIssue('card_mismatch')
        edge = edges_by_target.get(target)
        if not edge or any(edge.get(k) != step.get(k) for k in ('from', 'to', 'relation', 'evidence')):
            raise TrailIssue('edge_mismatch')
        if parent is None:
            if step['relation'] != 'seed_folder':
                raise TrailIssue('invalid_root')
            known[target] = 0
            roots += 1
        else:
            if parent not in known:
                raise TrailIssue('missing_earlier_parent')
            if step['relation'] != 'contains_folder' or pathlib.PurePath(card['path']).parent != pathlib.PurePath(cards[parent]['path']):
                raise TrailIssue('not_physical_parent')
            known[target] = known[parent] + 1
            longest = max(longest, known[target])
    return {
        'nodes': len(known),
        'seed_roots': roots,
        'max_verified_path_hops': longest,
        'coverage': dict(collections.Counter(x['coverage'] for x in cards.values())),
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description='Validate foldermap.json and folder-trail.jsonl without touching source folders.')
    parser.add_argument('--dir', dest='state_dir', default=None, help='Directory containing foldermap.json and folder-trail.jsonl')
    args = parser.parse_args(argv)
    if args.state_dir is not None:
        root = pathlib.Path(args.state_dir).expanduser().resolve()
    else:
        cwd = pathlib.Path.cwd()
        root = cwd if (cwd / 'foldermap.json').exists() else pathlib.Path(__file__).resolve().parent
    try:
        with (root / '.scan.lock').open('a+') as lock:
            fcntl.flock(lock, fcntl.LOCK_SH | fcntl.LOCK_NB)
            doc = json.loads((root / 'foldermap.json').read_text(encoding='utf-8'))
            side = [json.loads(row) for row in (root / 'folder-trail.jsonl').read_text(encoding='utf-8').splitlines() if row.strip()]
            print(json.dumps(validate(doc, side), ensure_ascii=False))
    except (OSError, ValueError, KeyError, TypeError) as err:
        print(str(err) if isinstance(err, TrailIssue) else type(err).__name__, file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
