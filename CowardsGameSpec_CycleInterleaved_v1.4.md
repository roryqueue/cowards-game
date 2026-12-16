# Coward's Game Rules Specification · v3.0.1

This is the official ruleset for new Matches. **v3.0.1 requires full
[Round selection](#round-selection)**. It retains the cycle timing and base
compatibility identifier `cowards-rules-v1.4`. The filename is stable for links.
It supersedes the Round and Backstab timing language in
`CowardsGameSpec_Full_Consolidated_v1.md`. The v1 document remains a
historical record for shipped v1.0-v1.3 evidence.

## Version Boundary

New Matches identify mandatory selection with `activationRule: "required-v1"`
in the `MATCH_STARTED` payload. Earlier Chronicles, including both v3.0
Model League seasons, retain their recorded slots. Replaying them never adds
orders. Explicit historical v1.14 and v1.17 runtime paths retain optional
selection. A fresh Match with an old Strategy uses the current rules.

The following v1 language is historical and not authoritative for v1.4:

- a selected Soldier completing all 12 Cycles before the next selected Soldier
  acts
- Backstab checks only at Activation start, Activation end, or `post-advance`
- demo or fixture evidence generated under `v13-demo`

## Canonical Terms

Use these terms exactly: Soldier, Match, Phase, Round, Activation, Cycle,
Action, Advance, STONE, FALLEN, Chronicle.

Avoid using "turn" when the intended term is Round, Activation, Cycle, Action,
or Advance.

## Round Selection

Each Phase has four Rounds. The quota applies separately to each team.

| Round | Activation Count Per Player |
| ----- | --------------------------: |
| 1     |                           1 |
| 2     |                           2 |
| 3     |                           3 |
| 4     |                           4 |

Each team must activate **exactly the smaller of the Round quota and its
number of ACTIVE Soldiers at Round start**. Each Soldier can occupy one slot.
Count pinned Soldiers even if they cannot Advance. Exclude STONE and FALLEN.
A team with one ACTIVE Soldier must activate it every Round.

1. Each Commander sees the opening board and submits orders once. The input
   `activationCount` is the Round quota. After transport checks, retain only
   the first `activationCount` entries. Validate every retained order, including
   its optional objective. IDs must be distinct, friendly and ACTIVE.
2. Keep a valid list in its submitted order, including its objectives. If the
   list is short or empty, append unselected friendly ACTIVE Soldiers in
   ascending Soldier number order until the required count is reached.
   Added slots have **no objective**. There is no pass.
3. A player violation during selection discards the entire selection and its
   memory update, records the violation and fills every required slot by the
   same rule. Surplus entries cannot repair an invalid retained order. A
   system failure stops execution without a score.
4. Interleave the completed lists in snake order. Later Cycles never repeat
   selection or replace a lost Soldier. Every slot follows the same
   [no-Advance cleanup](#no-advance-cleanup), including automatic slots.

For example, with 2, 4, 6 and 7 ACTIVE in Round 3, an order for 6 produces
**6, 2, 4**. With only 2 and 6 ACTIVE, that order produces **6, 2**. With
just 6 left, an empty list still activates **6**.

A slot retains its Soldier, optional objective, per-Soldier memory, `advanced`
flag, Cycle index, ended state and terminal reason for the rest of the Round.

## Round Snake Slot Order

The Round snake slot order is unchanged, but it is applied per Cycle layer
rather than by resolving an entire Activation at once.

For Round 3, if the initiative player is P1 and the other player is P2, the
slot order is:

`P1S1 -> P2S1 -> P2S2 -> P1S2 -> P1S3 -> P2S3`

Here S1, S2 and S3 are positions in each team’s completed list. If P2 has
only one ACTIVE Soldier, skip P2S2 and P2S3. The remaining order is
`P1S1 -> P2S1 -> P1S2 -> P1S3`.

With both lists full, the order repeats for every Cycle layer while slots remain
open:

| Cycle Layer | Selected-Slot Opportunities        |
| ----------: | ---------------------------------- |
|           1 | P1S1, P2S1, P2S2, P1S2, P1S3, P2S3 |
|           2 | P1S1, P2S1, P2S2, P1S2, P1S3, P2S3 |
|           3 | P1S1, P2S1, P2S2, P1S2, P1S3, P2S3 |
|         ... | Same order through Cycle layer 12  |

An ended selected slot is skipped on all later Cycle layers for that Round.
Skipping an ended slot must not invoke SoldierBrain and must not write
SoldierMemory.

## Cycle Boundaries

Each selected-slot opportunity performs at most one SoldierBrain Cycle.

For a non-ended slot whose Soldier is still ACTIVE:

1. Cycle-start Backstab check resolves using a simultaneous all-board snapshot.
2. If the Match ends, the Round stops immediately.
3. If the Soldier is no longer ACTIVE, the slot ends.
4. SoldierBrain receives a fresh input for the current Cycle.
5. The Action resolves.
6. Cycle-end Backstab check resolves using a simultaneous all-board snapshot.
7. If the Match ends, the Round stops immediately.
8. If the slot reached a terminal reason, it closes.

Cycle-start and Cycle-end replace prior `activation-start`,
`activation-end`, and `post-advance` Backstab timing vocabulary for v1.4
rules. Historical data may still contain the old strings, but v1.4 evidence
must not create an extra Backstab boundary after an Advance.

## Terminal Slot Reasons

Only the selected slot terminates for these causes unless Match outcome ends
the Round:

- runtime violation
- invalid SoldierBrain output
- schema-valid impossible Action such as illegal immediate reversal
- TURN_TO_STONE
- Soldier FALLEN
- 12-Cycle exhaustion
- Match ended

Blocked MOVE and blocked PUSH are non-terminal in v1.4. They consume the
current Cycle, leave the slot open, and still allow Cycle-end Backstab.

## No-Advance Cleanup

If a selected Activation slot ends and the Soldier is still ACTIVE but has not
successfully Advanced during that selected Activation, that Soldier becomes
STONE. This cleanup happens exactly once when the slot closes.

If the Soldier is FALLEN, it remains FALLEN instead of becoming STONE.

## Chronicle and Replay Contract

Chronicles for `cowards-rules-v1.4` must be able to represent multiple open
selected Activation slots in the same Round. Cycle events from one slot are not
required to be contiguous with that slot's earlier Cycle events.

Public replay output must remain privacy-safe by default and must not expose
Strategy source, StrategyMemory, SoldierMemory, objective payloads, Awareness
Grid details, raw runtime internals, or private errors.
