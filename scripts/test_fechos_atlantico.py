import unittest

from fechos_atlantico import packs


class FechosTests(unittest.TestCase):
    def test_pares_cumulativos(self):
        previous = {}
        for n, (release, period, sales, ops) in enumerate(packs(), 1):
            self.assertEqual(release, f"2027-{n:02}-01")
            rows = {}
            for sale, op in zip(sales.splitlines()[1:], ops.splitlines()[1:], strict=True):
                code, month, qty, unit, available = sale.split(";")
                fields = op.split(";")
                self.assertEqual(fields[:4], [code, month, unit, qty])
                self.assertEqual(fields[-1], available)
                self.assertLess(month, available[:7])
                self.assertLessEqual(available[:10], release)
                self.assertLessEqual(int(fields[4])+int(fields[9]), int(qty))
                self.assertLessEqual(int(fields[6]), int(fields[5]))
                rows[code, month] = (sale, op)
            self.assertEqual(len(rows), n*1000)
            self.assertEqual(max(month for _, month in rows), period)
            self.assertTrue(previous.items() <= rows.items())
            previous = rows
        self.assertEqual(len(previous), 7000)
