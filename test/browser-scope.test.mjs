// The browser job's scope rule (browser/relevant.mjs): changes the suite depends on run it, others skip it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {needsBrowser} from '../browser/relevant.mjs';

test('changes to pages, tests or the test setup run the browser suite', () => {
  for (const f of ['site/visualizations/mst.html', 'site/assets/course.js', 'browser/figures/part-a.mjs', 'playwright.config.mjs', 'package.json', 'package-lock.json', '.github/workflows/browser.yml'])
    assert.equal(needsBrowser(['README.md', f]), true, f);
});

test('changes elsewhere skip it', () => {
  assert.equal(needsBrowser(['README.md', 'docs/notes.md', 'scripts/check_publication.py', 'test/mst.test.js', '.github/workflows/tests.yml']), false);
});

test('with no file list to compare, the suite runs', () => {
  assert.equal(needsBrowser([]), true);
});
