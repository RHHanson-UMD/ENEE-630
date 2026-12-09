# ENEE-630: Advanced Digital Signal Processing

Interactive learning companion for University of Maryland ENEE-630.

- Expected site: https://rhhanson-umd.github.io/ENEE-630/
- Main learning portal: https://rhhanson-umd.github.io/

## Local preview

```sh
python -m http.server 8000 -d site
```

Open http://localhost:8000/.

## Mixed review

`site/review.html` draws practice problems at random from every lesson whose
engine exports `practiceProblem(seed)`, grouped by the four topics on the index.
Each engine also exports `problemText`, `solutionText`, `grade`,
`PRACTICE_FIELDS` and `answerKey`. The registry is
`site/visualizations/review-registry.js`; its entries are append-only because
each entry's `index` is part of every problem code. `?seed=<code>` reopens a
problem and `?topic=<id>` preselects one topic. The tally stays in memory.

`node scripts/practice-equivalence.mjs [base]` checks that every lesson page
renders, solves and grades its practice problems exactly as at a base commit.

## Reference sheet

`site/reference.html` lists definitions, conventions and key results restated
from the published lessons, grouped by topic area and subtopic, each with a link
to its lesson and an open source. It prints on Letter
paper; links print with their short names.

## Deploy

This repo is independently deployed with GitHub Actions. In GitHub, choose
Settings > Pages > Build and deployment > Source: GitHub Actions. The workflow
publishes `site/` on pushes to `main`.

## Checks

Run before opening a pull request:

```sh
npm test                                  # engines, lessons and static site checks
python3 scripts/check_publication.py     # publication safety gate
```

`test/static-site.test.mjs` checks `site/` without a browser and with Node
built-ins only. It verifies that:

- every relative `href`/`src` resolves to a file in `site/`, and every `#anchor`
  names an id on its target page;
- ids are unique on each page, and every id a page script looks up exists on that page;
- every `<label for>` names a control, and every input, select and textarea has a label;
- every JavaScript file parses;
- the theme toggle restores, switches and stores the theme, even when storage is blocked.

Each check also runs on the deliberately broken mini-site in
`test/fixtures/static-fixtures.mjs`, written to a temporary directory, to show it
reports exactly the planted defects.

These checks cannot establish contrast, layout at small widths, focus order or
real keyboard behaviour; the browser smoke tests below cover part of that, and the
rest needs checking by hand in a browser. Pattern scanning in
the publication gate is a safeguard, not a guarantee.

Green pull-request checks do not mean the site is live. After a merge, three results
are reported separately: the pull-request checks (math, static and browser tests), the
Deploy GitHub Pages run's `deploy` job on `main`, and its `verify-live` job, which
checks https://rhhanson-umd.github.io/ENEE-630/ itself (see below).

### Browser smoke tests

`browser/smoke.spec.mjs` runs every page in `site/` in headless Chromium
(Playwright), served over HTTP under the Pages base path by `browser/serve.mjs`.
New pages are picked up automatically. For each page it checks:

- no console errors, page errors or failed local requests;
- no horizontal overflow at 375 px and 1280 px;
- at 1280 px, the header brand, the study-tools bar, the on-this-page row and the
  page's first heading start at the same left edge (within 1 px);
- every on-this-page row has at least 2 links;
- no serious or critical axe violations (WCAG 2.1 A and AA, colour contrast included).

It also checks once that the theme toggle switches and persists across reloads
and pages, and that Tab reaches the skip link and the primary navigation with a
visible focus outline. On each lesson with controls, it requires that one
slider, number field, select or button changes what the page shows.

Pages that break a rule today are listed by rule in `browser/site.config.mjs`.
A new failure fails the run, and so does a listed failure that has been fixed,
so the list has to stay exact.

Run locally (installs Chromium into Playwright's cache):

```sh
npm ci
npx playwright install chromium
npm run test:browser
```

In CI, the separate **Browser smoke tests** workflow runs these checks on every
pull request and on `main`, apart from the math tests. Its "Summarize results"
step lists every failed test with its first error lines. On failure, the
`playwright-report` artifact holds the HTML report, traces and screenshots.
Automated checks don't replace a human accessibility review.

### Live site verification

A green deploy does not prove the public site is current, so the `verify-live` job in
`.github/workflows/deploy.yml` checks the site itself once the `deploy` job has finished on `main`. `scripts/verify-live.mjs`
requests every page in `site/` under the course's base path and requires HTTP 200 and a byte-for-byte match with
the deployed commit's copy. It retries for about five minutes while the Pages CDN catches up. If `main` has moved
on, a later run checks the newer deploy, so a mismatch there is reported as a notice rather than a failure. It uses
Node built-ins and curl only. To check from your own machine:

```sh
npm run verify:live
```

`test/live.test.*` exercises it offline against a local stand-in server: a faithful copy passes, while a stale
page, a missing page and a site served at the wrong base path each fail.

### Per-figure checks

`browser/figures.spec.mjs` runs in the same job. For each interactive lesson, `browser/figures/` defines a known input
and the displayed output it must produce. The expected values come from small independent implementations in those
files, never from the page's own code. After the input, the page's reset (or restore/preset) control must restore
exactly the display shown on first load. Each page in `site/visualizations/` must have checks or be listed in
`NO_CONTROLS`. Pages with no reset control are listed in `NO_RESET`, so their reset is visibly untested. A failure
prints the selector and the text actually displayed.

Lesson widgets reset with `<button type="button" data-reset>Reset</button>` inside their `<section>`, handled by
`site/assets/reset.js`: it puts the section's controls back to their values when the page finished loading and fires
`input` and `change`, so the lesson redraws through its own listeners.

The `browser` job always reports, so it can be a required check. It installs Chromium and runs the suite only when a
change touches `site/`, `browser/`, the Playwright config, the package files or the workflow itself; see
`browser/relevant.mjs`. A newer push to the same pull request cancels the older run.

### Page layout
Every page uses one column, the header's 1180 px container: lesson and study pages start on the same left edge as the
brand, the study-tools bar and the on-this-page row, and figures, tables and widgets may use the full width.
Paragraph and list lines are capped at 75ch. The rule is at the end of `site/assets/styles.css`; its `main#main`
selector outranks per-page widths, so a new page needs no layout CSS of its own (a page with a new main class goes
into that selector). `browser/layout.spec.mjs` checks the home page, the study guide and every lesson: left edges
within 1 px and a full-width column at 1280 px, prose near 75 characters, and no horizontal overflow at 375 px.

## Figure provenance

This repository follows the Learning Lab figure provenance standard
([FIGURE-PROVENANCE.md](https://github.com/RHHanson-UMD/RHHanson-UMD.github.io/blob/99e3aeb/docs/standards/FIGURE-PROVENANCE.md)).

- `content/figures.json` holds one record for every published figure: each interactive SVG or canvas (basis
  `original-computed`, generated by the lesson controller and engine named in `generator`, or by the page's own
  script), the favicon, and the owner-created cover. `docs/ASSETS.md` keeps the longer cover-art review.
- `scripts/validate_figures.py` and `schemas/figure-record.schema.json` are vendored unchanged from the portal at
  the commit recorded in `schemas/figure-provenance.vendor.json`. To update them, run
  `python3 scripts/vendor_figure_provenance.py PATH-TO-PORTAL-CHECKOUT FULL-COMMIT-SHA`.
- `test/test_figure_inventory.py` (run by `npm test`) checks:
  - the vendored files against their recorded SHA-256;
  - the records with the validator;
  - that every figure on the site has exactly one record, and no record points to a missing figure.

  **Adding a figure (an `<svg>`, `<img>` or `<canvas>`, or an image file) needs a record in the same PR.**

## Content rules

- Publish original explanations and independently drawn visualizations.
- Attribute textbooks and source examples. Never copy, trace, scan or embed textbook figures or reuse their captions or tables. Where a textbook figure is cited, build an original animation of the same idea with different data, unless it is a standard demonstration from a listed open source. Attribute it neutrally, e.g. ‘Original animation of the idea in [KAY] Fig. 4.2.’ Use the textbook citation key.
- Do not publish unreleased or restricted homework.
- No dates and no lecture, lesson or class numbers anywhere public. Order lessons by how the material builds (`content/course-plan.json`), and cite the textbook section plus an open source, never a lecture or slide deck.
- Even once officially released, confirm permission to republish solutions.
- Keep algorithm math tested independently of the presentation layer.

The course roadmap is illustrative, not an instructor syllabus.

## Navigation and search

`content/course-plan.json` is the single source of teaching order: subject areas
(parts), their subtopics (topics) and each lesson topic's pages, plus outline
topics, each with a summary, an open source and, where listed, a textbook chapter.
`content/course-cards.json` holds the index and study-guide card text, keyed by
id, with no order of its own. `site/visualizations/course-sequence.js` keeps only
the primary navigation. Run `npm run build:sequence` (`node scripts/build-sequence.mjs`)
after edits: it writes the index and study-guide accordions, the reference-sheet
grouping, the Builds on / Next bars, the outline pages under `site/topics/` and
`site/visualizations/course-plan.js` for the review page. Its `--check` mode also
checks the header, Study tools, study-guide topic rows, mastery, Resources and the
shared search index. An outline topic is labelled only "Outline"; when its lesson
is written, set the topic to `lesson` with its pages and the outline page becomes
a redirect. Never hand-edit the generated
`<!-- site-nav -->` block. Lesson section links live in the On this page row.
The former learning-guide URL remains a redirect with its fragment aliases.

`content/mastery-checks.json` retains the original checklist wording and storage
IDs; ticks remain on this device under `enee630-mastery-v1`. Register external
reference URLs and licence text in `content/open-sources.json`; use “See source”
when the licence is undetermined. Resources groups those references by page.
Search defaults to this site. All courses loads the three same-origin course
indexes on the public host; local previews search only their local index.

## Weekly link check

The Monday 09:00 UTC scheduled workflow (or manual dispatch after merge) checks
outside links with a polite standard-library client and maintains one
`link-check` issue for broken links. It never runs on PRs or pushes and never
blocks deployment. Unverified and redirected URLs are reported separately.
Run `python3 scripts/check_external_links.py --report report.md --json result.json`
for a network report, or add `--offline-fixtures test/fixtures/link_check` for a
fully offline dry run. Normal runs exit zero; `--strict` fails on broken links.
The header-only `scripts/link_check_ignore.txt` accepts explicit URL prefixes.
