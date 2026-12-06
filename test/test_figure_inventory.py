"""Figure provenance (FIGURE-PROVENANCE.md, portal revision pinned in schemas/figure-provenance.vendor.json).

Adapted from the portal's tests/test_figure_inventory.py at that revision; the scanner and matching keys are the
same. Every figure on the published site has exactly one record in content/figures.json and no record points to a
missing figure. Keys are derived from the site, not from a hard-coded list:
  - an image file under site/ (any of IMAGE_SUFFIXES) gets figure_id 'asset-' + slug(path);
  - an <svg>, <img> or <canvas> on a page gets slug(page) + '-' + slug('<tag>-id-' + id), or '<tag>-<ordinal>'
    without an id; a data-demo root gets slug(page) + '-demo-' + slug(name), and its descendants belong to it.
The records are validated with the vendored scripts/validate_figures.py, whose bytes must match the recorded
SHA-256. This scans markup; it is not a browser or rights audit, and valid metadata is not publication approval.
Run: python3 -m unittest discover -s test -p 'test_*.py' (npm test runs it too).
"""
from collections import Counter
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from validate_figures import validate  # noqa: E402  (vendored; see schemas/figure-provenance.vendor.json)

IMAGE_SUFFIXES = {'.svg', '.png', '.jpg', '.jpeg', '.gif', '.webp'}
VOID_TAGS = {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link',
             'meta', 'param', 'source', 'track', 'wbr'}


def slug(value):
    value = re.sub(r'[^a-z0-9]+', '-', value.lower()).strip('-')
    if not value:
        raise ValueError('figure locator needs an alphanumeric stable key')
    return value


def page_key(page, locator):
    return page, slug(page) + '-' + slug(locator)


class PageFigures(HTMLParser):
    def __init__(self, page):
        super().__init__(convert_charrefs=True)
        self.page = page
        self.figures = []
        self.stack = []
        self.ordinals = Counter()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        inside_demo, inside_svg = self.stack[-1][1:] if self.stack else (False, False)
        is_demo = 'data-demo' in attrs and attrs['data-demo'] not in ('true', 'false')
        if is_demo:
            name = attrs['data-demo']
            if not name:
                raise ValueError(f'{self.page}: empty data-demo name')
            self.figures.append(page_key(self.page, 'demo-' + name))
        if tag in ('svg', 'img', 'canvas') and not (inside_demo or is_demo or inside_svg):
            self.ordinals[tag] += 1
            locator = (f'{tag}-id-{attrs["id"]}' if attrs.get('id') else f'{tag}-{self.ordinals[tag]}')
            self.figures.append(page_key(self.page, locator))
        if tag not in VOID_TAGS:
            self.stack.append((tag, inside_demo or is_demo, inside_svg or tag == 'svg'))

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in VOID_TAGS:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i][0] == tag:
                del self.stack[i:]
                break


def scan_figures(site):
    figures = []
    vendor = site / 'assets/vendor'
    for path in sorted(site.rglob('*')):
        if not path.is_file() or path.is_relative_to(vendor):
            continue
        page = path.relative_to(site).as_posix()
        if path.suffix.lower() in IMAGE_SUFFIXES:
            figures.append((page, 'asset-' + slug(page)))
        if path.suffix.lower() == '.html':
            parser = PageFigures(page)
            parser.feed(path.read_text(encoding='utf-8'))
            parser.close()
            figures.extend(parser.figures)
    return figures


def inventory_errors(document, site):
    errors = [f'invalid metadata: {key}: {message}' for key, message in validate(document)]
    if errors:
        return errors
    found = Counter(scan_figures(site))
    recorded = Counter((r['page'], r['figure_id']) for r in document['records'])
    missing = found.keys() - recorded.keys()
    orphaned = recorded.keys() - found.keys()
    if missing:
        errors.append('missing provenance records: ' + repr(sorted(missing)))
    if orphaned:
        errors.append('orphaned provenance records: ' + repr(sorted(orphaned)))
    for key in sorted(found.keys() | recorded.keys()):
        if found[key] > 1 or recorded[key] > 1:
            errors.append(f'expected exactly one figure and record: {key}')
    return errors


class FigureInventoryTests(unittest.TestCase):
    def load_records(self):
        return json.loads((ROOT / 'content/figures.json').read_text(encoding='utf-8'))

    def test_vendored_validator_matches_pin(self):
        pin = json.loads((ROOT / 'schemas/figure-provenance.vendor.json').read_text(encoding='utf-8'))
        self.assertRegex(pin['commit'], r'^[a-f0-9]{40}$')
        self.assertEqual(set(pin['files']), {'scripts/validate_figures.py', 'schemas/figure-record.schema.json'})
        for name, digest in pin['files'].items():
            with self.subTest(file=name):
                self.assertEqual(hashlib.sha256((ROOT / name).read_bytes()).hexdigest(), digest)

    def test_metadata_valid(self):
        self.assertEqual(validate(self.load_records()), [])

    def test_inventory_complete(self):
        self.assertEqual(inventory_errors(self.load_records(), ROOT / 'site'), [])

    def test_generator_paths_exist(self):
        # Multiple drawing/engine paths are separated by '; '. This is existence checking, not rights approval.
        for record in self.load_records()['records']:
            if record['basis'] != 'original-computed':
                continue
            for name in record['generator'].split('; '):
                with self.subTest(figure=record['figure_id'], generator=name):
                    path = (ROOT / name).resolve()
                    self.assertTrue(path.is_relative_to(ROOT / 'site'))
                    self.assertTrue(path.is_file())

    def test_owner_created_records_name_the_owner(self):
        owner = [r for r in self.load_records()['records'] if r['basis'] == 'owner-created']
        self.assertTrue(owner)
        for r in owner:
            with self.subTest(figure=r['figure_id']):
                self.assertEqual(r['reviewed']['by'], r['author'])
                self.assertNotIn('pending', r['reviewed']['by'].lower())

    def test_scan_assets_markup_demos_and_flags(self):
        with tempfile.TemporaryDirectory() as directory:
            site = Path(directory)
            (site / 'assets/vendor').mkdir(parents=True)
            (site / 'assets/vendor/excluded.svg').write_text('<svg/>', encoding='utf-8')
            suffixes = ('.svg', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.PNG')
            for i, suffix in enumerate(suffixes):
                (site / f'asset{i}{suffix}').write_bytes(b'fixture')
            (site / 'example.html').write_text('''<html><head><link rel="icon" href="asset0.svg"></head><body>
                <a data-demo="true">Interactive filter flag</a><a data-demo="false">Text-only flag</a>
                <svg id="hero"><g><svg><circle/></svg></g></svg>
                <img src="asset1.png"><canvas id="plot"></canvas><svg/>
                <section data-demo="new-demo"><svg/><table><tr><td>Output</td></tr></table></section>
                </body></html>''', encoding='utf-8')
            expected = [(f'asset{i}{s}', 'asset-' + slug(f'asset{i}{s}')) for i, s in enumerate(suffixes)]
            expected += [page_key('example.html', key) for key in
                         ('svg-id-hero', 'img-1', 'canvas-id-plot', 'svg-2', 'demo-new-demo')]
            self.assertCountEqual(scan_figures(site), expected)

    def test_missing_or_orphaned_or_duplicate_record(self):
        with tempfile.TemporaryDirectory() as directory:
            site = Path(directory)
            page = site / 'index.html'
            page.write_text('<svg id="hero"/>', encoding='utf-8')
            document = {'records': [{'figure_id': page_key('index.html', 'svg-id-hero')[1],
                        'page': 'index.html', 'basis': 'original-computed', 'generator': 'site/index.html',
                        'reviewed': {'date': '2026-12-06', 'by': 'Synthetic test reviewer'}}]}
            self.assertEqual(inventory_errors(document, site), [])
            self.assertIn('missing provenance records:', inventory_errors({'records': []}, site)[0])
            page.write_text('', encoding='utf-8')
            self.assertIn('orphaned provenance records:', inventory_errors(document, site)[0])
            document['records'].append(document['records'][0].copy())
            self.assertIn('duplicate figure_id', ' '.join(inventory_errors(document, site)))

    def test_duplicate_markup_and_empty_demo_fail(self):
        parser = PageFigures('index.html')
        parser.feed('<svg id="hero"/><svg id="hero"/>')
        self.assertEqual(Counter(parser.figures)[page_key('index.html', 'svg-id-hero')], 2)
        with self.assertRaisesRegex(ValueError, 'empty data-demo name'):
            PageFigures('index.html').feed('<section data-demo="">')


if __name__ == '__main__':
    unittest.main()
