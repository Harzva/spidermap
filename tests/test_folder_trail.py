import copy
import unittest
from verify_folder_trail import validate, TrailIssue


def sample():
    cards, edges, trail = {}, {}, []
    for i, (name, parent, path) in enumerate([('A', None, '/work/A'), ('B', 'A', '/work/A/B'), ('C', 'B', '/work/A/B/C')], 1):
        cards[name] = {'id': name, 'path': path, 'parent_id': parent, 'coverage': 'first_layer_checked'}
        event = dict(seq=i, **{'from': parent}, to=name, relation='contains_folder' if parent else 'seed_folder', evidence='fixture')
        edges[name] = {k: v for k, v in event.items() if k != 'seq'}
        trail.append(event)
    return dict(dirs=cards, edges=edges, trail=trail)


class TestTrail(unittest.TestCase):
    def test_three_hops(self):
        d = sample()
        self.assertEqual(validate(d, d['trail'])['max_verified_path_hops'], 2)

    def test_sidecar_mismatch(self):
        d = sample()
        tail = copy.deepcopy(d['trail'])
        tail[-1]['seq'] = 5
        with self.assertRaisesRegex(TrailIssue, 'sidecar_mismatch'):
            validate(d, tail)

    def test_false_physical_edge(self):
        d = sample()
        d['dirs']['C']['path'] = '/work/other/C'
        with self.assertRaisesRegex(TrailIssue, 'not_physical_parent'):
            validate(d, d['trail'])

    def test_future_parent(self):
        d = sample()
        d['trail'][1], d['trail'][2] = d['trail'][2], d['trail'][1]
        for n, step in enumerate(d['trail'], 1):
            step['seq'] = n
        with self.assertRaisesRegex(TrailIssue, 'missing_earlier_parent'):
            validate(d, d['trail'])

    def test_missing_edge(self):
        d = sample()
        del d['edges']['B']
        with self.assertRaisesRegex(TrailIssue, 'count_mismatch'):
            validate(d, d['trail'])

    def test_spoof_edge(self):
        d = sample()
        d['edges']['C']['evidence'] = 'other'
        with self.assertRaisesRegex(TrailIssue, 'edge_mismatch'):
            validate(d, d['trail'])


if __name__ == '__main__':
    unittest.main()
