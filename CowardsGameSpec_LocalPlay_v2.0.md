# Coward’s Game local play rules · v4.0.0

The Workshop defaults to **Structured orders and Stone cover**. These settings govern the information a Commander can send and what a Soldier can see. They apply to unranked local play on Smoke and Standard Cross.

See the [official rules](CowardsGameSpec_CycleInterleaved_v1.4.md) for the Round sequence, Backstab timing and no-Advance cleanup. This guide explains orders and visibility.

## Using memory

Each Match starts with `null` StrategyMemory for each player and `null` SoldierMemory for each Soldier. A valid return replaces the entire private JSON value. Keep it by returning it unchanged. Return `null` to clear it or when unused (`None` in Python). Test for null explicitly so `false`, `0`, `""`, `[]` and `{}` survive. The [memory rules](CowardsGameSpec_CycleInterleaved_v1.4.md#match-memory) apply in every language and order format.

Null means empty memory. You can clear it on any call, so it cannot tell you whether this is the first Round or Activation. Use `input.phaseNumber === 1 && input.roundNumber === 1` for the opening Round. For a Soldier, `cycleIndex === 0` marks the first Cycle of **each** Activation.

## Starting side

Your Soldiers start at the bottom facing UP in either position. RIGHT increases x and UP decreases y. Both callbacks receive `input.startingSide` as `"bottom"` in player coordinates. Use `mySoldiers` and `enemySoldiers` to identify teams and preserve each Soldier’s ID. Initiative is independent.

Position A is Blue in the shared board’s bottom seat. Position B is Orange in its top seat. Both play from y 11. In B the board turns 180° around the opening center. A shared square (x,y) becomes (11−x,11−y) and opposite directions exchange. In Standard Cross, terrain (3,2) appears at (8,9). Contraction removes cells without moving the origin. Soldier numbers stay fixed, so automatic fills still use number order.

The Commander’s board, rosters and Structured targets use this frame. The Soldier sees the same axes for itself, its target, cell offsets, absolute coordinates and facing. Its grid stays row-major with self at index 12. MOVE and TURN use these axes throughout the Match, independent of current facing. JSON objectives and memories have no coordinate interpretation. Use `self.facing` for the current direction.

New local Strategies use `relative-v1`. A recorded `global-v1` Strategy receives physical `startingSide` and shared coordinates. Use Spectator for its recorded directions. [Port a copy](docs/local-alpha.md#choose-your-starting-side) to change the contract.

This complete TypeScript example counts Rounds per player and calls per Soldier. It uses the default selection order, tries to Advance toward the opposite starting row and holds its facing after an Advance.

```ts
export default {
  selectActivations(input) {
    const rounds = input.strategyMemory ?? 0
    return { activationOrders: [], strategyMemory: rounds + 1 }
  },
  soldierBrain(input) {
    const calls = input.soldierMemory ?? 0
    const direction = "UP"
    const type = input.hasAdvancedThisActivation ? "TURN" : "MOVE"
    return { action: { type, direction }, soldierMemory: calls + 1 }
  },
}
```

## Local author callbacks

New local Strategies use `author-v1`. Keep the `callbacks` setting with your source. With `author-v1`, the Commander receives ACTIVE counts `activeSoldiers` and `activeEnemies`, including pinned Soldiers. `requiredActivations` is the smaller of `activationCount` and `activeSoldiers`. Each `activationSchedule` entry is a team and a one-based slot in that team's list, for example `{team: "you", slot: 1}`. With initiative and three against two in Round 3, expect you 1 → enemy 1 → you 2 → enemy 2 → you 3. You still choose priority. Enemy selections remain private and later Cycles skip closed slots.

Every Soldier receives `phaseNumber`, `roundNumber`, inclusive `boardBounds` in program coordinates, `cyclesRemaining` including this Cycle (12 through 1) and `contractsAfterRound` (Round 4). Elimination or Match end can cut this short. Automatic fills get the same clock without an objective. You can use the signal for tactics.

### Own result and temporary memory

`lastAction` starts at null in each Activation. On later calls it gives your own attempted `action` and its immediate `result` in your frame. A MOVE reports `BLOCKED`, `ADVANCED` or `PUSHED` for a successful Push. TURN reports `TURNED`. No identities, blocker details or later events are included. A Push clears the target’s successful move history. It preserves the target’s own last result and any earned credit. Read `hasAdvancedThisActivation` for credit. Both `ADVANCED` and `PUSHED` can be returns.

`activationMemory` also starts at null. Omit it on return to keep it, return any JSON value to replace it, or return null to clear it. It belongs to this Soldier until the slot closes. The UTF-8 JSON sizes of SoldierMemory and non-null activationMemory together may use 2,048 bytes. SoldierMemory remains required and has all 2,048 bytes when temporary memory is empty. Invalid returns write neither value. StrategyMemory keeps its separate 32 KiB.

### Waiting and geometry

Return `{action: {type: "WAIT"}, soldierMemory: input.soldierMemory}` to spend one Cycle facing the same way. This becomes TURN to the current facing. It preserves successful move history, earns no Advance and leaves both Backstab checks and end-of-Round cleanup intact. The next private result is `WAITED`. A same-facing TURN still reports `TURNED`.

The [editable TypeScript helpers](packages/spec/src/geometry.ts) are optional. Use **Append geometry helpers** in Strategy setup. Points use absolute program coordinates. `distance(a,b)` counts Manhattan steps. `opposite(d)` reverses a direction. `step(p,d)` and `behind(s)` return a neighboring point or an ACTIVE Soldier’s rear point without clipping. `distanceToEdge(p,bounds)` gives the smallest signed gap to the four inclusive edges, zero on the edge and negative outside.

Inside SoldierBrain use `const cellAt = cellsFor(input)`. Relative offsets start at self (0,0), positive right and down. `cellAt(0,-1)` is above you, independent of facing. Out-of-window or fractional offsets give null. Inside the 5×5 window you get exactly the observed cell, including WALL, UNKNOWN or TERRAIN_STONE. The helpers do no pathfinding.

## Round selection and orders

The [selection rule](CowardsGameSpec_CycleInterleaved_v1.4.md#round-selection) applies to both order formats. At Round start each Commander sees the full board. Each team must activate exactly as many distinct Soldiers as the Round requires, or all of its ACTIVE Soldiers if fewer remain. Quotas are 1, 2, 3 and 4 in successive Rounds of each Phase. Count ACTIVE Soldiers before any Actions, including Soldiers with no legal Advance. STONE and FALLEN Soldiers never count.

After transport checks, only the first 1, 2, 3 or 4 orders for the corresponding Round are retained and validated. A later order cannot replace an invalid retained order. Preserve the order and objectives of a valid selection. Fill missing slots with unselected friendly ACTIVE Soldiers in ascending Soldier number order, without objectives. A player violation still discards the invalid selection and records the violation. Fill all required slots in that case. System failures remain unscored.

For example, with Soldiers 2, 4, 6 and 7 ACTIVE in Round 3, a single order for 6 produces 6, 2, 4. With only 2 and 6 ACTIVE, an empty list produces 2, 6. Normal interleaving, skipped slots after elimination and no-Advance cleanup still apply.

Each Structured order (`structured-v1`) contains a `soldierId` and may include one `objective`. For example, a Strategy could send this order on the opening board.

```json
{
  "soldierId": "bottom-soldier-1",
  "objective": { "targetX": 5, "targetY": 5, "signal": 1 }
}
```

The objective requires exactly three integers. Both coordinates must fall within the current inclusive board bounds, even after contraction. Occupied squares and terrain are valid targets. The Strategy defines the meaning of each signal from 0 through 15. Zero is distinct from omission. To give no objective, omit the field. Null, fractions, strings and extra fields are invalid.

The selected Soldier receives the same objective throughout its Activation and chooses its own Action each Cycle. With JSON orders (`json-v1`), each objective can contain up to 1,024 bytes of JSON. StrategyMemory remains limited to 32 KiB and SoldierMemory to 2 KiB.

## What the Soldier sees

Before each SoldierBrain call the engine refreshes the 5×5 Awareness Grid around that Soldier. The center and eight adjacent cells stay visible. An adjacent blocker directly above, below, left or right hides up to three outer cells behind it. A diagonal blocker hides only the corresponding far corner. Shadows combine. WALL always remains visible. FALLEN Soldiers never block sight.

| Visibility                     | Adjacent blockers                                     |
| ------------------------------ | ----------------------------------------------------- |
| Stone cover (`stone-cover-v1`) | Terrain stones and STONE Soldiers of either side      |
| Full cover (`full-cover-v1`)   | The same blockers plus ACTIVE Soldiers of either side |
| Clear (`clear-v1`)             | None                                                  |

An obscured cell keeps its coordinates and reports `UNKNOWN` with no occupant or facing details. It may be empty or occupied. Actions resolve against the actual board. Under Stone cover, an ACTIVE Soldier cannot hide the landing square immediately behind it for a Push. Under Full cover it can.

**Example from Scout against Cautious on Standard Cross.** At Blue choice 8, Scout stands at (3,5). A stone at (3,4) hides (2,3), (3,3) and (4,3). With signal 1, Scout steps right and sees the stone at (4,3) on its next Cycle. With signal 2, Scout turns up and the shadow remains. These meanings belong to the editable Scout.

## Matching, compatibility and replay

- A single practice Match or competition supports any of the six combinations. Both seats must match on both settings. Practice supplies a compatible opponent. A competition rejects incompatible entries before queuing.
- The fixed 20-Match practice series and its four-Match rematches require JSON and Clear. The Vanguard Pressure lesson uses the same settings.
- New drafts start with Structured orders and Stone cover. Loading a revision or recovering a draft restores its own settings. To change settings, [port a copy](docs/local-alpha.md#keep-or-port-an-existing-strategy) and submit a new revision.
- Public replay reconstructs the board from the Chronicle. It omits source, objectives, private memory and recorded Awareness Grids. Signed-in owners can inspect their own recorded pre-Action views in recent solo Matches.
