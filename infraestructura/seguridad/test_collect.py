"""Pruebas aisladas; nunca ejecutan comandos ni consultan las instancias."""
import importlib.util
import json
import os
import pathlib
import sys
import types
import unittest
from unittest.mock import patch


spec = importlib.util.spec_from_file_location('collector', pathlib.Path(__file__).with_name('collect.py'))
collector = importlib.util.module_from_spec(spec)
platform_modules = {name: types.ModuleType(name) for name in ('grp', 'pwd')} if os.name == 'nt' else {}
with patch.dict(sys.modules, platform_modules):
    spec.loader.exec_module(collector)


class CollectorTest(unittest.TestCase):
    def test_primary_and_supplementary_groups(self):
        user = types.SimpleNamespace(pw_name='usuario', pw_uid=42, pw_gid=42, pw_dir='/nonexistent', pw_shell='/usr/sbin/nologin')
        demo = types.SimpleNamespace(pw_name='demo_ti3062', pw_uid=62000, pw_gid=62000,
                                     pw_dir='/home/demo_ti3062', pw_shell='/usr/sbin/nologin')
        primary = types.SimpleNamespace(gr_name='primario', gr_gid=42, gr_mem=[])
        secondary = types.SimpleNamespace(gr_name='secundario', gr_gid=1001, gr_mem=['usuario'])
        new_group = types.SimpleNamespace(gr_name='demo_ti3062', gr_gid=62000, gr_mem=[])
        empty_group = types.SimpleNamespace(gr_name='sin_miembros', gr_gid=62001, gr_mem=[])
        with patch.object(collector.pwd, 'getpwall', return_value=[user, demo], create=True), \
             patch.object(collector.grp, 'getgrall', return_value=[primary, secondary, new_group, empty_group], create=True):
            self.assertEqual(collector.users_table(), [['usuario', 42, 42, 'primario, secundario'],
                                                       ['demo_ti3062', 62000, 62000, 'demo_ti3062']])
            self.assertEqual(collector.groups_table(), [['primario', 42, 'usuario'], ['secundario', 1001, 'usuario'],
                                                        ['demo_ti3062', 62000, 'demo_ti3062'], ['sin_miembros', 62001, 'Sin miembros']])

    def test_firewall_collects_after_rule_is_added_and_removed(self):
        from unittest.mock import mock_open
        policy = 'Status: active\nDefault: deny (incoming), deny (outgoing), disabled (routed)\n'
        rule = '65000/tcp DENY IN 192.0.2.254    # nota no publicada'
        replies = [types.SimpleNamespace(stdout=policy + rules) for rules in (rule, '')]
        with patch.object(collector, 'command', side_effect=replies) as command, \
             patch('builtins.open', mock_open(read_data='DEFAULT_INPUT_POLICY="DROP"\nDEFAULT_OUTPUT_POLICY="DROP"\n')):
            before, after = collector.firewall(), collector.firewall()
        self.assertEqual(command.call_count, 2)
        command.assert_called_with('/usr/sbin/ufw', 'status', 'verbose')
        self.assertIn(['UFW efectivo', '65000/tcp DENY IN 192.0.2.254'], before)
        self.assertNotIn(['UFW efectivo', '65000/tcp DENY IN 192.0.2.254'], after)

    def test_failed_section_does_not_reuse_previous_rows(self):
        prior = {'id': 'test', 'lastValidAt': '2026-12-10T18:00:00.000Z', 'rows': [['anterior']]}
        def fail():
            raise RuntimeError('Verificación no disponible')
        with patch.object(collector, 'os_checks', return_value=[('test', 'Prueba', ['Nombre'], fail)]):
            [section] = collector.collect('web', {'sections': [prior]})['sections']
        self.assertEqual(section['lastValidAt'], prior['lastValidAt'])
        self.assertEqual(section['rows'], [])
        self.assertEqual(section['error'], 'Verificación no disponible')

    def test_grants_resist_credential_output(self):
        lookup = json.dumps([["'report'", "'localhost'"]])
        with patch.object(collector, 'mysql', side_effect=[lookup, "GRANT USAGE ON *.* TO 'report'@'localhost' IDENTIFIED BY 'test-only'\n"]):
            with self.assertRaisesRegex(RuntimeError, 'no publicable'):
                collector.mysql_grants()

    def test_aws_iam_denial_is_not_a_rule_list(self):
        result = types.SimpleNamespace(returncode=254, stdout='', stderr='UnauthorizedOperation')
        with patch.dict(os.environ, {'HSL_WEB_INSTANCE_ID': 'i-12345678', 'HSL_BD_INSTANCE_ID': 'i-abcdef12'}), \
             patch.object(collector.subprocess, 'run', return_value=result):
            sections = collector.collect('aws', {})['sections']
        self.assertIn('IAM/Academy', sections[0]['error'])
        self.assertEqual(sections[1]['rows'], [])


if __name__ == '__main__':
    unittest.main()
