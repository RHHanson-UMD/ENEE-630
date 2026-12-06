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
from the published lessons, by topic, each with the lecture and notes pages (or
course slides) its lesson cites and a link to the lesson. It prints on Letter
paper; links print with their short names.

## Deploy

This repo is independently deployed with GitHub Actions. In GitHub, choose
Settings > Pages > Build and deployment > Source: GitHub Actions. The workflow
publishes `site/` on pushes to `main`.

## Content rules

- Publish original explanations and independently drawn visualizations.
- Attribute textbooks and source examples. Never copy, trace, scan or embed textbook figures or reuse their captions or tables. When the instructor references a textbook figure, an original animation of the same idea is encouraged: build it from the underlying math with our own generated data, styling and wording, and attribute it neutrally, e.g. ‘Original animation of the idea in [KAY] Fig. 4.2, referenced in Lecture 20.’ Use the syllabus citation key.
- Do not publish unreleased or restricted homework.
- Even once officially released, confirm permission to republish solutions.
- Keep algorithm math tested independently of the presentation layer.

The course roadmap is illustrative, not an instructor syllabus.
