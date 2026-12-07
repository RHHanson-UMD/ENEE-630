import {defineConfig,devices} from '@playwright/test';
import {SITE} from './browser/site.config.mjs';

const PORT=4173,url=`http://127.0.0.1:${PORT}${SITE.base}`;
export default defineConfig({
 testDir:'browser',
 testMatch:'*.spec.mjs',
 fullyParallel:true,
 workers:process.env.CI?3:undefined,
 forbidOnly:!!process.env.CI,
 retries:0,
 timeout:30_000,
 reporter:process.env.CI?[['list'],['github'],['json',{outputFile:'test-results/results.json'}],['html',{open:'never'}]]:[['list']],
 use:{baseURL:url,trace:'retain-on-failure',screenshot:'only-on-failure'},
 projects:[{name:'chromium',use:{...devices['Desktop Chrome']}}],
 webServer:{command:'node browser/serve.mjs',url,reuseExistingServer:!process.env.CI,env:{PORT:String(PORT),BASE_PATH:SITE.base},timeout:30_000},
});
