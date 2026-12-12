# Does keeping distance help?

This offline pilot covers 96 deterministic Matches with the current v1.19 kernel. It uses repository Strategies and the practice Docker adapter without contacting the Workshop, a database or the closed league. It makes no changes to game rules.

## Design

Each pairing plays eight positions. Both Smoke and Standard Cross use all four combinations of starting side and initial initiative. The seed stays fixed. Repeating a position checks reproduction and adds no evidence of relative strength.

- **32 starter Matches.** Center Turtle and Escape Artist each face Aggro Chaser and Backstab Hunter. These defenders move only onto empty cells, so they cannot initiate a Push. Escape Artist applies its enemy penalty to the current grid equally for every direction. Treat the comparison as a test of these implementations.
- **32 matched pairs.** Two variants face the same four starters at identical positions. One maximizes distance to the nearest visible ACTIVE enemy after a proposed step. The other minimizes it. Only the sign changes. Both can attempt contact, avoid immediate reversals, break ties in favor of open cells then current facing, and turn in place if stuck. Neither predicts blocked Pushes, Backstabs or board contraction.

Score a win as 1, a draw as ½ and a loss as 0. `separateMinusApproach` compares both variants within each position. A positive delta favors keeping distance. Report the starters separately. The observations share Strategies and board layouts, so these scores describe the schedule and cannot estimate a population win rate.

The report counts each Soldier's first exit from ACTIVE once. A later fall of a STONE adds no second loss. `pushed` counts exits from being pushed off the board. `pushes` counts successful Pushes by the mover, also included in `advances`. Other exits include walking off the board.

## December 12, 2026 results

All 96 positions completed on the first attempt without runtime violations. Each arena column shows points out of 16.

| Strategy                            | Wins | Draws | Losses | Smoke | Standard Cross |
| ----------------------------------- | ---: | ----: | -----: | ----: | -------------: |
| Defensive starters against pursuers |    5 |     5 |     22 |   4.5 |              3 |
| Keep distance against all starters  |    6 |     4 |     22 |   5.5 |            2.5 |
| Approach against all starters       |   21 |     1 |     10 |    10 |           11.5 |

Keeping distance improved 3 positions, tied 13 and worsened 16. Against Center Turtle alone it lost all eight while approaching won all eight. Against the two pursuers the gap narrowed to 1½ versus 6 points out of 16. On Standard Cross, keeping distance never improved the outcome.

The variants also differed in contact. Keeping distance produced 6 successful Pushes and lost 74 Soldiers to Backstab and 143 to contraction. Approaching produced 154 Pushes and lost 18 to Backstab and 112 to contraction. Failure to Advance cost the approaching variant more Soldiers (37 versus 8). These counts describe how the Matches unfolded. To isolate positioning, give both variants identical contact tactics before testing distance preference again.

The study used Node 24.15.0 and Docker image `node@sha256:2bdb65ed1dab192432bc31c95f94155ca5ad7fc1392fb7eb7526ab682fa5bf14`. The 96 summary lines sorted with `LC_ALL=C sort` have SHA-256 `e201dd07917282013b6e5bfb1b01ccf8dc60a93432797eb5ed0c57694b40c2b0`.

## Reproduce

From the repository root with dependencies installed, Docker running and `node:24-alpine` available locally, run the following commands. Use `lanes=1` on smaller machines. Each lane uses two containers at a time.

```sh
umask 077
export STUDY="$(mktemp -d)"
lanes=6
seq 0 "$((lanes - 1))" | xargs -P "$lanes" -n 1 sh -c '
  node --import tsx scripts/balance/run.ts "$2" "$1" > "$STUDY/$2.jsonl"
' sh "$lanes"
cat "$STUDY"/*.jsonl | node --import tsx scripts/balance/report.ts > "$STUDY/report.json"
```

The runner emits only per-Match summaries. The report requires every scheduled position exactly once with the expected condition and Strategy source hashes. A system failure leaves a missing row with no score. To recover, rerun only that zero-based schedule index with `run.ts INDEX 96` and replace the missing row before reporting. Record any retries. Inspect `matchesWithViolations` separately. Never replace a completed result.

Run `pnpm exec vitest run scripts/balance/study.test.ts` to check the schedule, exit accounting and analysis without Docker.
