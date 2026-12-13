---
gsd_state_version: 1.0
milestone: v1.38
milestone_name: Competitive Strategy Factory and Adversarial League
current_phase: 265
current_phase_name: serious-current-rules-league-and-development-red-team
status: closed_partial
stopped_at: Offline retest delivered. No league restart.
last_updated: "2026-12-13"
last_activity: 2026-12-13
last_activity_desc: Tested Relay's selection filter across three other Strategies and measured counterplay on both arenas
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

- A local Workshop edit and a throwing TypeScript Strategy both completed through Go and Docker and opened public replays after reload. The [service job](https://github.com/roryqueue/cowards-game/actions/runs/48989391536/job/150680184312) passed on Ubuntu 24.04. Practice is unranked and uses the Smoke arena.
- The historical replay audit can reconstruct the exact pinned commit `4fab0afc` from 18 reachable changes in a temporary Git object store. Keep the original manifest and the v1.4 tag.
- Product verification and research source checks are separate. The smoke script supplies its fixture owner. Formatting checks cover new and previously clean files. The repository-wide backlog remains visible through `pnpm format:check`.
- All seven [product CI jobs](https://github.com/roryqueue/cowards-game/actions/runs/48990713845) passed after pinning Rust and Wasmtime. Private research stays closed.
- In one local Vanguard Pressure versus Reckless Match, the first Advance came at sequence 9, the first Backstab at 159 and the first Push at 476. The browser check compared each event with the preceding position at 1280, 390 and 320 pixels. The four offline recordings also passed at these widths. The later playtest surfaced confusion about the term “Advance credit”. Replay explains that a Push does not satisfy the displaced Soldier’s movement requirement. No new league run took place.

## Local iteration

A practice series pairs one submitted revision against five fixed opponents, four conditions each. The Workshop reads the most recent 12 runs from PostgreSQL through Go. Complete, compatible runs can be compared by position. System failures have no payoff. The [instructions](../README.md#compare-strategy-revisions) cover launching, reviewing and repeating a series.

## Historical records

The full planning tree before cleanup is in commit `db1f9ae5`. Use `git show db1f9ae5:.planning/STATE.md` for the old log or `git ls-tree -r --name-only db1f9ae5 .planning` to locate a file. Historical checks that bind old tracking text or source hashes belong at their original revisions.

Files under `artifacts/`, `phases/`, `milestones/`, `milestone-proposals/`, `debug/` and `tools/` include verification inputs and historical utilities. Their filenames, digests or contents are referenced by code. Treat them as evidence, separate from the current handoff.
