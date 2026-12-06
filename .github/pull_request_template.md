## Summary

<!-- What changes and why. Link the issue. -->

## Checks

- [ ] `npm test` passes (Node tests, then the Python figure-provenance tests).
- [ ] `python3 scripts/check_publication.py` passes.

## Figure provenance ([FIGURE-PROVENANCE.md](https://github.com/RHHanson-UMD/RHHanson-UMD.github.io/blob/99e3aeb/docs/standards/FIGURE-PROVENANCE.md))

- [ ] No figure in this PR was traced, scanned, screenshotted, digitized or copied from a source figure, and none reproduces a source figure's distinctive composition.
- [ ] Every new or changed figure has exactly one record in `content/figures.json` (`test/test_figure_inventory.py` checks this).
- [ ] Reviewer: spot-checked one figure against its recorded basis.
