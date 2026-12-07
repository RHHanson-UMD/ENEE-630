// Per-course settings for the browser smoke tests.
// known: pages that break a rule today, by rule. A new failure fails the run, and a listed
// failure that no longer occurs also fails, so these lists have to be kept exact.
//   align: which left edges (studyTools, onThisPage, main) are off the brand's edge at 1280 px.
//   axe: serious or critical axe rule ids.
//   overflow: viewport widths ('375', '1280') with horizontal overflow.
// Every entry is a known defect listed as a follow-up in the pull request that added it.
export const SITE={
 base:'/ENEE-630/',
 known:{
  align:{
  'mastery.html':['main'],
  'reference.html':['main'],
  'resources.html':['main'],
  'review.html':['main'],
  'search.html':['main'],
  'study-guide.html':['main'],
  'visualizations/acf-estimation.html':['main'],
  'visualizations/ar-spectral-estimation.html':['main'],
  'visualizations/arma-shaping.html':['main'],
  'visualizations/correlation-matrix.html':['main'],
  'visualizations/decimation-aliasing.html':['main'],
  'visualizations/ifir-multistage.html':['main'],
  'visualizations/innovations.html':['main'],
  'visualizations/kalman-predictor.html':['main'],
  'visualizations/levinson-durbin.html':['main'],
  'visualizations/m-channel-filter-bank.html':['main'],
  'visualizations/pisarenko-music.html':['main'],
  'visualizations/polyphase-noble.html':['main'],
  'visualizations/prediction.html':['main'],
  'visualizations/qmf-perfect-reconstruction.html':['main'],
  'visualizations/sampling-aliasing.html':['main'],
  'visualizations/sparse-recovery.html':['main'],
  'visualizations/spectral-leakage.html':['main'],
  'visualizations/spectrogram.html':['main'],
  'visualizations/taper-bias-variance.html':['main'],
  'visualizations/welch-multitaper.html':['main'],
  'visualizations/wiener-error-surface.html':['main'],
  'visualizations/z-transform-roc.html':['main'],
  },
  axe:{},
  overflow:{
  'visualizations/levinson-durbin.html':['375'],
  },
 },
};
