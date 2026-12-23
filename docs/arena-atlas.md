# The Arena Atlas · v3.3

## Selection protocol

Set these limits before looking at any results. Use only the three fixed local scripts. Never use current entries, author feedback, margins, upset counts or highlight counts to pick boards.

- Screen 64 draws for each of 35 championship slots, four research slots and four disposable slots. Take the first eligible draw in each stratum. Keep two alternatives when available. Stop on an empty stratum. Save the seed, exclusions and originals. No replacement based on who wins.
- Keep all 16 Soldiers mobile at the start, with a free orthogonal step and a terrain route to the central four. Require two open middle crossings and a connected playable interior through contraction, with the final four cells clear. Reject duplicate terrain under all eight square symmetries, even with different formations or IDs. Check the official, historical, practice, rehearsal, research and championship partitions together.
- Interleave open maneuver, narrow passages, split fronts, traps, flank pressure, closing edge routes, shelter and congestion. Require all eight problems, at least four formations, both light and dense terrain in each half and 9/12 or 7/10 rotationally symmetric boards. Use the first ten for the shorter season. The first board changes both terrain and formation from Smoke.
- On every championship finalist run two four-start comparisons against a common control plus a four-start repeat with both sides' ID order reversed. Allow 420 complete SDK simulations, with at most 60 more for edits or replacements per pool. Stop at the cap or any incomplete comparison. Keep the work outside championship evidence.
- Review any elimination before both players act, a team wiped out before the first contraction, no contact or disconnected opposing forces at a Round start in at least half the eight ordinary starts, or seven wins in eight for one physical side or initiative order. Record a decision and reason before freezing. Early losses signal risk, not proof they are forced. Record contraction losses, observed contact, changes by approach and ID sensitivity. These scripts cannot establish expert balance or enjoyment.

## Curate locally

Use the pinned Node and pnpm at the repository root. Run `pnpm atlas gallery` and open `.strategy-lab/atlas/gallery.html` for the standalone practice gallery. Compare Drift and Rampart from Spectator, Blue or Orange and move the contraction slider. Authors get only [public practice](../scripts/championship/atlas/practice.json), [construction limits](../scripts/championship/authors/sdk.md) and the SDK in their isolated image. Official practice and the unscored exhibition still use Smoke.

```sh
pnpm atlas sample init
pnpm atlas sample preview
open .strategy-lab/atlas/sample/preview.html
pnpm --silent atlas sample show 1
printf '%s' '{"name":"North Gate","reason":"Name the passage for the match card"}' | pnpm atlas sample edit 1
pnpm atlas sample calibrate
```

Choose a fresh lowercase pool ID. All files except the standalone practice gallery are private. Never mount this checkout in an author environment. Keep `pool.json` and the private seed together. Supply the saved 64-digit hexadecimal seed after `init` under a new ID to reproduce the original draws on the same commit.

### Carry layouts into a new ruleset

For an unfrozen pool from an earlier ruleset, run `pnpm atlas sample-v4 fork sample`. The destination must be new. Atlas reads the source pool and preserves its seed, exclusions, slot order, alternatives and saved edits. The new private preview starts with no trials or warning approvals. Keep the source directory intact for historical comparisons.

Use `pnpm --silent atlas sample-v4 show 1` to check the selection. Apply any separate design notes with `edit` before running `pnpm atlas sample-v4 calibrate`. This runs all 420 starts on the current rules. Resume interruptions in that same destination. Review fresh warnings there. Never copy trial files or replace a historical rules marker.

### Review the selection

Slots 1–12 are regular, 13–14 league reserves, 15–17 quarterfinals, 18–19 quarterfinal reserves, 20–24 semifinals, 25–26 semifinal reserves, 27–29 and 30–33 the two final segments, 34–35 final reserves, 36–39 withheld research and 40–43 disposable rehearsal. A top-four field skips the quarterfinal allocation. Skipped boards stay hidden. The [terrain fingerprints](../scripts/championship/atlas/released.json) cover the official catalog, five v2.2 studies, Crossing, Divide, strategic generalization and the v3.1 fixtures. Extend the list with `shape(terrainStones)` from [geometry](../scripts/championship/atlas/geometry.mjs) for additional released boards **before** generating a new pool.

Compare the selected board and alternatives in the private preview. Use `edit N` with JSON on stdin. Include a reason and any of `option` (1 is the original), `name`, `terrainStones`, `atlasStarts` or the descriptive labels `formation` and `terrain`. Supply entire coordinate arrays. Keep the assigned tactical problem. The CLI rechecks the pool before saving, retains each edit and clears review. A changed geometry needs fresh calibration. Blue IDs 1–8 then Orange IDs 1–8 determine array order. Both sides face forward, as required by the rules. Symmetry compares the exchanged, rotated formations and facings without IDs.

Reopen the preview after calibration. Use **Awaiting review** to compare a flagged board with its first alternative when available. Press prioritizes nearby enemies, Guard the interior, and their common opponent Rescue the edge. Contact means an acting Soldier saw an adjacent ACTIVE enemy. A seal means terrain and STONE disconnected all ACTIVE opposing pairs at a Round start. Changes count different outcomes including draws in matched conditions.

Inspect flagged slots with `show N`. Replace a defective layout, or use `edit N` with `{"review":true,"reason":"…"}` to record why a warning is acceptable after inspection. Run calibration again after replacements. Keep movement, role, pressure and density varied across the schedule.

## Rehearse and recover

Use the practice images and Chromium from the [director guide](championship.md). These commands use disposable slots and scripted entrants. They leave championship and research slots untouched.

```sh
pnpm championship:image
pnpm championship:test
node --import tsx scripts/championship/atlas/browser.mjs sample
node --import tsx scripts/championship/rehearse.mjs atlas-demo sample
node --import tsx scripts/championship/atlas/parity.mjs atlas-demo
node --import tsx scripts/championship/browser.mjs atlas-demo
```

Use a new rehearsal ID each time. After an interruption confirm the pool command and all four calibration workers have stopped before clearing a stale `operator.lock`. Rerun `calibrate` with the same pool and checkout. It reuses completed trial files by geometry and ordinal. Restore missing or inconsistent private files from backup. For a prepared event follow [director recovery](championship.md#evidence-and-recovery).

## Freeze and verify

**Operator decision before play.** After the shortlist passes review, supply a private JSON file containing `teams` (unique id and model per entry), `cutoff` (4 or 8), `days` (10 or 12) and optional `openingMinutes` (25–30). Freeze once with `pnpm atlas POOL freeze < roster.json`. Keep `frozen.json` private. Use it as stdin to `pnpm championship EVENT prepare`. Keep a separate dated copy of `commitment.json` and its root with the verifier before anyone plays. A digest alone cannot attest to its date. Changes to settings, order, stage, geometry, IDs or names require a new pre-event commitment and invalidate the old proofs. Never replace a schedule during play.

Each verified release includes one `opening`. For independent verification pipe JSON containing the original `commitment` and that `opening` to `pnpm --silent atlas verify ROOT`, using the separately recorded root. Compare the board ID to each released game in that stage and the opening to its replay. Check the unscored Smoke games separately.

Hash compact UTF-8 JSON with SHA-256 and lowercase hex. Sort object keys recursively, retain array order and use integer numbers. The root hashes `["atlas-root-v1",commitment]`. Each ordered entry hashes `["atlas-board-v1",settings,slot,salt,board]` with its own secret 32 random bytes encoded as hex. For the geometry ID hash `["atlas-12-up-down-v1",starts,terrain]` with each cell encoded as `12*y+x`, starts in Soldier ID order and terrain in increasing order. No secret salt is shared between openings.

The [Cup adapter](../scripts/championship/atlas/cup.mjs) checks all four starts for every parallel tie before returning a common batch. Give it only locked ties and verified evidence. Use the next fresh reserve for all ties still level in that stage, up to two, then prefer the higher seed. League ties use [the separate league procedure](championship.md#format-and-ties) and stop unresolved after two reserves. For the [full edition](championship-edition.md), include the year and edition number at freeze. This commits seed ordering, replay-only scouting and the Cup window length as well.
