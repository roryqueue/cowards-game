---
gsd_state_version: 1.0
milestone: v1.39
milestone_name: Playable competitive alpha
status: complete
last_updated: "2026-12-13"
---

# Project state

**v1.39 is complete for local, unranked play.** Browser tests completed a two-player exhibition and a three-player round robin. The Docker matrix passed all 80 cases. No release tag was created.

Run `pnpm dev:friends` for the [local alpha](../docs/local-alpha.md). Each account can practice on either arena and join an unranked exhibition or round robin. See the [implementation and verification record](v1.39.md) and [remaining counted requirements](../docs/alpha-counted.md). No hosted deployment authority is installed.

[v1.37](MILESTONES.md) is the latest release. **v1.38 closed as a partial experiment** on December 12, 2026. Phases 262–264 completed under the revised scope. Phase 265 stopped during Plan 16. Phases 266–270 are deferred. No run, approval or release is pending.

The last attempt ended with SIGKILL of unknown cause after 25 successful terminal records in 36 scheduled slots. The single retained check rejected the expired window. The 75 cumulative charges stand, including 50 earlier charges. There is no accepted league result, freeze, holdout opening, counted play, production change or v1.38 tag. Do not resume from an old plan or approval.

The [offline retest](v1.38-RETEST.md) and [local walkthrough](../README.md) are available. See the [research summary](research/SUMMARY.md) for interpretation and the [roadmap](ROADMAP.md) for recommendations.

## Earlier verification

See `git show b43e9ba0:.planning/STATE.md` for December 12 results. The historical replay audit depends on the original manifest, the v1.4 tag and the pinned commit reconstructed from reachable changes. Keep those inputs intact.

## Local iteration

A practice series pairs one submitted revision against five fixed opponents, four conditions each. The Workshop reads the most recent 12 runs from PostgreSQL through Go. Complete, compatible runs can be compared by position. System failures have no payoff. The [instructions](../README.md#compare-strategy-revisions) cover launching, reviewing and repeating a series.

## Historical records

The full planning tree before cleanup is in commit `db1f9ae5`. Use `git show db1f9ae5:.planning/STATE.md` for the old log or `git ls-tree -r --name-only db1f9ae5 .planning` to locate a file. Historical checks that bind old tracking text or source hashes belong at their original revisions.

Files under `artifacts/`, `phases/`, `milestones/`, `milestone-proposals/`, `debug/` and `tools/` include verification inputs and historical utilities. Their filenames, digests or contents are referenced by code. Treat them as evidence, separate from the current handoff.
