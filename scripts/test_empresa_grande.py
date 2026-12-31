"""Verificações dos dados sintéticos sem Docker nem contas reais."""

import unittest

import empresa_grande as demo


class EmpresaGrandeTests(unittest.TestCase):
    def test_catalogue(self):
        items = demo.catalogue()
        self.assertEqual(len(items), 1000)
        self.assertEqual(len({x["nome"] for x in items}), 1000)
        self.assertEqual([x["codigo"] for x in items], [f"AT-{i:04}" for i in range(1, 1001)])

    def test_months_and_quantities(self):
        files = demo.datasets()
        sales = {}
        for row in files["HISTORICO"][1:]:
            product, period, _, qty, _, date = row.split(";")
            self.assertEqual(period, date[:7])
            sales[product, period] = int(qty)
        self.assertEqual(len(sales), 60000)
        self.assertEqual(len(files["REALIZADOS"]), 35001)
        for actual, operation in zip(files["REALIZADOS"][1:], files["OPERACIONAL"][1:], strict=True):
            product, period, qty, _, date = actual.split(";")
            fields = operation.split(";")
            self.assertGreater(date[:7], period)
            self.assertEqual(fields[:2], [product, period])
            self.assertEqual(fields[3], qty)
            self.assertEqual(sales[product, period], int(qty))
            self.assertEqual(int(fields[4]) + int(fields[9]), int(qty))
        self.assertEqual(demo.end(26), "2024-02-29")
