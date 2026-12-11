import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULTS, SELECTS, bankState, dftState, problemText, solutionText, grade, fmt } from '../site/visualizations/m-channel-filter-bank.js';
import { PRESETS, practiceProblem, makeBank } from '../site/visualizations/mchannel-engine.js';
const close1 = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

const read = p => readFileSync(new URL(`../site/${p}`, import.meta.url), 'utf8');
const html = read('visualizations/m-channel-filter-bank.html');
const js = read('visualizations/m-channel-filter-bank.js');

test('every element id used by the controller exists exactly once, and controls are labelled', () => {
  const ids = new Set([...js.matchAll(/\$\('([a-zA-Z0-9-]+)'\)/g)].map(m => m[1]));
  assert.ok(ids.size > 30, `found ${ids.size}`);
  for (const id of ids) assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) ?? []).length, 1, id);
  for (const [, id] of html.matchAll(/<(?:input|select)[^>]*id="([^"]+)"/g)) assert.match(html, new RegExp(`<label[^>]*for="${id}"`), id);
});

test('defaults, selects and preset options match the controller and engine', () => {
  for (const [k, v] of Object.entries(DEFAULTS)) assert.match(html, new RegExp(`id="${k}" type="range"[^>]*value="${v}"`), k);
  for (const [k, v] of Object.entries(SELECTS)) assert.match(html, new RegExp(`<select id="${k}">[\\s\\S]*?<option value="${v}" selected>`), k);
  const opts = [...html.match(/<select id="bpreset">[\s\S]*?<\/select>/)[0].matchAll(/<option value="([^"]+)"[^>]*>([^<]+)</g)];
  assert.deepEqual(opts.map(o => o[1]), Object.keys(PRESETS));
  for (const [, k, label] of opts) assert.equal(label, PRESETS[k].label, k);
  for (const P of Object.values(PRESETS)) assert.ok(P.M >= 3 && P.M <= 8);
});

test('page states: PR presets reconstruct with delay Mm₀ + M − 1; the others do not; the DFT routes agree', () => {
  for (const key of ['pu3', 'pu4']) { const S = bankState(key, DEFAULTS.btheta); assert.ok(S.A.energy < 1e-10 && S.R.err < 1e-10 && S.pr.err < 1e-10); assert.equal(S.R.d, S.bank.M * S.pr.m + S.bank.M - 1); }
  for (const key of ['pu6q', 'dft5']) assert.ok(bankState(key, DEFAULTS.btheta).A.energy > 1e-6);
  assert.ok(dftState(DEFAULTS.dM, DEFAULTS.dN).diff < 1e-10);
});

test('one convention note states the frequency unit and the page choices', () => {
  const notes = html.match(/<p class="convention-note">[\s\S]*?<\/p>/g) ?? [];
  assert.equal(notes.length, 1); assert.match(notes[0], /[Tt]his page uses/i); assert.match(notes[0], /rad\/sample/); assert.match(notes[0], /W = e\^\{−j2π\/M\}/);
  assert.match(html, /maximally decimated<\/strong> when the decimation factor equals the number of channels M/);
  assert.match(html, /X̂\(z\) = Σ_\{ℓ=0\}\^\{M−1\} A_ℓ\(z\) X\(W\^ℓ z\)/); assert.match(html, /<strong>P<\/strong>\(z\) = <strong>R<\/strong>\(z\)<strong>E<\/strong>\(z\), in that order/);
  assert.doesNotMatch(html.replace(/<[^>]+>/g, ' '), /the course|the instructor|in class|lecture|slides|syllabus|course convention/i);
});

test('conventions, sources and scope are stated neutrally', () => {
  assert.match(html, /W = e\^\{−j2π\/M\}/); assert.match(html, /its pole is at z = −a/); assert.match(html, /per block of M input samples, which gives one output sample per channel/); assert.match(html, /R\(z\)E\(z\) = c z\^\{−m₀\} I/);
  assert.match(html, /<strong>Topics:<\/strong>/);
  assert.match(html, /href="https:\/\/waveletsandsubbandcoding\.org\/" rel="noopener noreferrer">/);
  for (const slug of ['roots-of-unity', 'z-transform']) assert.match(html, new RegExp(`href="https://rhhanson-umd\\.github\\.io/math/${slug}/"`));
  for (const page of ['qmf-perfect-reconstruction', 'polyphase-noble']) assert.match(html, new RegExp(`href="\\./${page}\\.html"`));
  assert.doesNotMatch(html, /transcript|board photo|audit|recording|verified|confirmed|handwritten|inspected|homework|HW ?\d|recitation|\bexams?\b/i);
  assert.doesNotMatch(html + js, /drive\.google\.com|docs\.google\.com|elms\.umd\.edu|github_pat_/i);
});

test('practice text, solutions and grading agree with the answers', () => {
  for (let s = 1; s < 200; s++) {
    const P = practiceProblem(s), sol = solutionText(P), t = problemText(P);
    assert.ok(!/-\d/.test(t + sol.join('')), t); assert.equal(sol.length, 3);
    assert.ok(sol[0].includes(`= ${P.answers.kept}.`) && sol[1].includes(`Total ${P.answers.polyphase}.`) && sol[2].includes(`${fmt(P.answers.centre, 4)}π`));
    assert.deepEqual(grade(P.answers, [P.answers.kept, P.answers.polyphase, P.answers.centre].map(String)), [true, true, true]);
    assert.deepEqual(grade(P.answers, ['', '1.5', String(P.answers.centre + 0.01)]), [false, false, false]);
  }
});

test('the index and learning guide list the lesson in the multirate topic', () => {
  for (const page of ['index.html', 'study-guide.html']) {
    const s = read(page), block = s.match(/id="(?:guide-)?multirate"[\s\S]*?<\/details>/)[0];
    assert.match(block, /href="\.\/visualizations\/m-channel-filter-bank\.html"/, page);
    assert.match(block, /· 7 interactives/, page);
  }
});

test('subband coding: the steps, the rates and the variances printed on the page', () => {
  const sec = html.match(/<section class="lab-panel" id="subband"[\s\S]*?<\/section>/)[0];
  const txt = sec.replace(/<[^>]+>/g, '');
  const fs = 32000, M = 4, ranges = [4, 2, 1, 0.5], equal = [8, 7, 6, 5], coarse = [8, 6, 4, 2];
  const frac = s => { const [a, b] = s.split('/').map(Number); return b ? a / b : a; };
  const sci = v => { const e = Math.floor(Math.log10(v)); const m = (v / 10 ** e).toFixed(2); const sup = String(e).replace('-', '⁻').replace(/\d/g, d => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]); return `${m} × 10${sup}`; };
  const rows = [...sec.match(/<tbody>([\s\S]*?)<\/tbody>/)[1].matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(r => [...r[1].matchAll(/<t[hd][^>]*>([^<]*)<\/t[hd]>/g)].map(c => c[1]));
  assert.equal(rows.length, M);
  rows.forEach((r, k) => {
    assert.equal(Number(r[0]), k); assert.equal(Number(r[1]), ranges[k]);
    assert.equal(Number(r[2]), equal[k]); assert.equal(frac(r[3]), ranges[k] / 2 ** equal[k]);
    assert.equal(Number(r[4]), coarse[k]); assert.equal(frac(r[5]), ranges[k] / 2 ** coarse[k]);
    assert.equal(r[6], sci((ranges[k] / 2 ** coarse[k]) ** 2 / 12));
  });
  // The equal-step allocation gives the same step 1/64 in every band, the step of the full-band 8-bit coder of range 4.
  for (let k = 0; k < M; k++) assert.equal(ranges[k] / 2 ** equal[k], 4 / 2 ** 8);
  let rEq = 0, rCo = 0; for (let k = 0; k < M; k++) { rEq += (fs / M) * equal[k]; rCo += (fs / M) * coarse[k]; }
  assert.equal(rEq, 208000); assert.equal(rCo, 160000); assert.equal(fs * 8, 256000);
  assert.equal(fs * 8 - rEq, 48000); assert.equal(rEq - rCo, 48000);
  for (const s of ['Each band runs at 32000/4 = 8000 samples/s', 'R = 8000·(8 + 7 + 6 + 5) = 208 000 bits/s = 208 kbit/s', 'R = 8000·(8 + 6 + 4 + 2) = 160 kbit/s',
    'the step 4/2⁸ = 1/64 and costs 32000·8 = 256 kbit/s', 'for 48 kbit/s less', 'a further 48 kbit/s', 'Δ = 2A / 2b', 'variance Δk²/12 per sample'])
    assert.ok(txt.includes(s), s);
  assert.match(txt, /standard model of uniform quantization, not an exact result/);
});

test('subband coding: a paraunitary bank reconstructs exactly, and quantizing its subbands adds error of the modelled size', () => {
  const bank = makeBank('pu4', DEFAULTS.btheta), M = bank.M, H = bank.H.map(h => h.map(c => c[0])), F = bank.F.map(h => h.map(c => c[0]));
  const conv = (a, b) => { const y = new Array(a.length + b.length - 1).fill(0); a.forEach((u, i) => b.forEach((v, j) => { y[i + j] += u * v; })); return y; };
  let s = 2024; const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648 - 0.5; };
  const x = Array.from({ length: 4000 }, () => 2 * rnd());
  const run = q => {
    let y = null;
    H.forEach((h, k) => {
      const v = conv(h, x).filter((_, n) => n % M === 0).map(q), u = [];
      v.forEach(t => { u.push(t); for (let i = 1; i < M; i++) u.push(0); });
      const w = conv(F[k], u); y = y ? y.map((t, n) => t + (w[n] ?? 0)) : w;
    });
    return y;
  };
  const exact = run(v => v);
  // Delay and gain of the unquantized bank, found by matching the output to x.
  let d = 0, best = -Infinity;
  for (let t = 0; t < 40; t++) { const c = x.reduce((a, v, n) => a + v * exact[n + t], 0); if (Math.abs(c) > best) { best = Math.abs(c); d = t; } }
  const c = x.reduce((a, v, n) => a + v * exact[n + d], 0) / x.reduce((a, v) => a + v * v, 0);
  close1(c, 1, 1e-10);
  assert.ok(x.every((v, n) => Math.abs(exact[n + d] - v) < 1e-10));
  const delta = 1 / 64, quant = v => delta * (Math.floor(v / delta) + 0.5);
  const y = run(quant), start = 100, stop = x.length - 100;
  let e2 = 0; for (let n = start; n < stop; n++) e2 += (y[n + d] - x[n]) ** 2;
  const perSample = e2 / (stop - start), model = delta ** 2 / 12;
  assert.ok(perSample > 0.8 * model && perSample < 1.2 * model, `${perSample} against ${model}`);
});
