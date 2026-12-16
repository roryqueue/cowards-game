# Offline Strategy studies

**Version boundary.** The studies reported here predate [mandatory Activations](../../CowardsGameSpec_CycleInterleaved_v1.4.md#round-selection). Historical filters could leave slots unused. New runs fill them by Soldier number without objectives. Some frozen policies assume every Soldier receives an objective. Keep new results separate and check for runtime violations.

These deterministic studies use the v1.19 kernel, repository Strategies and the practice Docker adapter without contacting the Workshop, a database or the closed league. They make no changes to game rules.

## Design

Each pairing plays all four combinations of starting side and initial initiative on each included arena. The two-arena studies use Smoke and Standard Cross. The Relay follow-up uses Standard Cross alone. The seed stays fixed. Repeating a position checks reproduction and adds no evidence of relative strength.

### Pilot

- **32 starter Matches.** Center Turtle and Escape Artist each face Aggro Chaser and Backstab Hunter. These defenders move only onto empty cells, so they cannot initiate a Push. Escape Artist applies its enemy penalty to the current grid equally for every direction. Treat the comparison as a test of these implementations.
- **32 matched pairs.** Two variants face the same four starters at identical positions. One maximizes distance to the nearest visible ACTIVE enemy after a proposed step. The other minimizes it. Only the sign changes. Both can attempt contact, avoid immediate reversals, break ties in favor of open cells then current facing, and turn in place if stuck. Neither predicts blocked Pushes, Backstabs or board contraction.

### Shared contact tactics

- **32 matched pairs.** The [new variants](design.ts) reuse the pilot decision whenever no ACTIVE enemy is directly adjacent, including after disengagement. With an enemy one orthogonal step away they share one response. They check for side Pushes with space beyond the target and moves into exposed rear squares. If neither is available, they hold after an Advance or try an empty cell. The contact rule is identical for the same observation. Different routes can still produce different contact frequencies and immediate Backstabs.
- **32 independent Matches.** [Sentinel](sentinel.ts) faces the same four starters. It selects Soldiers according to edge risk, rear exposure and contact. It favors central positions, turns to cover its rear after advancing and takes opportunities to Push or Backstab. It gives the outer ring extra urgency in Round 4. Compare it with the pilot defenders only on the 16 shared starts against pursuers. It changes multiple behaviors together.

The follow-up counts Soldier decisions for each tested Strategy with an adjacent ACTIVE enemy, with only more distant visible enemies or with none visible. These counts describe exposure to each situation. They do not measure independent trials.

### Challenging Sentinel

Three independently written challengers test different ways to contest Sentinel's position. [Citadel](citadel.ts) assigns Soldiers distinct central posts. [Flanker](flanker.ts) searches for open routes to exposed rear squares. [Press](press.ts) favors intercepting inward routes and pushing opponents toward an edge. All were fixed before the first Match. The runner checks Sentinel against the source hash from the previous study.

Each challenger plays Sentinel, Center Turtle and Backstab Hunter at all eight starts (72 Matches). The two starters provide defensive and aggressive comparisons. The three challengers also play each other once per start (24 Matches). Read scores from the named Strategy's perspective. The two perspectives on each challenger pairing share the same Matches.

The report counts ACTIVE Soldiers in the middle 4×4 square at the first selection of Phase 2, after one contraction. It excludes Matches that ended before that observation from center counts only. In each tally, `a` denotes the focal Strategy and `b` its opponent.

### Sentinel v2 and recovery

The [new revision](sentinel-v2.ts) remembers the distance to the center of idle Soldiers between Rounds. It gives priority to Soldiers displaced outward. Each Soldier also compares its actual position with its expected distance after the previous Action. When pushed away from the center, it favors inward moves, counter-Pushes and paths around a blocker. These decisions use only the normal Strategy inputs and memory.

Play both revisions against Press, Flanker and Citadel from the same 24 positions as the challenger study. Keep the challengers in slot A to reproduce the original starts. The report shows scores from Sentinel's perspective. Compare paired outcomes against Press, then check both other opponents for regressions. The 24 repeated baseline Matches add diagnostics but no new independent evidence.

The [event analysis](recovery.ts) starts an episode when an enemy Push increases a surviving Soldier's Manhattan distance to the center. Subsequent Pushes keep the original threshold. An Advance by that Soldier back to the threshold or closer counts as recovery. Otherwise the episode ends in loss of ACTIVE status or remains pending at Match end. Direct falls start no episode. Each revision encounters its own mix of Pushes, so compare counts alongside outcomes.

### Isolating Sentinel's decisions

Press faces four revisions at the same eight starts. The original and v2 supply the controls. Two variants each disable one decision in v2 while retaining its memory. Priority alone changes which Soldiers act after displacement. Movement alone changes how a selected Soldier tries to return. The interaction in points is the combined gain over the original minus the two individual gains.

### Testing for dominance

The field pairs six frozen Strategies once at each start (15 pairs, 120 Matches). Each style has two independent implementations.

| Style    | First                                         | Second                                                    |
| -------- | --------------------------------------------- | --------------------------------------------------------- |
| Position | [Citadel](citadel.ts) assigns central posts   | [Anchor](anchor.ts) keeps protected Soldiers in place     |
| Pursuit  | [Flanker](flanker.ts) routes around obstacles | [Scout](scout.ts) looks two steps ahead for exposed backs |
| Pressure | [Press](press.ts) intercepts inward routes    | [Pincer](pincer.ts) coordinates approaches to one target  |

Check each Strategy against all five opponents. A losing series is a counterexample to beating or tying everyone. Then pool the four pairings between each pair of styles, excluding games within a style. A pooled lead can hide a bad matchup.

The [analysis](dominance.ts) also asks whether a single fixed mix of a style's members can score at least half against **each** outside Strategy. For every opponent, expected wins minus losses vary linearly with the probability of choosing the first member. The worst of these margins reaches its maximum at an endpoint or where two lines intersect. Checking those fractions exactly covers all proportions, including pure choices. This is an analysis of choosing a revision before play. The engine stays deterministic.

The extended field adds [Warden](warden.ts), which previews the first Action and protects back-to-back pairs, and [Relay](relay.ts), designed after seeing Pincer's results to exploit pins and limit lateral Pushes. Both play everyone and count as outside opponents for all three styles. The pooled comparison retains the original pairs. The targeted Relay series against Pincer and Flanker count once each.

Run the checks across the full schedule and separately per arena. Treat an unbeaten Strategy or style as a candidate for independent counterplay tests. Change rules if the advantage persists across diverse opposition and starts and can be traced to a rule. A one-sided pairing alone is fine.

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

## Challenger results on December 12, 2026

Each cell shows the row Strategy's points out of 8. Each pair plays four starts on each arena.

| Challenger | Sentinel | Center Turtle | Backstab Hunter | Citadel | Flanker | Press |
| ---------- | -------: | ------------: | --------------: | ------: | ------: | ----: |
| Citadel    |      3.5 |             8 |               8 |       — |       3 |     3 |
| Flanker    |        5 |             8 |               8 |       5 |       — |     5 |
| Press      |        7 |             8 |               6 |       5 |       3 |     — |

Sentinel had 8 wins, 1 draw and 15 losses. It scored 3½ of 12 on Smoke and 5 of 12 on Standard Cross. Flanker won every head-to-head series. Press had the best record against Sentinel, winning all four starts on Smoke and three on Standard Cross. The challengers also won 46 of 48 against the two original starters, so their success extends beyond Sentinel.

Across the eight Press–Sentinel Matches, Press initiated 59 successful Pushes to Sentinel's 19. Each side lost 33 Soldiers to Backstab. Sentinel lost 11 to contraction and 17 to failure to Advance, compared with 0 and 9 for Press. At the Phase 2 snapshot Press had 47 ACTIVE Soldiers in the center across those starts, versus Sentinel's 10. Citadel also occupied the center more often than Sentinel (42 versus 16) but lost the series. These totals suggest testing how Sentinel handles displacement and recovers space. They do not isolate a cause.

All 96 positions completed without Strategy violations. System failures left 12 positions missing on the first pass with six lanes. Eight completed after reducing concurrency. Four required fresh containers per Phase (zero-based positions 0, 7, 16 and 17). An excluded check at position 2 reproduced the original summary byte for byte with fresh containers. Each completed position counts once. The same Docker image was used throughout. The sorted summary SHA-256 is `8982822d893a5df7af9b4d3d9da26551adcfa6d290307247855d1cae480603f9`.

## Recovery results on December 12, 2026

Sentinel v2 scored 10½ of 24 points (10 wins, 1 draw, 13 losses). The original scored 8½ (8 wins, 1 draw, 15 losses). Two losses became wins against Press, both with Sentinel moving second. Sentinel started at the bottom on Smoke and at the top on Standard Cross. The other 22 outcomes stayed the same.

| Opponent | Original points | V2 points | Original recoveries | V2 recoveries |
| -------- | --------------: | --------: | ------------------: | ------------: |
| Press    |               1 |         3 |            13 of 33 |      29 of 42 |
| Citadel  |             4.5 |       4.5 |            11 of 14 |       9 of 12 |
| Flanker  |               3 |         3 |             5 of 21 |       4 of 20 |

Against Press, contraction losses fell from 11 to 7 but losses from being pushed off the board rose from 0 to 4. Both revisions lost 17 Soldiers for failing to Advance. The gain in recoveries describes these Matches. The two revisions faced different Pushes, and selection and movement changed together.

All 24 original Match summaries exactly reproduced the previous study's corresponding fields. One original Match (index 38, Standard Cross against Press) required a retry after a system error. All 48 completed without runtime violations using the same Docker image and fresh containers per Phase. The sorted summary SHA-256 is `476c00ff6859317aaa261dbc339fa98ce23698b3f2bf8392c0287620fd4ced9a`.

## Isolating recovery against Press on December 12, 2026

| Sentinel revision | Wins in 8 | Recoveries | Lost to contraction | Pushed off |
| ----------------- | --------: | ---------: | ------------------: | ---------: |
| Original          |         1 |   13 of 33 |                  11 |          0 |
| Priority only     |         1 |   20 of 36 |                   8 |          3 |
| Movement only     |         3 |   18 of 34 |                  10 |          0 |
| Both (v2)         |         3 |   29 of 42 |                   7 |          4 |

Priority alone changed no outcomes. Movement alone added two wins, as did both changes together. They shared the extra win on Standard Cross. On Smoke, both won once when moving second, but movement alone won from the top and v2 from the bottom. The zero interaction in total points hides that swap. More recoveries did not consistently yield more wins.

The 16 new Matches completed on the first attempt without violations. The 16 controls came from the recovery comparison. The sorted summary SHA-256 is `8428aecf59ecb01a80c43f89b9463ddec7557c14ffd0c1271d205712a0b40d17`.

## Dominance results on December 12, 2026

**Every deterministic choice of one of the eight Strategies for each arena has a losing matchup.** This uses the two arenas equally and all four starts on each. Each cell shows wins for the row Strategy in eight Matches. There were no draws.

| Strategy | Citadel | Flanker | Press | Anchor | Scout | Pincer | Warden | Relay | Total |
| -------- | ------: | ------: | ----: | -----: | ----: | -----: | -----: | ----: | ----: |
| Citadel  |       — |       3 |     3 |      3 |     2 |      0 |      2 |     1 |    14 |
| Flanker  |       5 |       — |     5 |      4 |     2 |      4 |      6 |     4 |    30 |
| Press    |       5 |       3 |     — |      4 |     1 |      2 |      1 |     1 |    17 |
| Anchor   |       5 |       4 |     4 |      — |     6 |      0 |      1 |     1 |    21 |
| Scout    |       6 |       6 |     7 |      2 |     — |      2 |      5 |     2 |    30 |
| Pincer   |       8 |       4 |     6 |      8 |     6 |      — |      5 |     2 |    39 |
| Warden   |       6 |       2 |     7 |      7 |     3 |      3 |      — |     0 |    28 |
| Relay    |       7 |       4 |     7 |      7 |     6 |      6 |      8 |     — |    45 |

Pincer won 32 of 40 in the original field, then 5 of 8 against Warden. Relay beat it 6–2. Relay was the only Strategy with no losing series against a fixed rival. Its 4–4 tie with Flanker masks two sweeps. Flanker took all four on Smoke and Relay took all four on Standard Cross. On Smoke, Relay swept Pincer and Pincer beat Flanker 3–1.

On Smoke each Strategy can be held to at most one win. On Standard Cross each can be held to at most two. Combine those two opponents to counter any of the 64 choices, including the eight that play the same way on both arenas. This gives the counter at least five wins. It does not require a mirror result. The counter can differ for each choice.

Two [playable counters](execute.ts) remember the opening terrain. Switch uses Press on Smoke and Flanker on Standard Cross. It beat Pincer 5–3. Switch v3 uses Flanker on Smoke and Pincer on Standard Cross. It beat Relay 6–2. All 16 results, Soldier totals and Phase 2 center counts matched the component series after reversing entrant order. These checks confirm constructions selected after seeing the scores. They add no independent evidence about general strength.

Switch v2 declared a helper twice. All eight attempts had runtime violations and the report rejected that revision. Switch v3 isolates Pincer's helpers and has a new source hash. The 16 accepted Switch checks had no violations. Their sorted summary SHA-256 is `5160d8838148fb0513eafc19f35d92d58b3051c0b1066f7cb64e8b2afc08d953`.

### Styles

With both members weighted equally, pursuit beat position 17–15 and pressure 18–14. Pressure beat position 25–7. Only Flanker individually avoided losing series outside its style in the extended field. No style could strictly beat all six outside opponents with any fixed mix.

Let both sides choose by arena. A style can mix its two members with different weights on each board. A counter knows the weights and picks one outside opponent per arena before seeing the draw. For each arena the table shows the largest expected score the style can guarantee against that response. The two guarantees add because both players can choose independently on each arena.

| Style    | Smoke out of 4 | Standard Cross out of 4 | Total out of 8 |
| -------- | -------------: | ----------------------: | -------------: |
| Position |              0 |                       0 |              0 |
| Pursuit  |              1 |                       1 |              2 |
| Pressure |              0 |                      1⅓ |             1⅓ |

For example, Relay swept both pressure Strategies on Smoke. On Standard Cross, Press scores two against Flanker and zero against Scout. Pincer scores one and two respectively. A third Press and two thirds Pincer yield 1⅓ against both. Any change makes at least one matchup worse.

As a separate [sensitivity check](study.test.ts), try all 28 pairs, letting the response use either member too. This requires assuming an even split in unplayed mirrors. Under that assumption even the best pair, Flanker and Relay, can guarantee only 3.6 expected points out of eight. The three original style results above require no such assumption.

These are finite counterexamples. They do not cover every legal program, selection by side or initiative, larger mixtures or tactics shared by the entire roster. All eight can Push and Backstab. Relay scored 22–6 on Standard Cross with no losing series there. Test that arena separately before concluding that both boards offer similar counterplay.

The 224 Matches include 24 verified challenger results. All 200 new field Matches finished on the first attempt without runtime violations. Sorted summary SHA-256 values are `7881fbcf3583d487e7398a62182c1c181d9ecffe0a4b098a0e6d2940e039fd2c` (field) and `0d84fab96b4239780d7ec8b202ac3f0e2846d643cf79c9f911e5860f2dcaabc1` (extended).

## Relay on Standard Cross on December 12, 2026

[Relay](relay.ts) omits an interior Soldier adjacent to an enemy when it sees neither an immediate side Push nor a path to a rear square in one step. Relay Open removes only that eligibility check. A newly eligible Soldier still has to rank high enough for an Activation. Both revisions use the same movement, targeting and ranking.

The seven original opponents and three independently written challengers played both revisions from the same starts. [Harrier](harrier.ts) routes around terrain toward exposed backs. [Bastion](bastion.ts) guards passages and pushes toward the rim. [Tempo](tempo.ts) coordinates attacks during consecutive friendly slots. All three can also leave pinned Soldiers idle. This comparison isolates the filter in Relay alone.

| Opponent  | Relay points | Open points | Better for Open |   Same | Worse for Open |
| --------- | -----------: | ----------: | --------------: | -----: | -------------: |
| Citadel   |            3 |           4 |               1 |      3 |              0 |
| Flanker   |            4 |           4 |               0 |      4 |              0 |
| Press     |            3 |           4 |               1 |      3 |              0 |
| Anchor    |            3 |           2 |               1 |      1 |              2 |
| Scout     |            3 |           3 |               1 |      2 |              1 |
| Pincer    |            2 |           2 |               2 |      0 |              2 |
| Warden    |            4 |           0 |               0 |      0 |              4 |
| Harrier   |            2 |           2 |               0 |      4 |              0 |
| Bastion   |            3 |           2 |               0 |      3 |              1 |
| Tempo     |            2 |           0 |               0 |      1 |              3 |
| **Total** |       **29** |      **23** |           **6** | **21** |         **13** |

Relay won 28, drew 2 and lost 10. Open won 23 and lost 17. Warden and Tempo account for the full six-point gap. The other eight opponents split evenly between revisions in aggregate. Relay led 15–9 starting at the bottom and tied Open 14–14 from the top. Open lost more Soldiers to Backstab (124 versus 104) and fewer to failure to Advance (85 versus 93). These counts describe different Match trajectories and do not establish why a result changed.

The 80 Matches include 28 original results from the extended field, verified against its sorted digest, conditions and source hashes. All 52 new Matches completed on the first attempt without runtime violations. Sorted summary SHA-256 is `2b6e20598ea780acc4af3d797824079cf677ae5cd320cd91fdac6701c2189ecd`.

### Choosing by starting side

Relay lost no series to those ten opponents. Pincer won both times it started at the bottom against Relay, and Harrier won both times it started at the top. [Side Switch](execute.ts) remembers its own starting row and uses Pincer from the bottom and Harrier from the top regardless of initiative. It beat Relay 4–0 and tied Open 2–2. The construction was chosen after seeing the results. It demonstrates counterplay against Relay and makes no claim of general strength.

All eight checks completed without violations. Each outcome, Soldier tally and Phase 2 center count matched the corresponding component after reversing entrant order. The sorted summary SHA-256 is `14cddd0f781bc87ead9e3c603827bcebfb1a5165271ec85b371e62aa78fa087f`.

The `extended` report also evaluates selection by arena and side within the original eight-Strategy round robin. Each of four arena and side combinations permits eight choices, giving 4,096 deterministic policies. For each choice, take the strongest distinct opponent from the opposite side across **both** initiative orders together. The four responses can be combined because each applies to a different starting condition.

Of those policies, 3,072 can be swept and the other 1,024 can be held to one win in eight. This is arithmetic on the original 224 Matches. The response varies by policy. It assumes both sides can choose by arena and starting side, with no access to opposing source or live inputs beyond normal play. It excludes initiative-based selection and newly written Strategies.

## Leaving pinned Soldiers idle on December 13, 2026

Does Relay's [selection filter](pins.ts) also help Citadel, Flanker and Press? For each Strategy, play with and without the filter against Anchor, Scout, Pincer and Warden. Each opponent supplies eight paired starts across Smoke and Standard Cross. Score the three new comparisons separately from Relay, which motivated the test.

The filter skips an interior Soldier adjacent to an ACTIVE enemy unless it sees a side Push or an empty square one step away behind an enemy. Like Relay, it checks the last movement direction for the Push only. All Soldiers on the rim stay eligible. Rankings and SoldierBrain code stay fixed. Another Soldier may take the Activation, or it may go unused. The comparison measures the effect of the selection policy across a whole Match.

Each arena column shows points **without → with** the filter out of 16. The last three columns compare the filtered outcome with the original outcome at the same start.

| Strategy                  |        Smoke | Standard Cross |    Gain | Better |   Same |  Worse |
| ------------------------- | -----------: | -------------: | ------: | -----: | -----: | -----: |
| Citadel                   |       3 → 9½ |          4 → 5 |     +7½ |     13 |     13 |      6 |
| Flanker                   |       8 → 11 |         8 → 12 |      +7 |     10 |     19 |      3 |
| Press                     |       4 → 10 |         4 → 8½ |    +10½ |     14 |     16 |      2 |
| **Three new comparisons** | **15 → 30½** |   **16 → 25½** | **+25** | **37** | **48** | **11** |
| Relay (reference)         |       7 → 15 |         7 → 12 |     +13 |     18 |      9 |      5 |

The three Strategies rose from 31 to 56 points out of 96. They gained against every opponent in aggregate, with 5 extra points against Anchor, 4 against Scout, 10 against Pincer and 6 against Warden. They lost fewer Soldiers to Backstab (418 → 285), more to failed Advances (165 → 174) and more to being pushed off the board (54 → 87). These are counts along different Match trajectories. They cannot identify which decisions caused the improvement.

Scout alone held filtered Citadel, Flanker and Press to 2, 2 and 1 points out of four on Smoke and 2, 1 and 1 on Standard Cross. Thus any mixture of these three chosen by arena has a losing response. Use Scout on Smoke. On Standard Cross, use Scout unless the mixture always picks Citadel, in which case Pincer wins 3–1. This argument does not cover Relay.

The 256 Matches include 144 verified results from `extended` and `cross`. The 112 new Matches completed on the first attempt without runtime violations. Sorted summary SHA-256 is `be77a1c0d3bcf1b57b062f0cbdb85d44b2b83a716e93a834caa33290e5458f5e`.

### Can the four filtered Strategies dominate together?

Keep the four original opponents. Add unfiltered Flanker on Smoke and Harrier on Standard Cross because each previously beat Relay from at least one side. This separate test includes only filtered Citadel, Flanker, Press and Relay on the focal side. Both players know the arena. They can also use their starting side where indicated. Both initiative orders count together.

**Any fixed mixture of the four has a losing matchup.** Flanker on Smoke and Scout on Standard Cross hold the four to 4, 3, 4 and 3 points respectively out of eight. Scout on Smoke and Harrier on Standard Cross hold them to 2½, 5, 3 and 5. Weight the first response twice and the second once. Every column averages below four, so at least one of the two responses wins against any fixed weights.

**All 256 deterministic choices by arena and side also have counters.** At each start, take the lowest score against the five rivals for each filtered Strategy, then the highest of those four scores. These bounds are ½ and 1 on Smoke and 0 and 1 on Standard Cross, listing the rival's bottom side first. Their sum caps the best guarantee at 2½ out of eight. The rival may choose a different response to each policy.

**A hidden draw from different mixtures by arena changes the answer.** The rival knows the weights and cannot see the draw. This models selecting a revision before play. The kernel remains deterministic.

| Information available to both |       Smoke | Standard Cross | Guaranteed points out of eight |
| ----------------------------- | ----------: | -------------: | -----------------------------: |
| Arena                         |           2 |            7/3 |                  13/3 (54.17%) |
| Arena and starting side       | 10/11 + 6/5 |          1 + 1 |                226/55 (51.36%) |

For arena alone, mix filtered Citadel and Flanker equally on Smoke. On Standard Cross use filtered Flanker one third of the time and Relay two thirds. These choices achieve at least the stated scores against every tested rival. The rival can cap the scores at the same values by mixing Scout and original Flanker equally on Smoke and weighting Scout once and Harrier twice on Standard Cross.

The [report](dominance.ts) checks both bounds for each arena and each side separately. It multiplies the observed points by each set of integer weights, takes the worst response and divides by the weight sum. The lower and upper bounds agree in every case. Any mixture averages the corresponding pure scores, so these bounds cover all weights. The weights were chosen after seeing the results.

The advantage is specific to this roster. The opponents include Strategies with their own reasons to skip Soldiers. This comparison cannot attribute the entire margin to the filter or establish dominance over other programs. Challenge the mixtures with new opponents before changing rules.

The 160 Matches include 128 from `pins`, eight verified Relay results from `extended` and `cross` and 24 new Matches completed on the first attempt without violations. Sorted summary SHA-256 is `340546bfd6a9b1e8c6b83c18adc1d3b509eb9c38ac9e44c0a220662068793714`.

## Independent opponents on December 13, 2026

Three independently written opponents target the four filtered Strategies. All three revisions were fixed before the first new Match. They use normal Strategy inputs and never branch on opponent identity.

- [Orbit](orbit.ts) searches for routes around contested squares and sends Soldiers toward distinct exposed rears.
- [Vice](vice.ts) approaches from the side and favors Pushes that leave the enemy exposed to a waiting ally or the next contraction.
- [Haven](haven.ts) values compact formations and allied rear protection. It can leave a Soldier idle when moving would weaken its position.

Each opponent faces filtered Citadel, Flanker, Press and Relay on both arenas at all four starts. Keep all five prior rivals on each arena. The `pin-rivals` report scores the new opponents in `challengers`. The remaining tables score the filtered group, with side labels from the rival's perspective.

| New opponent | vs Citadel | vs Flanker | vs Press | vs Relay | Points / 32 |
| ------------ | ---------: | ---------: | -------: | -------: | ----------: |
| Orbit        |          6 |          2 |        2 |        6 |          16 |
| Vice         |          7 |          5 |        7 |        2 |          21 |
| Haven        |         4½ |          4 |        3 |        3 |         14½ |

Vice won 13 of 16 on Smoke. Orbit took three of four against Relay on each arena. Choosing Vice on Smoke and Orbit on Standard Cross gives the opponents 5, 5, 6 and 5 points out of eight against the four fixed Strategies in table order. This is an observation from the component Matches.

**The filtered group's advantage disappeared even after it chose new weights.** These percentages are guaranteed shares of points in the measured matchups. A rival can respond to the weights and cannot see the draw.

| Information available to both | Prior five rivals | Prior weights vs all eight | Best mix vs new three alone | Best mix vs all eight |
| ----------------------------- | ----------------: | -------------------------: | --------------------------: | --------------------: |
| Arena                         |            54.17% |                     27.08% |                      49.17% |                40.83% |
| Arena and starting side       |            51.36% |                     18.64% |                      45.00% |                35.42% |

For example, the following rival choices cap every filtered mixture at 17/6 points out of eight when both players may adapt by arena and side. The filtered group can attain that bound. The numbers in parentheses are relative weights. Flanker in the rival column is the original revision.

| Arena          | Rival's side | Rival mix             | Filtered points / 2 |
| -------------- | ------------ | --------------------- | ------------------: |
| Smoke          | Bottom       | Flanker (1), Vice (1) |                 1/2 |
| Smoke          | Top          | Orbit (1), Vice (2)   |                 2/3 |
| Standard Cross | Bottom       | Pincer (1), Haven (2) |                 2/3 |
| Standard Cross | Top          | Scout (1)             |                   1 |

The report's `mix` lower bound tests the previously published weights against all eight rivals. Both players can choose new weights in `newRivalsOnly` and `optimal`, which use three and eight rivals respectively. The [solver](dominance.ts) searches small square subsets for weights that give the same score against each selected response. It checks the resulting lower and upper bounds against every option in the relevant matrix and accepts only matching bounds. Each calculation uses integer weights and half-points. Sum the scores for both arenas, or for all four arena and side combinations, and divide by eight.

All 96 new Matches completed on the first attempt without violations. The other 160 results matched the prior study's digest, conditions and revisions. Sorted summary SHA-256 is `443afb6b0af7553610b9023392d57605779fa625137248f7711144806830692c`. This shows counterplay against these four filtered implementations. It leaves the new opponents' performance against each other and the wider field open.

## Vice in the wider field on December 13, 2026

The `wide` round robin adds Vice, Orbit and Haven to the original eight. Each unordered pair plays all four starts on each arena, for 55 series and 440 Matches. Each Strategy can earn 40 points per arena. Relay's three prior series against the newcomers count once. The separate tests against filtered Citadel, Flanker and Press do not count in the standings.

| Strategy | Smoke | Standard Cross | Total / 80 |
| -------- | ----: | -------------: | ---------: |
| Relay    |    28 |             30 |         58 |
| Vice     |    23 |             27 |         50 |
| Pincer   |    24 |            24½ |        48½ |
| Orbit    |    28 |             20 |         48 |
| Haven    |   24½ |             20 |        44½ |
| Flanker  |    24 |             19 |         43 |
| Warden   |    20 |             23 |         43 |
| Scout    |   17½ |             19 |        36½ |
| Anchor   |    16 |             12 |         28 |
| Citadel  |     7 |            13½ |        20½ |
| Press    |     8 |             12 |         20 |

Vice beat Press, Scout and Warden 7–1 each and Citadel, Anchor and Pincer 6–2 each. It split with Flanker and Orbit, lost 1–7 to Haven and lost 2–6 to Relay. Haven in turn lost all eight to Warden. Orbit beat the leader Relay 6–2.

**Every Strategy lost a series.** For any of the 121 deterministic choices by arena, a rival choosing by arena can hold it to at most two points out of eight. Allow both players to choose by arena and starting side and all 14,641 deterministic policies can be swept. A response can differ for each policy. Both initiative orders count together.

### Hidden mixtures

The `groups` report checks all 55 pairs and 165 trios. Each group faces only the Strategies outside it, even when it gives some members zero weight. Both players can use the same information. Each knows the other's choices and probabilities but cannot see the draw. The table shows the best share of points a group can guarantee against a responding opponent.

| Group                             | Fixed weights | By arena | By arena and side |
| --------------------------------- | ------------: | -------: | ----------------: |
| Position (Citadel, Anchor, Haven) |        17.31% |   15.97% |             8.33% |
| Pursuit (Flanker, Scout, Orbit)   |        50.00% |   34.38% |            37.08% |
| Pressure (Press, Pincer, Vice)    |        25.00% |   22.50% |            12.50% |
| Newcomers (Orbit, Vice, Haven)    |        52.78% |   43.75% |            36.90% |

With fixed weights, one pair and 13 trios exceeded half. With weights chosen by arena, four trios exceeded half. With arena and side available, three trios exceeded half. No pair reached half in either adaptive comparison. The strongest trio containing Vice by arena and side was Relay, Orbit and Vice at 45.83%.

The 224 prior field Matches and 24 prior Relay Matches matched their source hashes, conditions and study digests. All 192 new Matches completed on the first attempt without runtime violations. Sorted summary SHA-256 is `bea254860ca7463ad76068942a366ef7ee1e25a05ec6afd0d7e7ee5b6d4bfcfd`.

### Testing the three remaining trios

The three trios that cleared half with arena and starting side available all included Relay. The `wide-check` study adds filtered Citadel, Flanker and Press as possible responses to those trios. This gives each trio 11 outside opponents. It keeps the original 440 results and adds 96 Matches against Pincer, Relay, Orbit and Haven. The report covers only groups drawn from these four, whose new pairings are complete. Each group can change its weights again.

| Trio                 | Eight outside opponents | Eleven outside opponents |
| -------------------- | ----------------------: | -----------------------: |
| Pincer, Relay, Orbit |                  55.56% |                   44.54% |
| Pincer, Relay, Haven |                  52.50% |                   43.06% |
| Relay, Orbit, Haven  |                  50.71% |                   40.00% |

**Every pair and trio from the 11-Strategy round robin now has a losing response when both players can choose by arena and starting side.** The other 162 trios and all 55 pairs already fell below half. More options for the responder cannot raise a group's guarantee. The highest remaining upper bound is 49.17% for Flanker, Relay and Haven.

This conclusion depends on which choices are available. For example, Flanker, Relay and Orbit guaranteed 59.38% against their eight outside rivals with arena alone and 47.92% when both players could also use starting side. The tests do not cover all groups involving the extra responses, mixtures with four or more members, or arbitrary legal programs.

The extension reused 72 verified `pin-rivals` results. The 24 new Relay Matches completed on the first attempt without violations. Sorted summary SHA-256 is `65bb910cceb3ee38656170d5e3097420aaa358197301a317fbd6a30ce4fa5d9e`.

## Reproduce

From the repository root with dependencies installed, Docker running and `node:24-alpine` available locally, run the following commands. Choose `pilot`, `contact`, `challenge` (96 Matches each), `recovery` (48), `isolation` (32), `field` (120), `counter` (16 for Relay), `extended` (224, includes field and counter), `switch` (16), `cross` (80), `side` (8), `pins` (256), `pin-counters` (160), `pin-rivals` (256), `wide` (440) or `wide-check` (536). The practice containers expire after three minutes. The optional `--per-phase` flag gives each entrant a fresh container at each Phase boundary with the same resource and invocation limits. The kernel carries memory across Phases. Reduce concurrency to one lane on slower machines.

```sh
umask 077
export STUDY="$(mktemp -d)"
export design=wide
lanes=3
seq 0 "$((lanes - 1))" | xargs -P "$lanes" -n 1 sh -c '
  node --import tsx scripts/balance/run.ts "$2" "$1" "$design" --per-phase > "$STUDY/$2.jsonl"
' sh "$lanes"
cat "$STUDY"/*.jsonl | node --import tsx scripts/balance/report.ts "$design" > "$STUDY/report.json"
```

The runner emits only per-Match summaries. The report requires every scheduled position exactly once with the expected condition and Strategy source hashes. A system failure leaves a missing row with no score. Rerun only that zero-based schedule index with `run.ts INDEX LENGTH "$design" --per-phase` using the full design length above and replace the missing row before reporting. Record any retries. For pilot, contact, challenge and recovery inspect `matchesWithViolations` separately. Later reports reject runtime violations. Never replace a completed result.

Run `pnpm exec vitest run scripts/balance` to check the schedule, event accounting and analysis without Docker. Use `BALANCE_DOCKER=1 pnpm exec vitest run scripts/balance` to include tactical checks in isolated containers.
