"""Verificações do ensaio que não iniciam contentores nem usam as contas locais."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import usabilidade as ut


class UsabilityTests(unittest.TestCase):
    def test_calendar_history_and_campaigns(self):
        data = ut.dataset()
        rows = data['HISTORICO'].splitlines()[1:]
        self.assertEqual(len(rows), 144)
        self.assertEqual(rows[:24], ut.HISTORY.read_text().splitlines()[1:])
        self.assertEqual(len({tuple(row.split(';')[:2]) for row in rows}), 144)
        self.assertEqual(len(data['CALENDARIO'].splitlines()), 4)
        self.assertEqual(len(data['PROMOCOES'].splitlines()), 3)
        self.assertIn('SKU001;2026-11', data['PROMOCOES'])

    def test_dedicated_ports_and_names(self):
        self.assertEqual({ut.port_for(code) for code in ut.CODES}, set(range(8180, 8186)))
        self.assertEqual(len({name for code in ut.CODES for name in ut.names(code)}), 18)
        with self.assertRaises(ValueError):
            ut.session('eliminar', 'backend')

    def test_refuse_an_unrelated_container_before_removal(self):
        with patch.object(ut, 'docker', side_effect=['nexoplan-ut-p01-web', '', 'other']) as docker:
            with self.assertRaises(RuntimeError):
                ut.remove('P01')
            self.assertFalse(any('rm' in call.args for call in docker.call_args_list))

    def test_private_files_and_observations_survive_reset_separately(self):
        with tempfile.TemporaryDirectory() as work, patch.object(ut, 'WORK', Path(work)), \
                patch.object(ut, 'seed', return_value={'execucao': '7'}), \
                patch.object(ut, 'resources', return_value=[]):
            ut.prepare_files('P02', 'app', 'db', 'temporary')
            folder = Path(work) / 'P02'
            access = folder / 'acesso.txt'
            self.assertEqual(access.stat().st_mode & 0o777, 0o600)
            url, email, password = access.read_text().splitlines()
            cards = (folder / 'tarefas.md').read_text()
            self.assertIn('8182', url)
            self.assertIn(url, cards)
            self.assertIn('#7', cards)
            self.assertNotIn('POR_PREENCHER', cards)
            self.assertNotIn(email, cards)
            self.assertNotIn(password, cards + (folder / 'referencia.json').read_text())
            self.assertEqual(json.loads((folder / 'referencia.json').read_text())['dados'], ut.dataset_digest())
            notes = folder / 'observacoes.md'
            notes.write_text('manter')
            ut.remove('P02')
            self.assertEqual(notes.read_text(), 'manter')
            self.assertFalse(access.exists())

    def test_refresh_cards_without_docker_or_changes_to_session(self):
        with tempfile.TemporaryDirectory() as work, patch.object(ut, 'WORK', Path(work)), \
                patch.object(ut, 'docker') as docker:
            folder = Path(work) / 'P03'
            folder.mkdir()
            ref = json.dumps({'codigo': 'P03', 'execucao': '17', 'dados': ut.dataset_digest()})
            files = {'acesso.txt': 'privado', 'referencia.json': ref, ut.HISTORY.name: 'csv', 'notas.md': 'notas'}
            for name, value in files.items():
                (folder / name).write_text(value)
            ut.session('cartoes', 'P03')
            docker.assert_not_called()
            for name, value in files.items():
                self.assertEqual((folder / name).read_text(), value)
            for task in ut.TASKS:
                card = (folder / (task + '.md')).read_text()
                self.assertEqual(card.count('## '), 1)
                self.assertIn('## ' + task, card)
                self.assertIn('P03', card)
                self.assertIn('8183', card)
                self.assertNotIn('{{', card)
                self.assertNotIn('privado', card)
                self.assertNotIn('24,5666', card)
                if task != 'U01':
                    self.assertIn('#17', card)
                if task != 'U03':
                    self.assertNotIn('Campanha de ensaio confirmada', card)

    def test_changed_reference_blocks_reset_before_removal(self):
        with tempfile.TemporaryDirectory() as work, patch.object(ut, 'WORK', Path(work)), \
                patch.object(ut, 'resources', return_value=[]), patch.object(ut, 'remove') as remove:
            folder = Path(work) / 'P04'
            folder.mkdir()
            (folder / 'referencia.json').write_text('{"codigo":"P04","dados":"outra versão"}')
            with self.assertRaises(ValueError):
                ut.session('repor', 'P04')
            remove.assert_not_called()
