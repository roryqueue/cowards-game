# Research summary

The v1.37 evidence covers the shared rules kernel, Chronicle reconstruction and conformance for TypeScript, Python, Rust and Zig under the [recorded runtime conditions](../artifacts/v1.37-strategy-evaluation-foundation.md). These four lanes were non-counted.

The private v1.38 work added a legal planner, a deterministic runner and a factory for comparing independently developed Strategies. The league stopped before it could establish a ranking.

## Defensive play

The [offline studies](../../scripts/balance/README.md) cover both arenas and all four starts. In the pilot, approaching led keeping distance 21½ to 8. Giving both variants the same tactics against adjacent enemies narrowed the gap to 22 versus 15½. Center Turtle accounted for 7 points of the 6½-point lead. Across the other three opponents, keeping distance led by half a point.

Sentinel won 29 of 32 Matches. Against the two pursuers it scored 13 of 16, compared with 4 for Center Turtle and 3½ for Escape Artist. Defensive play with active counterattacks worked on this roster. The study cannot isolate the contribution of any one Sentinel tactic or establish a general ranking.

Against three independent challengers, the same Sentinel won 8, drew 1 and lost 15. Press won 7 of 8 against Sentinel and lost no Soldiers to contraction while Sentinel lost 11. Flanker won all five of its series. The challengers won 46 of 48 against the two reference starters. This limits how much the original roster can tell us about balance.

Sentinel v2 recovered interior space after 29 of 42 outward displacements against Press, up from 13 of 33. Two losses became wins, one on each arena. The other 22 outcomes stayed the same. Against Press, four fewer losses to contraction coincided with four more Soldiers pushed off the board.

Against Press, changing Activation priority alone reproduced all eight original outcomes. Changing recovery movement alone, including route choice and counter-Pushes, matched v2's three wins but won a different start on Smoke.

## Counterplay

The [limited-cover comparison](../v1.43-cardinal.md) held Structured orders fixed across 48 starts. Wider Stone cover changed play in 20 starts against Clear, one-square stones in 8. Neither produced blocked Pushes in these Matches. Both live-blocker variants hid the destination on the same 439 of 493 successful Clear Pushes when applied to identical boards. Narrowing the shadow left the square directly behind the target hidden. The [v2.0 decision](../v2.0.md) favors wider Stone cover and Structured orders for new Strategies. This is a design choice. Independent player preference remains unknown.

The [Scout retest](../v1.43-fallback.md) repaired a specific loss but traded two draws for losses. Keep the choice of communication format separate from the choice of starter tactics.

The [v1.43 matched study](../v1.43.md) found 4, 10 and 24 different Action traces across 48 starts when switching orders under Clear, Stone cover and Full cover respectively. Only Scout used the extra JSON capacity. Under Structured orders with Full cover, 928 of 1,414 blocked Pushes immediately repeated a blocked direction from the same square. Human preference is unknown.

In the [224-Match round robin](../../scripts/balance/README.md#dominance-results-on-december-12-2026), Relay led 45–11. Flanker swept Relay on Smoke, Relay swept Pincer there and Pincer beat Flanker 3–1. Relay swept Flanker on Standard Cross. Equal arena weighting matters.

Each of the 64 ways to choose one of eight Strategies per arena has a counter worth at least five wins in eight starts. A single revision using Flanker on Smoke and Pincer on Standard Cross beat Relay 6–2. For each tested pair representing position, pursuit or pressure, an outside opponent can hold any mix below half in expectation even if both sides adapt by arena. This leaves larger mixtures, shared tactics and other legal programs open. No rules changed.

On [Standard Cross](../../scripts/balance/README.md#relay-on-standard-cross-on-december-12-2026), Relay scored 29 of 40 points against ten opponents. Allowing pinned Soldiers into selection reduced that to 23. Warden and Tempo accounted for the full net difference. A revision choosing Pincer from the bottom and Harrier from the top beat Relay 4–0 but tied the variant 2–2. In the original eight-Strategy field, all 4,096 deterministic choices by arena and side have a counter that wins at least seven starts. This does not cover every legal program.

[Leaving pinned Soldiers idle](../../scripts/balance/README.md#leaving-pinned-soldiers-idle-on-december-13-2026) improved Citadel, Flanker and Press on both arenas, raising their combined score from 31 to 56 points out of 96. Including Relay, every fixed mixture and every deterministic choice by arena and side still had a losing response. When both players could vary mixtures by arena and side without revealing the draw, the four filtered Strategies could guarantee 51.36% against the five rivals per board. The margin applies to this roster only. Keep the rules while testing new opposition.

In [96 new Matches](../../scripts/balance/README.md#independent-opponents-on-december-13-2026), Vice earned 21 of 32 points, Orbit 16 and Haven 14½. When both players could choose new mixtures by arena and side, the filtered group's guarantee fell to 45% against these three alone and 35.42% against all eight rivals per arena.

In the [11-Strategy round robin](../../scripts/balance/README.md#vice-in-the-wider-field-on-december-13-2026), Vice placed second at 50–30, losing 1–7 to Haven and 2–6 to Relay. Every entrant lost at least one series. With arena and starting side available to both players, all 55 pairs and 162 of 165 trios had losing responses. Three filtered rivals brought the remaining trios below half. This result depends on the selection model and excludes larger mixtures. No rules changed.

## What the recordings show

On one board geometry, none of the first 12 recorded Matches had a Push or Backstab. All 13 later Matches had both. Those observations include training and repeated conditions. Only one of four direct comparisons between the trained response and Teacher finished. The sample cannot establish cause, relative strength or a need for rule changes.

Use the [four private replays](../v1.38-RETEST.md) to ask whether a viewer can predict danger from facing, see why a Push changes the position and explain a Backstab. The standalone walkthrough illustrates one staged position. A one-Action preview cannot predict a different Match outcome.
