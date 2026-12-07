import test from 'node:test';
import assert from 'node:assert/strict';
import {tickLabels, cobwebTop} from '../site/visualizations/kalman-predictor.js';

const Q = [0.001, 0.01, 0.05, 0.2, 1], R = [0.25, 1, 4, 16], K0 = [0.1, 1, 10, 100];
const extra = Array.from({length: 40}, (_, i) => 0.01 * 1.3 ** i);

test('Kalman cobweb tick labels: at most 4 decimals, distinct, and each parses back within half a step', () => {
  let cases = 0;
  for (const q of Q) for (const r of R) for (const k0 of [...K0, ...extra]) {
    const top = cobwebTop(q, r, k0), {step, ticks, labels} = tickLabels([0, top]);
    const where = `q=${q} r=${r} k0=${k0} top=${top} step=${step}`;
    assert.ok(ticks.length >= 2, where);
    assert.equal(labels.length, ticks.length, where);
    assert.equal(new Set(labels).size, labels.length, `labels repeat: ${labels.join(' ')} (${where})`);
    labels.forEach((s, i) => {
      assert.ok((s.split('.')[1] ?? '').length <= 4, `too many decimals: ${s} (${where})`);
      const v = Number(s.replace('−', '-'));
      assert.ok(Number.isFinite(v), `${s} (${where})`);
      assert.ok(Math.abs(v - ticks[i]) <= step / 2, `${s} vs ${ticks[i]} (${where})`);
    });
    cases++;
  }
  assert.ok(cases > 800);
});

test('tick labels over assorted ranges parse back within half a step and are distinct', () => {
  for (const [lo, hi] of [[0, 1], [0, 10], [0, 0.0004], [-3, 3]]) {
    const {step, ticks, labels} = tickLabels([lo, hi]);
    labels.forEach((s, i) => assert.ok(Math.abs(Number(s.replace('−', '-')) - ticks[i]) <= step / 2, `${s} ${ticks[i]}`));
    assert.equal(new Set(labels).size, labels.length);
  }
});
