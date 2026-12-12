# Does keeping distance help?

These two offline studies each cover 96 deterministic Matches with the v1.19 kernel. Both use repository Strategies and the practice Docker adapter without contacting the Workshop, a database or the closed league. They make no changes to game rules.

## Design

Each pairing plays eight positions. Both Smoke and Standard Cross use all four combinations of starting side and initial initiative. The seed stays fixed. Repeating a position checks reproduction and adds no evidence of relative strength.

### Pilot

- **32 starter Matches.** Center Turtle and Escape Artist each face Aggro Chaser and Backstab Hunter. These defenders move only onto empty cells, so they cannot initiate a Push. Escape Artist applies its enemy penalty to the current grid equally for every direction. Treat the comparison as a test of these implementations.
- **32 matched pairs.** Two variants face the same four starters at identical positions. One maximizes distance to the nearest visible ACTIVE enemy after a proposed step. The other minimizes it. Only the sign changes. Both can attempt contact, avoid immediate reversals, break ties in favor of open cells then current facing, and turn in place if stuck. Neither predicts blocked Pushes, Backstabs or board contraction.

### Shared contact tactics

- **32 matched pairs.** The [new variants](design.ts) reuse the pilot decision whenever no ACTIVE enemy is directly adjacent, including after disengagement. With an enemy one orthogonal step away they share one response. They check for side Pushes with space beyond the target and moves into exposed rear squares. If neither is available, they hold after an Advance or try an empty cell. The contact rule is identical for the same observation. Different routes can still produce different contact frequencies and immediate Backstabs.
- **32 independent Matches.** [Sentinel](sentinel.ts) faces the same four starters. It selects Soldiers according to edge risk, rear exposure and contact. It favors central positions, turns to cover its rear after advancing and takes opportunities to Push or Backstab. It gives the outer ring extra urgency in Round 4. Compare it with the pilot defenders only on the 16 shared starts against pursuers. It changes multiple behaviors together.

The follow-up counts Soldier decisions for each tested Strategy with an adjacent ACTIVE enemy, with only more distant visible enemies or with none visible. These counts describe exposure to each situation. They do not measure independent trials.

### Scoring

Score a win as 1, a draw as ½ and a loss as 0. `separateMinusApproach` compares both variants within each position. A positive delta favors keeping distance. Report the starters separately. The observations share Strategies and board layouts, so these scores describe the schedule and cannot estimate a population win rate.

The report counts each Soldier's first exit from ACTIVE once. A later fall of a STONE adds no second loss. `pushed` counts exits from being pushed off the board. `pushes` counts successful Pushes by the mover, also included in `advances`. Other exits include walking off the board.

## Pilot results on December 12, 2026

All 96 positions completed on the first attempt without runtime violations. Each arena column shows points out of 16.

| Strategy                            | Wins | Draws | Losses | Smoke | Standard Cross |
| ----------------------------------- | ---: | ----: | -----: | ----: | -------------: |
| Defensive starters against pursuers |    5 |     5 |     22 |   4.5 |              3 |
| Keep distance against all starters  |    6 |     4 |     22 |   5.5 |            2.5 |
| Approach against all starters       |   21 |     1 |     10 |    10 |           11.5 |

Keeping distance improved 3 positions, tied 13 and worsened 16. Against Center Turtle alone it lost all eight while approaching won all eight. Against the two pursuers the gap narrowed to 1½ versus 6 points out of 16. On Standard Cross, keeping distance never improved the outcome.

The variants also differed in contact. Keeping distance produced 6 successful Pushes and lost 74 Soldiers to Backstab and 143 to contraction. Approaching produced 154 Pushes and lost 18 to Backstab and 112 to contraction. Failure to Advance cost the approaching variant more Soldiers (37 versus 8). These counts describe how the Matches unfolded. To isolate positioning, give both variants identical contact tactics before testing distance preference again.

The study used Node 24.15.0 and Docker image `node@sha256:2bdb65ed1dab192432bc31c95f94155ca5ad7fc1392fb7eb7526ab682fa5bf14`. The 96 summary lines sorted with `LC_ALL=C sort` have SHA-256 `e201dd07917282013b6e5bfb1b01ccf8dc60a93432797eb5ed0c57694b40c2b0`.

## Follow-up results on December 12, 2026

All 96 scheduled Matches completed on the first attempt without runtime violations. Each opponent column shows points out of 8.

| Strategy      | Wins | Draws | Losses | Center Turtle | Escape Artist | Aggro Chaser | Backstab Hunter | Points |
| ------------- | ---: | ----: | -----: | ------------: | ------------: | -----------: | --------------: | -----: |
| Keep distance |   13 |     5 |     14 |             0 |             7 |            5 |             3.5 |   15.5 |
| Approach      |   20 |     4 |      8 |             7 |             7 |            5 |               3 |     22 |
| Sentinel      |   29 |     0 |      3 |             8 |             8 |            8 |               5 |     29 |

Keeping distance did better in 7 paired positions, tied in 13 and did worse in 12. Approaching led by 5 points on Smoke and 1½ on Standard Cross. Center Turtle alone gave approaching a 7-point lead. The other three opponents together favored keeping distance by half a point.

The gap narrowed from 13½ to 6½ points. Keeping distance produced 152 successful Pushes, up from 6 in the pilot. Its Backstab losses fell from 74 to 42, while contraction losses rose from 143 to 175. The shared contact response ran 541 times for keeping distance and 837 times for approaching.

Sentinel scored 14 of 16 on Smoke and 15 of 16 on Standard Cross. Against the pursuers, its 13 points out of 16 compare with 4 for Center Turtle and 3½ for Escape Artist in the pilot. Across all 32 Matches it lost 24 Soldiers to contraction. Its selection, movement and counterattacks changed together, so these results cannot attribute its performance to a single tactic.

The follow-up used the same kernel and Docker image. The sorted summary SHA-256 is `14c081824c38149695ffab6888b1fae8d516c42702c4da5083b5807ffcfe830f`.

## Reproduce

From the repository root with dependencies installed, Docker running and `node:24-alpine` available locally, run the following commands. Set `design=pilot` for the original schedule or `design=contact` for the follow-up. Use `lanes=1` on smaller machines. Each lane uses two containers at a time.

```sh
umask 077
export STUDY="$(mktemp -d)"
export design=contact
lanes=6
seq 0 "$((lanes - 1))" | xargs -P "$lanes" -n 1 sh -c '
  node --import tsx scripts/balance/run.ts "$2" "$1" "$design" > "$STUDY/$2.jsonl"
' sh "$lanes"
cat "$STUDY"/*.jsonl | node --import tsx scripts/balance/report.ts "$design" > "$STUDY/report.json"
```

The runner emits only per-Match summaries. The report requires every scheduled position exactly once with the expected condition and Strategy source hashes. A system failure leaves a missing row with no score. To recover, rerun only that zero-based schedule index with `run.ts INDEX 96 "$design"` and replace the missing row before reporting. Record any retries. Inspect `matchesWithViolations` separately. Never replace a completed result.

Run `pnpm exec vitest run scripts/balance/study.test.ts` to check the schedule, exit accounting and analysis without Docker. Use `BALANCE_DOCKER=1 pnpm exec vitest run scripts/balance` to include tactical checks in isolated containers.
