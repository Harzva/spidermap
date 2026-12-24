import unittest
import colony as c


def row(k, b, score, role):
    return dict(id=str(k), path=f'/work/area/{b}/folder{k}', seed_rank=score, role=role)


def rank(x):
    return (x['seed_rank'], x['path'])


def kwargs(signals=None, tick=2):
    return dict(rank=rank, trail_order={str(i): i for i in range(30)}, signals=signals or {}, tick=tick)


class T(unittest.TestCase):
    def setUp(self):
        self.rows = [row(0, 'Cold', 9, 'unclassified'), row(1, 'Old', 9, 'unclassified')]
        self.rows += [row(i, 'Hot', 1, 'knowledge_candidate') for i in range(2, 8)]
        self.rows += [row(i, 'Other' + str(i), 4, 'project') for i in range(8, 16)]

    def test_oldest_and_two_routes(self):
        found = c.pick(self.rows, 6, **kwargs())
        self.assertEqual([r['id'] for r, k in found[:2]], ['0', '1'])
        self.assertEqual([k for r, k in found[:2]], ['oldest_frontier'] * 2)
        self.assertIn('route_knowledge', {k for r, k in found})
        self.assertIn('route_engineering', {k for r, k in found})
        self.assertEqual(len({r['id'] for r, k in found}), 6)

    def test_no_swarm_collapse(self):
        hot = c.bucket(self.rows[2]['path'])
        found = c.pick(self.rows, 6, **kwargs({hot: {'level': 8, 'tick': 2}}))
        self.assertLessEqual(sum(c.bucket(r['path']) == hot for r, k in found), 2)

    def test_decay_and_no_negative_on_permission(self):
        points = {}
        p = self.rows[2]['path']
        b = c.bucket(p)
        c.reward(points, p, {'knowledge_candidate': 2}, 'first_layer_checked', 10)
        self.assertAlmostEqual(c.strength(points, b, 11), 3.0)
        prev = dict(points[b])
        self.assertEqual(c.reward(points, p, {}, 'permission_boundary', 12), 0)
        self.assertEqual(points[b], prev)

    def test_two_different_rewards_change_priority_not_exploration(self):
        rows = [
            row(0, 'Cold', 9, 'unclassified'),
            row(1, 'Cold', 9, 'unclassified'),
            row(2, 'A', 1, 'documentation'),
            row(3, 'B', 1, 'documentation'),
            row(4, 'E', 4, 'project'),
        ]
        table = {}
        c.reward(table, rows[3]['path'], {'documentation': 3}, 'first_layer_checked', 2)
        after = c.pick(rows, 4, **kwargs(table))
        before = c.pick(rows, 4, **kwargs())
        self.assertEqual([r['id'] for r, k in after[:2]], ['0', '1'])
        self.assertEqual((before[2][0]['id'], after[2][0]['id']), ('2', '3'))

    def test_hybrid_keeps_four_primary_and_oldest(self):
        picks = c.pick_hybrid(self.rows, 6, **kwargs())
        self.assertEqual([reason for row, reason in picks[:4]], ['static_primary'] * 4)
        self.assertEqual((picks[4][0]['id'], picks[4][1]), ('0', 'oldest_frontier'))
        self.assertEqual(len(set(r['id'] for r, why in picks)), 6)

    def test_guarded_leaves_original_six_intact(self):
        picks = c.pick_guarded(self.rows, 6, rank=rank, trail_order=kwargs()['trail_order'], extra_exploration=10)
        self.assertEqual([r['id'] for r, key in picks[:6]], [r['id'] for r in sorted(self.rows, key=rank)[:6]])
        self.assertEqual((len(picks), picks[-1][0]['id'], picks[-1][1]), (7, '0', 'oldest_extra'))
        self.assertEqual(c.pick_guarded(self.rows, 0, rank=rank, trail_order={}), [])

    def test_private_generated_folders_are_not_scan_candidates(self):
        from directory_policy import excluded, marker_family
        self.assertTrue(excluded('/Approved/old/Session-Knowledge/Vault'))
        self.assertTrue(excluded('/Approved/Clan/chat_history/Vault'))
        self.assertFalse(excluded('/Approved/Research/Knowledge'))
        self.assertEqual(
            marker_family('/Root/vault-recovery-formal.qJAeLduI/formal-vault.aDZzpOCG')[0],
            'possible_test_or_recovery_copy',
        )

    def test_small_queue_and_empty_budget(self):
        self.assertEqual(len(c.pick(self.rows[:2], 6, **kwargs())), 2)
        self.assertEqual(c.pick(self.rows, 0, **kwargs()), [])


if __name__ == '__main__':
    unittest.main()
