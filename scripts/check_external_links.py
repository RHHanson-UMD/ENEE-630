#!/usr/bin/env python3
"""Polite, non-blocking outside-link inventory. Standard library only."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from collections import Counter, defaultdict
from html.parser import HTMLParser
import json
from pathlib import Path
import socket
import ssl
import threading
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urldefrag, urljoin, urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler

ROOT = Path(__file__).resolve().parents[1]
USER_AGENT = 'LearningLab-link-check/1.0 (+https://github.com/RHHanson-UMD/RHHanson-UMD.github.io)'


class Links(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.urls = []

    def handle_starttag(self, tag, attrs):
        self.urls.extend(v for k, v in attrs if k in ('href', 'src') and v)


def strings(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for item in value.values():
            yield from strings(item)
    elif isinstance(value, list):
        for item in value:
            yield from strings(item)


def collect(root):
    uses = defaultdict(set)
    for folder, pattern in [('site', '*.html'), ('content', '*.json')]:
        for file in sorted((root / folder).rglob(pattern)):
            text = file.read_text(encoding='utf-8')
            if folder == 'site':
                parser = Links()
                parser.feed(text)
                values = parser.urls
            else:
                values = strings(json.loads(text))
            for value in values:
                if urlsplit(value).scheme.lower() in ('http', 'https'):
                    uses[urldefrag(value)[0]].add(file.relative_to(root).as_posix())
    return {url: sorted(files) for url, files in sorted(uses.items())}


def ignore_patterns(file):
    return [line.split('#', 1)[0].strip() for line in file.read_text(encoding='utf-8').splitlines()
            if line.split('#', 1)[0].strip()] if file.exists() else []


def skipped(url, patterns=()):
    parsed = urlsplit(url)
    return (parsed.hostname == 'rhhanson-umd.github.io' or
            parsed.hostname == 'github.com' and (parsed.path.lower().rstrip('/') == '/rhhanson-umd' or parsed.path.lower().startswith('/rhhanson-umd/')) or
            any(url.startswith(prefix) for prefix in patterns))


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class Transport:
    """The start-time gate and per-host semaphore also cover redirects and GET fallback."""
    def __init__(self, clock=time.monotonic, sleep=time.sleep):
        self.clock, self.sleep = clock, sleep
        self.lock = threading.Lock()
        self.hosts = {}

    def host(self, name):
        with self.lock:
            if name not in self.hosts:
                self.hosts[name] = (threading.Semaphore(2), threading.Lock(), [None])
            return self.hosts[name]

    def request(self, url, method):
        semaphore, gate, last = self.host(urlsplit(url).hostname)
        with semaphore:
            with gate:
                if last[0] is not None:
                    self.sleep(max(0, 1 - (self.clock() - last[0])))
                last[0] = self.clock()
            request = Request(url, method=method, headers={'User-Agent': USER_AGENT})
            try:
                with build_opener(NoRedirect()).open(request, timeout=20) as response:
                    if method == 'GET':
                        response.read(65536)
                    return {'status': response.status, 'location': response.headers.get('Location')}
            except HTTPError as exc:
                result = {'status': exc.code, 'location': exc.headers.get('Location')}
                exc.close()
                return result
            except (URLError, OSError) as exc:
                reason = getattr(exc, 'reason', exc)
                if isinstance(reason, socket.gaierror):
                    kind = 'dns'
                elif isinstance(reason, (ssl.SSLCertVerificationError, ssl.CertificateError)):
                    kind = 'tls'
                elif isinstance(reason, (TimeoutError, socket.timeout)):
                    kind = 'timeout'
                else:
                    kind = 'network'
                return {'error': kind, 'detail': str(reason)}


class FixtureTransport:
    def __init__(self, responses):
        self.responses = responses
        self.counts = Counter()
        self.calls = []
        self.lock = threading.Lock()

    def request(self, url, method):
        with self.lock:
            self.calls.append((url, method))
            values = self.responses.get(url, {}).get(method)
            if not values:
                return {'error': 'network', 'detail': 'No canned response'}
            if isinstance(values, dict):
                values = [values]
            n = self.counts[url, method]
            self.counts[url, method] += 1
            return dict(values[min(n, len(values) - 1)])


def attempt(url, transport):
    current, method, permanent, visited = url, 'HEAD', False, set()
    redirects = 0
    while True:
        key = (current, method)
        if key in visited:
            return {'error': 'redirect', 'detail': 'Redirect loop', 'final_url': current}
        visited.add(key)
        response = transport.request(current, method)
        status = response.get('status')
        if status in (403, 405, 501) and method == 'HEAD':
            method = 'GET'
            continue
        if status in (301, 302, 303, 307, 308) and response.get('location'):
            if redirects >= 5:
                return {'error': 'redirect', 'detail': 'More than 5 redirects', 'final_url': current}
            destination = urldefrag(urljoin(current, response['location']))[0]
            if urlsplit(destination).scheme not in ('http', 'https'):
                return {'error': 'redirect', 'detail': 'Unsupported redirect scheme', 'final_url': current}
            permanent |= status in (301, 308) and urlsplit(current).path != urlsplit(destination).path
            current = destination
            redirects += 1
            continue
        return {**response, 'final_url': current, 'permanent_redirect': permanent}


def classify(result, original):
    status, error = result.get('status'), result.get('error')
    if status in (404, 410) or error in ('dns', 'tls'):
        return 'broken'
    if error or status in (401, 403, 429) or status is not None and status >= 500:
        return 'unverified'
    if status == 200 and (result.get('permanent_redirect') or
                          urlsplit(result['final_url']).hostname != urlsplit(original).hostname):
        return 'redirected'
    return 'ok'


def check(url, files, transport, sleep=time.sleep):
    for retry in range(3):
        result = attempt(url, transport)
        category = classify(result, url)
        if category not in ('broken', 'unverified') or retry == 2:
            return {'url': url, 'files': files, 'classification': category, 'attempts': retry + 1, **result}
        sleep(2 ** retry)


def run(root, transport=None, patterns=(), sleep=time.sleep):
    uses = collect(root)
    ignored = [url for url in uses if skipped(url, patterns)]
    selected = [(url, files) for url, files in uses.items() if url not in ignored]
    transport = transport or Transport()
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(lambda item: check(*item, transport, sleep), selected))
    counts = {name: sum(r['classification'] == name for r in results)
              for name in ('broken', 'unverified', 'redirected', 'ok')}
    return {'counts': counts, 'skipped': len(ignored), 'collected': len(uses), 'results': results}


def markdown(data):
    def safe(value):
        return str(value).replace('|', '\\|').replace('`', '\\`').replace('\n', ' ')
    lines = ['# Outside-link report', '']
    for category in ('broken', 'unverified', 'redirected'):
        lines += ['## ' + category.title(), '', '| URL | Status or error | Used by |', '|---|---|---|']
        rows = [r for r in data['results'] if r['classification'] == category]
        for row in rows:
            files = row['files']
            used = ', '.join(files[:3]) + (f' +{len(files) - 3} more' if len(files) > 3 else '')
            detail = row.get('detail') or str(row.get('status', row.get('error', '')))
            if category == 'redirected':
                detail += ' → ' + row['final_url'] + ' (consider updating)'
            lines.append('| ' + ' | '.join(map(safe, [row['url'], detail, used])) + ' |')
        if not rows:
            lines.append('| None | | |')
        lines.append('')
    return '\n'.join(lines) + summary(data) + '\n'


def summary(data):
    return ', '.join(f'{n} {kind}' for kind, n in data['counts'].items()) + f'; {data["skipped"]} skipped'


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--report', type=Path)
    parser.add_argument('--json', type=Path, dest='json_path')
    parser.add_argument('--strict', action='store_true')
    parser.add_argument('--offline-fixtures', type=Path)
    args = parser.parse_args(argv)
    root = args.offline_fixtures or ROOT
    transport = None
    if args.offline_fixtures:
        transport = FixtureTransport(json.loads((root / 'responses.json').read_text(encoding='utf-8')))
    patterns = ignore_patterns(root / 'scripts/link_check_ignore.txt')
    data = run(root, transport, patterns, sleep=(lambda _: None) if transport else time.sleep)
    report = markdown(data)
    if args.report:
        args.report.write_text(report, encoding='utf-8', newline='\n')
    else:
        print(report, end='')
    if args.json_path:
        args.json_path.write_text(json.dumps(data, indent=2, sort_keys=True) + '\n', encoding='utf-8')
    if args.report:
        print(summary(data))
    return int(args.strict and data['counts']['broken'] > 0)


if __name__ == '__main__':
    raise SystemExit(main())
