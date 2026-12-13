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

The v1.39.1 maintenance pass removed obsolete demos, redundant Workshop source access and the retired worker's execution dependencies. The worker still rejects execution. Account-owned source reads go through Go. Both legacy source routes still return private, non-cacheable refusals for valid requests. The local runtime, game rules and historical replay inputs are unchanged.

[v1.37](MILESTONES.md) is the latest release. **v1.38 closed as a partial experiment** on December 12, 2026. Phases 262–264 completed under the revised scope. Phase 265 stopped during Plan 16. Phases 266–270 are deferred. No run, approval or release is pending.

The last attempt ended with SIGKILL of unknown cause after 25 successful terminal records in 36 scheduled slots. The single retained check rejected the expired window. The 75 cumulative charges stand, including 50 earlier charges. There is no accepted league result, freeze, holdout opening, counted play, production change or v1.38 tag. Do not resume from an old plan or approval.

The [offline retest](v1.38-RETEST.md) and [local walkthrough](../README.md) are available. See the [research summary](research/SUMMARY.md) for interpretation and the [roadmap](ROADMAP.md) for recommendations.

## Local performance and recovery

The [measurements and verification record](local-alpha-performance.md) cover the pass after `c73b5610`. Launch with one slot by default or use `COWARDS_LOCAL_MATCH_SLOTS=2 pnpm dev:friends` for rooms on a host with spare capacity. See [capacity and recovery](../docs/local-alpha.md#choose-queue-capacity). The original friends server stayed up during testing. A normal launcher restart picks up the changes.

Across three warm Chromium samples, two slots cut median exhibition standings time from 24.50 to 16.48 seconds and round-robin time from 56.76 to 38.67 seconds. Solo improvement is uncertain. The runtime now checks each revision against the bounded submission cache and reaps Docker clients. Each Match gets new guest containers. A live Go kill and restart preserved two pending jobs, withheld standings and recovered only the two abandoned conditions by entrant retry. No rule, scoring, database schema or counted change. The next useful measurement is the delay between terminal persistence and the practice replay link.

## Earlier verification

The v1.37 creation inventory still flags six paths present at `ef3cdc6a`. The local unranked runtime calls `MATCH_KERNEL.runMatchV119` directly. The public versioned function requires authenticated runtime results that this mode cannot supply. Five private research tools step the kernel directly. The aggregate boundary monitor reports the same inventory. Keep these findings visible when evaluating any future counted path.

See `git show b43e9ba0:.planning/STATE.md` for December 12 results. The historical replay audit depends on the original manifest, the v1.4 tag and the pinned commit reconstructed from reachable changes. Keep those inputs intact.

## Local iteration

A practice series pairs one submitted revision against five fixed opponents, four conditions each. The Workshop reads the most recent 12 runs from PostgreSQL through Go. Complete, compatible runs can be compared by position. System failures have no payoff. The [instructions](../README.md#compare-strategy-revisions) cover launching, reviewing and repeating a series.

## Historical records

The last tree before v1.39.1 is `ef3cdc6a762ad5fa8c9926ba4f2c7b014d815fb6`. The cleanup archived 250 superseded research source and test files and 301 related records. To find a path, run `git ls-tree -r --name-only ef3cdc6a -- scripts .planning`. Use `git show ef3cdc6a:path/to/file` to inspect it. For an individual proof, use the revision named in its record. Old approvals remain inactive.

The full planning tree before cleanup is in commit `db1f9ae5`. Use `git show db1f9ae5:.planning/STATE.md` for the old log or `git ls-tree -r --name-only db1f9ae5 .planning` to locate a file. Historical checks that bind old tracking text or source hashes belong at their original revisions.

Files under `artifacts/`, `phases/`, `milestones/`, `milestone-proposals/`, `debug/` and `tools/` include verification inputs and historical utilities. Their filenames, digests or contents are referenced by code. Treat them as evidence, separate from the current handoff.
