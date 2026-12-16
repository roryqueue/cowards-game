# Coward’s Game local play rules · v3.0.1

New local Strategies use **Structured orders and Stone cover**. These settings govern the information a Commander can send and what a Soldier can see. They apply to unranked local play on Smoke and Standard Cross.

The [official rules](CowardsGameSpec_CycleInterleaved_v1.4.md), [architecture](CowardsGame_Technical_Architecture_Spec_v1.4.md) and [integrity rulings](CowardsGameSpec_RulesIntegrityAddendum_v1.37.md) govern timing, movement, Backstab, contraction, outcomes and recording. This supplement defines the local choices for Round selection and SoldierBrain observations.

## Round selection and orders

The [v3.0.1 selection rule](CowardsGameSpec_CycleInterleaved_v1.4.md#round-selection) applies to both order formats. At Round start each Commander sees the full board. New local Matches require exactly `min(Round quota, friendly ACTIVE count)` distinct Activations per team. Quotas are 1, 2, 3 and 4 in successive Rounds of each Phase. Count ACTIVE Soldiers before any Actions, including Soldiers with no legal Advance. STONE and FALLEN Soldiers never count. New recordings carry `activationRule: "required-v1"`. Existing Chronicles keep their recorded selections.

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

The selected Soldier receives the same objective throughout its Activation and chooses its own Action each Cycle. JSON orders (`json-v1`) retain the original optional JSON payload of up to 1,024 bytes. StrategyMemory remains limited to 32 KiB and SoldierMemory to 2 KiB.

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
- The fixed 20-Match practice series and its four-Match rematches require JSON and Clear. The recorded Vanguard Pressure lesson also keeps JSON and Clear.
- New drafts start with the new settings and matching source. Loading a revision or recovering a draft restores its own settings. In legacy requests, drafts and revision IDs, a missing order format means JSON and missing visibility means Clear. To change settings, [port a copy](docs/local-alpha.md#keep-or-port-an-existing-strategy) and submit a new revision.
- Public replay reconstructs the board from the Chronicle. It omits source, objectives, private memory and recorded Awareness Grids. Signed-in owners can inspect their own recorded pre-Action views in recent solo Matches. Existing recordings keep their original interpretation.

The implementation lives in [slot creation](packages/engine/src/activation.ts), [local settings](packages/spec/src/local-settings.ts), [order validation](packages/spec/src/local-orders.ts), [Soldier observations](packages/engine/src/runtime-inputs.ts) and [Workshop drafts](apps/web/app/workshop/local-draft.ts).
