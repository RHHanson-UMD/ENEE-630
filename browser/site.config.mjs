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
  align:{},
  axe:{},
  overflow:{
  'visualizations/levinson-durbin.html':['375'],
  },
 },
};
