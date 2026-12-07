// Decides whether a change needs the browser suite. The `browser` job always runs and reports, so it can be a
// required check, but it installs Chromium and runs Playwright only when the change touches something the suite
// exercises. A change to docs, content data or Python tooling alone ends in seconds.
// Usage in CI: git diff --name-only BASE HEAD | node browser/relevant.mjs >> "$GITHUB_OUTPUT"
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

/** Paths the browser suite depends on. */
export const RELEVANT=[/^site\//,/^browser\//,/^playwright\.config\.mjs$/,/^package(-lock)?\.json$/,/^\.github\/workflows\/browser\.yml$/];

/** True if any changed path matters to the browser suite. An empty list (nothing to compare) runs the suite. */
export const needsBrowser=files=>files.length===0||files.some(f=>RELEVANT.some(r=>r.test(f)));

if(process.argv[1]===fileURLToPath(import.meta.url)){
 const files=readFileSync(0,'utf8').split('\n').map(s=>s.trim()).filter(Boolean),run=needsBrowser(files);
 console.error(run?`browser suite needed: ${files.filter(f=>RELEVANT.some(r=>r.test(f))).slice(0,5).join(', ')||'no file list'}`:`browser suite skipped: ${files.length} changed file(s), none under site/, browser/ or the test setup`);
 console.log(`run=${run}`);
}
