"""Os controlos devem detetar trocas mesmo com o mesmo código e período."""
import csv
import unittest

from validar_empresas import check_rows, history


class IsolationChecks(unittest.TestCase):
    def test_histories_differ_only_in_volume(self):
        north, south = [list(csv.DictReader(history(n).splitlines(), delimiter=";")) for n in (120, 350)]
        self.assertEqual(len(north), 24)
        self.assertEqual({row.pop("quantidade") for row in north}, {"120"})
        self.assertEqual({row.pop("quantidade") for row in south}, {"350"})
        self.assertEqual(north, south)

    def test_rejects_mixed_exports_and_missing_periods(self):
        for base in ("quantidadeBase", "quantidade_base"):
            rows = [{"produto": "SKU001", "periodo": month, "unidade": "un",
                     "quantidade": "120.0000", base: "120.0000"}
                    for month in ("2026-11", "2026-12", "2027-01")]
            check_rows(rows, 120, base)
            for bad in (rows[:-1], rows + rows[:1], [rows[0]] * 3,
                        [dict(rows[0], quantidade="350"), *rows[1:]],
                        [dict(rows[0], **{base: "350"}), *rows[1:]]):
                with self.assertRaises(AssertionError):
                    check_rows(bad, 120, base)

    def test_address_follows_docker_after_backup(self):
        import json
        from unittest.mock import patch
        from validar_empresas import installation

        ports = iter((41810, 41820))

        def compose(command, **kwargs):
            project = command[3]
            if "port" in command:
                return f"127.0.0.1:{next(ports)}".encode()
            if "ps" in command:
                return f"{project}-{command[-1]}".encode()
            return b""

        def docker(command, **kwargs):
            if command[1] != "inspect":
                return b""
            project, service = command[-1].split("-")
            path = "/app/imports" if service == "backend" else "/var/lib/mysql"
            return json.dumps([{
                "Config": {"Labels": {"com.docker.compose.project": project}},
                "NetworkSettings": {"Networks": {project + "_default": {}}},
                "Mounts": [{"Name": project + "_" + service, "Destination": path, "Type": "volume"}],
            }]).encode()

        with patch("validar_empresas.subprocess.check_output", side_effect=compose), \
                patch("validar_empresas.backup.run", side_effect=docker):
            with installation("norte") as (address, _, env, resources):
                self.assertEqual(address(), "http://127.0.0.1:41810")
                self.assertEqual(address(), "http://127.0.0.1:41820")
                self.assertEqual(env["MYSQL_DATABASE"], "atlas_norte")
                self.assertEqual(len(resources), 3)
