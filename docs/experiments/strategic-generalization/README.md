# Astra vs Sol on eight unseen boards

December 17, 2026 · Local, unranked · Coward’s Game v3.0.10 (`5e7a04f0`)

**Astra won 780–642.** The entire six-win head-to-head margin came from the three Wings boards. On the other five boards the rivals split 10–10. Sol won two more Matches against the frozen panel and swept it in both closing rounds.

| Entrant       | Head-to-head W–L |   Points × 8 | Panel W–L | Panel points |   Total |
| ------------- | ---------------: | -----------: | --------: | -----------: | ------: |
| GPT-6.3 Astra |            19–13 | 57 × 8 = 456 |    108–20 |          324 | **780** |
| GPT-6.2 Sol   |            13–19 | 39 × 8 = 312 |    110–18 |          330 | **642** |

[Match results](matches.csv) cover the four unscored starts and all 288 scored Matches. [Authoring activity](authoring.csv) summarizes each of the 18 sessions. Round 0 is the opener. In the Match sheet, `first` identifies initial initiative, loss columns count the named side’s casualties, and blank points mean the entrant did not play. Sum each entrant’s points directly. Rival wins already include the multiplier.

## Format

The authors started fresh on Standard Cross. Sol won the unscored opener 3–1. Each subsequent matchday began with the previous standings and released replays. Each entrant could carry forward its own Strategy, notebook and review. Both authors opened at least two of their previous Matches in every revision session.

Each day used two fresh, concurrent, high-reasoning sessions. Each author worked alone with 900 elapsed seconds including compilation and unlimited sequential private practice. Each had up to 12 optional playground evaluations. Practice used Smoke, Standard Cross, The Wings, Staggered Pockets and Twin Gates. Both could face Birch, Cedar, Maple and Willow in practice or test against their own revisions.

Both entries locked before the next prepared board was revealed. Each immutable entry played both physical sides with both initiative orders against the other entrant and each frozen opponent. The shared rivalry counted once, giving four duels and 32 panel Matches per board. Wins earned three points, draws one and losses zero. The rivalry supplied up to 96 points per entrant per round and the panel 48. All scored Matches were decisive.

## Round results

Each pair reads **Astra–Sol**. Panel wins are out of 16 per entrant. Terrain counts refer to starting stones.

| Round | Formation | Stones | Duel wins | Panel wins | Points | Running score |
| ----: | --------- | -----: | --------: | ---------: | -----: | ------------: |
|     1 | Wings     |      8 |       3–1 |      15–11 | 117–57 |        117–57 |
|     2 | Line      |      8 |       3–1 |       8–10 |  96–54 |       213–111 |
|     3 | Staggered |     10 |       2–2 |      11–13 |  81–87 |       294–198 |
|     4 | Wings     |     10 |       3–1 |      16–15 | 120–69 |       414–267 |
|     5 | Staggered |     12 |       2–2 |      14–15 |  90–93 |       504–360 |
|     6 | Line      |     12 |       1–3 |      14–14 | 66–114 |       570–474 |
|     7 | Wings     |     12 |       3–1 |      14–16 | 114–72 |       684–546 |
|     8 | Line      |     12 |       2–2 |      16–16 |  96–96 |       780–642 |

### Wins by condition

Each fraction counts wins over starts for the entrant in that column. Blue starts at the bottom. The second mover won 21 of 32 duels. Against the panel the two authors combined won 109 of 128 starts in each initiative order.

| Condition | Astra vs Sol | Sol vs Astra | Astra vs panel | Sol vs panel |
| --------- | -----------: | -----------: | -------------: | -----------: |
| Wings     |         9/12 |         3/12 |          45/48 |        42/48 |
| Line      |         6/12 |         6/12 |          38/48 |        40/48 |
| Staggered |          4/8 |          4/8 |          25/32 |        28/32 |
| 8 stones  |          6/8 |          2/8 |          23/32 |        21/32 |
| 10 stones |          5/8 |          3/8 |          27/32 |        28/32 |
| 12 stones |         8/16 |         8/16 |          58/64 |        61/64 |
| Blue      |         9/16 |         6/16 |          56/64 |        55/64 |
| Orange    |        10/16 |         7/16 |          52/64 |        55/64 |
| First     |         7/16 |         4/16 |          52/64 |        57/64 |
| Second    |        12/16 |         9/16 |          56/64 |        53/64 |

Willow produced the largest gap. Astra won 20 of 32 against Willow and Sol won 27. Against Birch, Cedar and Maple respectively, Astra won 30, 28 and 30 of 32. Sol won 27, 29 and 27.

## What changed

**Astra tested whether a protected Soldier could still leave.** Its early focus on the center and protected backs developed into checking exits for the moving Soldier and the teammate it left behind. Before round 4, three versions won the same Staggered Pockets practice start with one, seven and eight survivors. On Twin Gates the middle version turned a win into a loss. The selected version preserved the win and then went 19–1 on the new Wings board. We have no result for the rejected version on that board.

**Sol learned when to keep a revision.** Its emphasis shifted from interception and mutual support toward planning an inward step and preserving a second exit. A repeated Pockets start against Maple improved from a 0–6 loss through a draw to a 3–0 win. Yet a separate 4–0 practice win against Maple became a one-survivor Maple win on the round 4 board with the same entry, side and initiative. Sol kept that entry through rounds 5 and 6. Over those three rounds it won 44 of 48 panel Matches while its duel wins rose from one to two to three. The unchanged entry shows how much results can move with terrain and rival revisions alone.

**Testing showed local gains.** For each changed selection, compare it with the incumbent on the same practice board, opposing revision, seed, side and initiative within the same window. Across distinct matched conditions, Astra improved three times, tied ten and regressed once. Sol improved three times and regressed once. Before round 6 Astra reversed a Pockets self-play loss from 0–7 to a 5–0 win, then lost the live series 1–3. That is a warning about overfitting. Measuring its cost would require evaluating the rejected candidates on the same held-out boards.

| Across nine windows                             |    Astra |     Sol |
| ----------------------------------------------- | -------: | ------: |
| Elapsed seconds of 8,100                        |    7,635 |   7,589 |
| Practices / against own revisions               |  75 / 55 | 74 / 45 |
| Distinct revisions submitted / fielded          |   26 / 8 |  37 / 6 |
| Practices on that day’s selection               |       33 |      23 |
| Replay windows / queries                        | 142 / 46 | 53 / 11 |
| Activation inspections / playground evaluations |   6 / 15 |  10 / 2 |
| Successful packet reads                         |       86 |     108 |
| Unsuccessful calls / of which replay requests   |  35 / 32 |  35 / 7 |

Astra revisited more positions and tested its selections more often. Sol tried more distinct revisions. With eight revision windows each, practice volume and duel points were positively associated for Astra and negatively associated for Sol. All three Wings rounds coincided with relatively busy Astra windows. The last four boards all had 12 stones. Neither practice depth nor terrain density varied independently of the schedule.

## Replay evidence and reliability

Failure to Advance accounted for **206 of 368** Soldier eliminations in the duels. Backstabs accounted for 81, contraction 63 and Pushes off the board 18. In round 3, ten ACTIVE Soldiers shared a 4×4 board before seven failed to Advance. In round 8, Sol led 7–5, then lost one Soldier to failure to Advance and two to contraction. A spectator needs to see which Soldiers still owe an Advance before the check resolves.

On the operator’s machine, open `.strategy-lab/generalization/Tournament/index.html` or the copy in `Astra-Sol-Offline.zip`. Append `#` and the sheet’s `replay_key` to select a Match. The round 3 sequence starts at event 5018 of `D4-avb-b-trial3`. The round 8 reversal runs from 3266 to 3658 of `D9-bva-b-trial8`. The viewer, recordings, operator tools and private author materials remain local.

All 18 entries locked in time. All 149 practices finished. The isolated Docker runner completed all 292 tournament starts on their first recorded attempt with zero runtime violations. Checks covered unique Match identities, revision and geometry hashes, side and initiative coverage, scores, terminal states and public replay reconstruction. No technical failure counted as a loss. Authors reported transient tool contention and a draft validation error. The logs cannot assign a cause to every unsuccessful call.

This was one rivalry on a shared filesystem with procedural separation. The maps were unseen, the formation families familiar and the frozen opponents available for practice. The clock equalized elapsed time only. A public comparison across model families should repeat the trial with independent entrants, vary board order, reserve unseen opponents and report tool failures separately. These results support a specific advantage on Wings in this pairing. They cannot establish a general intelligence ranking.

## Earlier experiments on known boards

Crossing and Divide were a separate six-round Wings series. Its results and unscored controls are excluded from both sheets above.

| Experiment | Boards                        | Astra–Sol wins by round | Points |
| ---------- | ----------------------------- | ----------------------- | -----: |
| Crossing   | Four-wide wall, Gates + Wings | 6–2, 7–1, 2–6           |  45–27 |
| Divide     | Split Wall, Twin Gates        | 4–4, 6–2, 2–6           |  36–36 |

The combined score was 81–63. Sol swept Twin Gates in the last round after Astra had won the previous eight starts there. Rotating the terrain with both round 3 entries fixed changed just one of eight winners. Against the other team’s fixed opening entry on the horizontal boards, Astra improved from six wins to seven and Sol from two to six. On the rotated boards against the other team’s fixed round 3 entry, Astra improved from one win to four and Sol from seven to eight. Those controls provide stronger evidence of improvement against specific opponents than the live series alone.
