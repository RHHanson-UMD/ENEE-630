// Registry for browser/figures.spec.mjs. Every page in site/visualizations/ must appear in FIGURES or in
// NO_CONTROLS; the spec fails on a page that is in neither, so a new figure cannot be skipped silently.
import {FIGURES_A} from './part-a.mjs';
import {FIGURES_B} from './part-b.mjs';

/** All checks by page; a page's checks from several parts are concatenated. */
export const FIGURES={};
for(const part of [FIGURES_A,FIGURES_B])for(const [page,checks] of Object.entries(part))(FIGURES[page]??=[]).push(...checks);

/** Pages whose checks cannot test a reset, because the page has no reset, restore or preset control. Adding one
 *  to a page means removing it here and giving its checks a reset. */
export const NO_RESET=[
 'visualizations/arma-shaping.html',
 'visualizations/correlation-matrix.html',
 'visualizations/ifir-multistage.html',
 'visualizations/innovations.html',
 'visualizations/m-channel-filter-bank.html',
 'visualizations/pisarenko-music.html',
 'visualizations/spectrogram.html',
 'visualizations/welch-multitaper.html',
];

/** Pages with nothing to operate, and why. */
export const NO_CONTROLS={};
