---
gsd_state_version: 1.0
milestone: v1.43
milestone_name: Counterplay and the v2.0 decision
status: local_experiment
last_updated: "2026-12-14"
---

# Project state

The [v1.43 comparison](v1.43.md) completed all 288 local Matches and one 32-Match follow-up. **JSON and Clear remain the defaults.** The [24-Match Structured Scout retest](v1.43-fallback.md) recovered the loss at #560 but turned two draws into losses. Provisionally retain JSON with Clear pending player evidence. The [v1.41 plan](v1.41.md) favored Structured orders for v2.0. Adoption and release remain with the owner. [Cover](v1.42.md) stays opt-in.

With Structured orders held fixed, the [limited cover study](v1.43-cardinal.md) favors testing existing Stone cover against Clear first. One-square rules remain research-only. No independent players participated. The [earlier rules comparison](../docs/counterplay-trial.md) tests communication under Clear. Keep both questions separate from first-time onboarding.

**v1.40 still awaits independent playtesting.** Start with the [player guide](../docs/local-alpha.md#your-first-two-strategies) or use `pnpm playtest` in a separate checkout and a fresh browser profile. The [facilitator guide](../docs/playtest.md) covers preparation, resets and anonymous observations. The next decision depends on where new players stop before revising their Strategy. No participants have been observed yet.

See [v1.40 scope and checks](v1.40.md), [v1.39 local alpha](v1.39.md) and the [remaining counted requirements](../docs/alpha-counted.md). Play stays local and unranked. The Go queue owns execution, the old worker rejects execution and no hosted deployment authority is installed.

[v1.37](MILESTONES.md) is the latest release. **v1.38 closed as a partial experiment** on December 12, 2026. Phases 262–264 completed under the revised scope. Phase 265 stopped during Plan 16. Phases 266–270 are deferred. No run, approval or release is pending.

The last attempt ended with SIGKILL of unknown cause after 25 successful terminal records in 36 scheduled slots. The single retained check rejected the expired window. The 75 cumulative charges stand, including 50 earlier charges. There is no accepted league result, freeze, holdout opening, counted play, production change or v1.38 tag. Do not resume from an old plan or approval.

The [offline retest](v1.38-RETEST.md) and [local walkthrough](../README.md) are available. See the [research summary](research/SUMMARY.md) for interpretation and the [roadmap](ROADMAP.md) for recommendations.

## Local server

Use the pinned Node version and reinstall from the lockfile before restarting the launcher. The compiled friends server requires accounts and binds to loopback. On startup it updates the local database password without replacing the volume. See [credentials and resource limits](../docs/local-alpha.md#credentials-and-resource-limits). Local Python containers now use Python 3.13 with the existing 3.9 grammar check. Treat historical results as tied to their original runtime.

## Local usability

The [local alpha guide](../docs/local-alpha.md) covers invitations, the first practice Match and replay controls. The Workshop warns before discarding edits and restores saved Match choices on browser Back. Signed-in recovery uses one encrypted browser copy per account while the same launcher runs. Only submitted revisions survive a server restart. Guest drafts stay in memory. Recent solo history shows the latest 12 Matches. Public practice replay labels refer to sides, including when an owner opens the link.

## Local performance and recovery

The [measurements and verification record](local-alpha-performance.md) cover the pass after `c73b5610`. Launch with one slot by default or use `COWARDS_LOCAL_MATCH_SLOTS=2 pnpm serve:friends` for rooms on a host with spare capacity. See [capacity and recovery](../docs/local-alpha.md#choose-queue-capacity). The original friends server stayed up during testing. A normal launcher restart picks up the changes.

Across three warm Chromium samples, two slots cut median exhibition standings time from 24.50 to 16.48 seconds and round-robin time from 56.76 to 38.67 seconds. A separate solo refresh comparison cut median time from completion to visible replay link from 678 to 221 ms over six warm runs per setting, at two extra reads per Match. The runtime now checks each revision against the bounded submission cache and reaps Docker clients. Each Match gets new guest containers. A live Go kill and restart preserved two pending jobs, withheld standings and recovered only the two abandoned conditions by entrant retry. No rule, scoring, database schema or counted change. The next useful experiment is to measure concurrent startup of the two isolated containers within one Match.

## Integrity and earlier verification

Both v1.37 integrity suites passed all 74 tests. Local practice uses a separate full-Match v1.19 entry point for plain isolated results. The authenticated API is unchanged. Five private callers now share the kernel driver for bounded offline inspection without recorder evidence. The historical audit fixture is shared by two assertions. No experiment was reopened. All 35 solo follow-up Matches matched across full Chronicles, outcomes and reconstructed states after normalizing generated IDs.

See `git show b43e9ba0:.planning/STATE.md` for December 12 results. The historical replay audit depends on the original manifest, the v1.4 tag and the pinned commit reconstructed from reachable changes. Keep those inputs intact.

## Local iteration

A practice series pairs one submitted revision against five fixed opponents, four conditions each. The Workshop reads the most recent 12 runs from PostgreSQL through Go. Complete, compatible runs can be compared by position. System failures have no payoff. The [instructions](../README.md#compare-strategy-revisions) cover launching, reviewing and repeating a series.

## Historical records

The last tree before v1.39.1 is `ef3cdc6a762ad5fa8c9926ba4f2c7b014d815fb6`. The cleanup archived 250 superseded research source and test files and 301 related records. To find a path, run `git ls-tree -r --name-only ef3cdc6a -- scripts .planning`. Use `git show ef3cdc6a:path/to/file` to inspect it. For an individual proof, use the revision named in its record. Old approvals remain inactive.

The full planning tree before cleanup is in commit `db1f9ae5`. Use `git show db1f9ae5:.planning/STATE.md` for the old log or `git ls-tree -r --name-only db1f9ae5 .planning` to locate a file. Historical checks that bind old tracking text or source hashes belong at their original revisions.

Files under `artifacts/`, `phases/`, `milestones/`, `milestone-proposals/`, `debug/` and `tools/` include verification inputs and historical utilities. Their filenames, digests or contents are referenced by code. Treat them as evidence, separate from the current handoff.
