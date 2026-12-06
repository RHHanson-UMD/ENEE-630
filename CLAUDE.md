# ENEE 630: entry point for AI development agents

This file is a short index. The binding rules are in [AGENTS.md](AGENTS.md); where this
file and AGENTS.md differ, AGENTS.md and the owner's current instructions win.

## Read in this order

1. [AGENTS.md](AGENTS.md): mission, source-evidence rules, publication boundaries, architecture.
2. [SECURITY.md](SECURITY.md): reporting and credential-exposure response.
3. Canonical Learning Lab standards, **at portal revision `99e3aeb`** (CROSS-PLATFORM.md and FIGURE-PROVENANCE.md version 1.1, the others version 1.0):
   - [AI-DEVELOPMENT.md](https://github.com/RHHanson-UMD/RHHanson-UMD.github.io/blob/99e3aeb/docs/standards/AI-DEVELOPMENT.md): authority, pace limits, priorities, unattended operation.
   - [INTEGRATION-WORKFLOW.md](https://github.com/RHHanson-UMD/RHHanson-UMD.github.io/blob/99e3aeb/docs/standards/INTEGRATION-WORKFLOW.md): branches, PR evidence, review, deployment states.
   - [MATHEMATICAL-VALIDATION.md](https://github.com/RHHanson-UMD/RHHanson-UMD.github.io/blob/99e3aeb/docs/standards/MATHEMATICAL-VALIDATION.md): independent validation, exact versus numerical claims, discrepancy handling.
   - [SOURCE-PROVENANCE.md](https://github.com/RHHanson-UMD/RHHanson-UMD.github.io/blob/99e3aeb/docs/standards/SOURCE-PROVENANCE.md): source tiers and unlabeled intake.
   - [CROSS-PLATFORM.md](https://github.com/RHHanson-UMD/RHHanson-UMD.github.io/blob/99e3aeb/docs/standards/CROSS-PLATFORM.md): Platform targets and portability: GitHub Pages and Actions first, a Linux static server second.
   - [FIGURE-PROVENANCE.md](https://github.com/RHHanson-UMD/RHHanson-UMD.github.io/blob/99e3aeb/docs/standards/FIGURE-PROVENANCE.md): Figure provenance: every published figure is original or has documented rights, recorded in the figure inventory.
4. [docs/ROADMAP.md](docs/ROADMAP.md): course roadmap, ENEE 630 mathematical acceptance criteria, checkpoint and recovery procedure.
5. The latest checkpoint comment on the project-manager issue (#25) and any open PRs.

If the standards are revised, update the pinned revision here and in AGENTS.md in one reviewed PR.

## Everyday commands

```
npm test                              # Node built-in test runner, test/*.test.mjs
python scripts/check_publication.py   # publication gate (CI also runs it, with Gitleaks)
```

Serve `site/` with any static file server to check pages in a browser; Pages publishes `site/` from `main`.
