---
gsd_state_version: 1.0
milestone: v1.38
milestone_name: Competitive Strategy Factory and Adversarial League
current_phase: 265
current_phase_name: serious-current-rules-league-and-development-red-team
status: closed_partial
stopped_at: Offline retest delivered. No league restart.
last_updated: "2026-12-12"
last_activity: 2026-12-12
last_activity_desc: Consolidated planning history and assessed local verification
progress:
  total_phases: 9
  completed_phases: 3
  percent: 33
---

# Project state

[v1.37](MILESTONES.md) is the latest release. **v1.38 closed as a partial experiment** on December 12, 2026. Phases 262–264 completed under the revised scope. Phase 265 stopped during Plan 16. Phases 266–270 are deferred. No run, approval or release is pending.

The last attempt ended with SIGKILL of unknown cause after 25 successful terminal records in 36 scheduled slots. The single retained check rejected the expired window. The 75 cumulative charges stand, including 50 earlier charges. There is no accepted league result, freeze, holdout opening, counted play, production change or v1.38 tag. Do not resume from an old plan or approval.

The [offline retest](v1.38-RETEST.md) and [local walkthrough](../README.md) are available. See the [research summary](research/SUMMARY.md) for interpretation and the [roadmap](ROADMAP.md) for recommendations.

## Verification on December 12

- Typechecking, engine tests, the v1.37 post-tag check, service import checks and worker retirement checks passed. The standalone walkthrough served successfully. All nine replay smoke cases passed with the [fixture owner setting](../README.md#run-locally). All four private recordings passed at three screen widths.
- Two [historical replay tests](../packages/replay/src/historical-v1-4.test.ts) require commit `4fab0afc`. The commit was missing locally and origin rejected the fetch. Both source blobs at `db1f9ae5` match the manifest. Recover the original commit or independently verify its provenance before any change to the pins.
- `pnpm test:fast` stopped at formatting with 640 files flagged before cleanup. The private league checker flagged five import paths. Two lab assertions still expect the v15-5 mode to be rejected, and two tests exceeded five seconds.
- In the [pre-cleanup CI run](https://github.com/roryqueue/cowards-game/actions/runs/48975967060), the installed Playwright version rejected Ubuntu 26.04 during Chromium setup. The [planner cleanup test](../scripts/lib/v1-38-planner-supervised-runtime.test.ts#L205) also failed locally and in CI. It expects an exception when cleanup fails.

## Historical records

The full planning tree before cleanup is in commit `db1f9ae5`. Use `git show db1f9ae5:.planning/STATE.md` for the old log or `git ls-tree -r --name-only db1f9ae5 .planning` to locate a file. Historical checks that bind old tracking text or source hashes belong at their original revisions.

Files under `artifacts/`, `phases/`, `milestones/`, `milestone-proposals/`, `debug/` and `tools/` include verification inputs and historical utilities. Their filenames, digests or contents are referenced by code. Treat them as evidence, separate from the current handoff.
