# Coward's Game Rules Specification · v4.0.0

Keep at least one Soldier ACTIVE while your opponent loses their last one.
If both teams lose their last ACTIVE Soldier at the same time, the Match
ends in a draw. At the final 2 × 2 resolution, the team with more ACTIVE
Soldiers wins. Equal counts draw.

Each Phase has four Rounds. At the start of each Round, your Commander
sees the whole board and chooses which Soldiers to activate and in what
order. Each selected Soldier gets one Activation of up to 12 Cycles.
Each Cycle, its SoldierBrain chooses one Action using its own view of the
board. After Round 4, the outer ring of the board falls away.

**Your last Soldier must activate every Round.** To stay ACTIVE, earn an Advance in that Activation. A two-square shuttle can leave you stranded. Step from A to B and back to A. The first step earns credit if you have no history. Next Activation both steps of the same shuttle are returns. Taking a third square can save you.

## Movement and Advance

MOVE one square in a cardinal direction. Success faces that direction. Stepping off the board makes the Soldier FALLEN. Terrain and STONE block movement. An ACTIVE Soldier facing sideways can be Pushed one square into space or off the edge. It keeps its facing. Parallel and opposing facings block. A block spends one Cycle without turning. TURN changes facing in place. TURN_TO_STONE makes permanent STONE until contraction.

A successful MOVE earns Advance credit unless it returns to the square that Soldier left on its previous successful MOVE. A return is legal, even with a Push. It updates position, facing and the departure square, spends one Cycle and leaves the slot open. TURN, WAIT, blocks, skipped selections and Round or Phase changes preserve that square. Being Pushed by either team clears it and resets lastSuccessfulMoveDirection to null without granting credit. With no remembered square the next successful MOVE earns credit. Credit starts false and stays earned for the rest of the Activation, even after a return or displacement.

An ACTIVE enemy directly behind a Soldier Backstabs it regardless of the attacker’s facing. Resolve all victims simultaneously into STONE at each Cycle boundary. A return can cause a Backstab even on Cycle 12.

## Starting side

The shared board has Position A (Blue, bottom, facing UP) and Position B
(Orange, top, facing DOWN). Either can act first. [Local player
coordinates](CowardsGameSpec_LocalPlay_v2.0.md#starting-side) put the
observing player at the bottom facing UP in both positions. Both callbacks
receive read-only `startingSide` fixed at `"bottom"` in this frame or the
physical side in global coordinates. It uses no memory or order space.

## Match memory

Every Match starts each player’s **StrategyMemory** and each Soldier’s
**SoldierMemory** independently at JSON `null`. The Commander receives that
player’s last value across Rounds and Phases. SoldierBrain receives only
that Soldier’s last value across Cycles, Activations, Rounds and Phases.

Each valid return replaces the entire value. Return the input value to keep
it or `null` to clear it. Invalid results never write memory. Any supported
JSON value fits the contract, including `false`, `0`, `""`, `[]` and `{}`,
within 32 KiB per player and 2 KiB per Soldier. Memory stays private and
never carries into another Match.

Use `phaseNumber === 1 && roundNumber === 1` to identify the opening Round.
Null means empty memory and can recur in any Round or Activation. See the [examples](CowardsGameSpec_LocalPlay_v2.0.md#using-memory).

## Round Selection

The quota applies separately to each team.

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
4. Interleave the completed lists in alternating order. Later Cycles never repeat
   selection or replace a lost Soldier. Every slot follows the same
   [no-Advance cleanup](#no-advance-cleanup), including automatic slots.

For example, with 2, 4, 6 and 7 ACTIVE in Round 3, an order for 6 produces
**6, 2, 4**. With only 2 and 6 ACTIVE, that order produces **6, 2**. With
just 6 left, an empty list still activates **6**.

A slot retains its Soldier, optional objective, `advanced`
flag, Cycle index, ended state and terminal reason for the rest of the Round.

## Round slot order

Initiative switches every Round, including across Phases. In each of the 12 Cycle layers the initiative player acts first. Alternate one slot from each list in its original order. Skip missing, eliminated and closed slots.

For Round 3, if the initiative player is P1 and the other player is P2, the
slot order is:

`P1S1 -> P2S1 -> P1S2 -> P2S2 -> P1S3 -> P2S3`

Here S1, S2 and S3 are positions in each team’s completed list. If P2 has
only one ACTIVE Soldier, skip P2S2 and P2S3. The remaining order is
`P1S1 -> P2S1 -> P1S2 -> P1S3`.

With both lists full, the order repeats for every Cycle layer while slots remain
open:

| Cycle Layer | Selected-Slot Opportunities        |
| ----------: | ---------------------------------- |
|           1 | P1S1, P2S1, P1S2, P2S2, P1S3, P2S3 |
|           2 | P1S1, P2S1, P1S2, P2S2, P1S3, P2S3 |
|           3 | P1S1, P2S1, P1S2, P2S2, P1S3, P2S3 |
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

Backstab checks happen at the start and end of each Cycle. An Advance
does not trigger an extra check.

## Terminal Slot Reasons

Only the selected slot terminates for these causes unless Match outcome ends
the Round:

- runtime violation
- invalid SoldierBrain output
- TURN_TO_STONE
- Soldier FALLEN
- 12-Cycle exhaustion
- Match ended

A blocked MOVE or PUSH consumes the current Cycle. The slot stays open
and the Cycle-end Backstab check still applies.

## No-Advance Cleanup

After Cycle 12, remove all selected Soldiers still ACTIVE without credit together as FALLEN. Their squares are empty. This includes automatic fills and early closures. Invalid decisions close the slot immediately. Check victory once after removal, before contraction. Mutual elimination draws. Combat ending the Match cancels cleanup. Unselected Soldiers are exempt. Never replace an earlier loss. Only if the Match continues after Round 4 does the board contract.

## Replays

The Chronicle records the Match in the order events happen. Follow a
Soldier across Cycles to see how other Soldiers’ Actions change the board
between its decisions.

Public replays show the board and Actions. Strategy source, private
memory, objectives, Awareness Grids and private errors stay hidden.
