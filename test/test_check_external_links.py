"""Outside-link collection and classification: fully offline fixtures."""
import importlib.util
import json
from pathlib import Path
import socket
import ssl
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import URLError

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('external_links', ROOT / 'scripts/check_external_links.py')
links = importlib.util.module_from_spec(spec)
spec.loader.exec_module(links)
FIXTURES = ROOT / 'test/fixtures/link_check'


class ExternalLinkTests(unittest.TestCase):
    def transport(self):
        return links.FixtureTransport(json.loads((FIXTURES / 'responses.json').read_text(encoding='utf-8')))

    def test_collection_and_uses(self):
        uses = links.collect(FIXTURES)
        self.assertEqual(len(uses), 9)
        self.assertEqual(uses['https://outside.example/gone'], ['content/links.json', 'site/index.html'])
        self.assertIn('https://outside.example/ok', uses)
        self.assertTrue(all('#' not in u for u in uses))

    def test_skips_and_ignore_comments(self):
        for url in ['https://rhhanson-umd.github.io/ENEE-620/', 'https://github.com/RHHanson-UMD/repo', 'https://github.com/RHHanson-UMD']:
            self.assertTrue(links.skipped(url))
        for url in ['https://github.com/another-owner/repo', 'https://github.com/RHHanson-UMD-else/repo', 'https://rhhanson-umd.github.io.example.org/']:
            self.assertFalse(links.skipped(url))
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / 'ignore.txt'
            file.write_text('# Comment\nhttps://outside.example/prefix # reason\n\n')
            patterns = links.ignore_patterns(file)
            self.assertTrue(links.skipped('https://outside.example/prefix/child', patterns))
            self.assertFalse(links.skipped('https://outside.example/other', patterns))

    def test_classification_retry_and_fallback(self):
        transport = self.transport()
        data = links.run(FIXTURES, transport, sleep=lambda _: None)
        self.assertEqual(data['counts'], {'broken': 2, 'unverified': 2, 'redirected': 1, 'ok': 2})
        self.assertEqual(data['skipped'], 2)
        rows = {r['url'].rsplit('/', 1)[-1]: r for r in data['results']}
        self.assertEqual(rows['head-rejected']['classification'], 'ok')
        self.assertEqual(rows['head-rejected']['attempts'], 1)
        self.assertEqual(rows['gone']['attempts'], 3)
        self.assertEqual(rows['forbidden']['classification'], 'unverified')
        self.assertEqual(rows['moved']['final_url'], 'https://outside.example/new-path')
        self.assertIn(('https://outside.example/head-rejected', 'GET'), transport.calls)
        self.assertEqual(transport.counts['https://outside.example/dns', 'HEAD'], 3)

    def test_temporary_failures_recover_and_tls_is_broken(self):
        url = 'https://example.test/a'
        transport = links.FixtureTransport({url: {'HEAD': [{'status': 503}, {'status': 200}]}})
        waits = []
        result = links.check(url, [], transport, waits.append)
        self.assertEqual(result['classification'], 'ok')
        self.assertEqual(waits, [1])
        self.assertEqual(links.classify({'error': 'tls'}, url), 'broken')
        for status in [401, 403, 429, 500, 503]:
            self.assertEqual(links.classify({'status': status, 'final_url': url}, url), 'unverified')

    def test_redirect_bounds_and_directions(self):
        url = 'https://one.test/a'
        transport = links.FixtureTransport({url: {'HEAD': {'status': 302, 'location': 'https://two.test/a'}}, 'https://two.test/a': {'HEAD': {'status': 200}}})
        self.assertEqual(links.check(url, [], transport)['classification'], 'redirected')
        responses = {f'https://one.test/{n}': {'HEAD': {'status': 302, 'location': f'/{n+1}'}} for n in range(7)}
        result = links.attempt('https://one.test/0', links.FixtureTransport(responses))
        self.assertEqual(result['error'], 'redirect')
        responses[url] = {'HEAD': {'status': 301, 'location': url}}
        self.assertEqual(links.attempt(url, links.FixtureTransport(responses))['detail'], 'Redirect loop')

    def test_real_transport_error_types_without_network(self):
        for error, expected in [(socket.gaierror('lookup'), 'dns'), (TimeoutError('late'), 'timeout'), (ssl.SSLCertVerificationError('certificate'), 'tls')]:
            with patch.object(links, 'build_opener') as opener:
                opener.return_value.open.side_effect = URLError(error)
                self.assertEqual(links.Transport(sleep=lambda _: None).request('https://example.test/', 'HEAD')['error'], expected)

    def test_host_gap_applies_to_get_fallback(self):
        now = [0.0]
        def sleep(seconds):
            now[0] += seconds
        class Response:
            status = 200
            headers = {}
            def __enter__(self):
                return self
            def __exit__(self, *args):
                pass
            def read(self, size):
                self.size = size
        response = Response()
        with patch.object(links, 'build_opener') as opener:
            opener.return_value.open.return_value = response
            transport = links.Transport(clock=lambda: now[0], sleep=sleep)
            transport.request('https://example.test/a', 'HEAD')
            transport.request('https://example.test/b', 'GET')
            self.assertEqual(now[0], 1)
            self.assertEqual(response.size, 65536)
            self.assertEqual(opener.return_value.open.call_args.kwargs['timeout'], 20)

    def test_report_sections_and_truncation(self):
        data = links.run(FIXTURES, self.transport(), sleep=lambda _: None)
        data['results'][0]['files'] = ['one', 'two', 'three', 'four', 'five']
        report = links.markdown(data)
        for heading in ['## Broken', '## Unverified', '## Redirected']:
            self.assertIn(heading, report)
        self.assertIn('one, two, three +2 more', report)
        self.assertNotIn('four, five', report)
        self.assertIn('consider updating', report)

    def test_workflow_is_scheduled_only_and_shell_is_valid(self):
        import re
        import textwrap
        text = (ROOT / '.github/workflows/link-check.yml').read_text()
        self.assertIn("cron: '0 9 * * 1'", text)
        self.assertNotIn('pull_request:', text)
        self.assertNotIn('push:', text)
        self.assertIn('issues: write', text)
        self.assertIn('cancel-in-progress: false', text)
        for action in re.findall(r'uses: (.*)', text):
            self.assertRegex(action, r'@[0-9a-f]{40} #')
        shell = textwrap.dedent(text.split('        run: |', 1)[1])
        self.assertEqual(subprocess.run(['bash', '-n'], input=shell, text=True, capture_output=True).returncode, 0)

    def test_cli_default_and_strict(self):
        with tempfile.TemporaryDirectory() as directory:
            report, result = Path(directory) / 'report.md', Path(directory) / 'result.json'
            cmd = [sys.executable, str(ROOT / 'scripts/check_external_links.py'), '--offline-fixtures', str(FIXTURES), '--report', str(report), '--json', str(result)]
            proc = subprocess.run(cmd, capture_output=True, text=True)
            self.assertEqual(proc.returncode, 0, proc.stderr)
            self.assertIn('2 broken', proc.stdout)
            self.assertEqual(json.loads(result.read_text())['counts']['broken'], 2)
            self.assertTrue(report.exists())
            self.assertEqual(subprocess.run(cmd + ['--strict'], capture_output=True).returncode, 1)
