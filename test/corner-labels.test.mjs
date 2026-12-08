// Corner tick labels on two lesson plots: the first x tick label and the lowest y tick label must be at least 1 px
// apart at 1280 px. The browser sweep measured the old layout: on decimation-aliasing, with the y tick labels ending
// 6 units left of the plot edge, "−π" and "0.000" overlapped by 0.5 px horizontally; on pisarenko-music, with the
// x tick baseline 18 units below the axis, "−0.50" and "−60" overlapped by 0.3 px vertically. Those plots draw at
// about one SVG unit per CSS pixel on a desktop, so each extra unit of offset adds about one pixel of gap.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Y_TICK_GAP} from '../site/visualizations/decimation-aliasing.js';
import {X_TICK_DROP} from '../site/visualizations/pisarenko-music.js';

const src = p => readFileSync(new URL(`../site/visualizations/${p}`, import.meta.url), 'utf8');

test('decimation-aliasing: "0.000" ends at least 1 px left of "−π"', () => {
  const OLD = 6, OLD_OVERLAP = 0.5;
  assert.ok(Y_TICK_GAP - OLD - OLD_OVERLAP >= 1, `gap ${Y_TICK_GAP - OLD - OLD_OVERLAP} px`);
  assert.match(src('decimation-aliasing.js'), /x: l - Y_TICK_GAP, y: py\(yv\) \+ 4/);
});

test('pisarenko-music: the first x tick sits at least 1 px below the lowest y tick label', () => {
  const OLD = 18, OLD_OVERLAP = 0.3;
  assert.ok(X_TICK_DROP - OLD - OLD_OVERLAP >= 1, `gap ${X_TICK_DROP - OLD - OLD_OVERLAP} px`);
  assert.match(src('pisarenko-music.js'), /y: H - b \+ X_TICK_DROP,/);
});
