# Coward's Game Technical Architecture Specification v4.0.0

This document is the implementation map for `cowards-rules-v1.4`. It
supersedes scheduler, Chronicle, replay, starter, fixture, and demo surfaces
that assumed full-Activation sequencing in
`CowardsGame_Technical_Architecture_Spec_V1.md`.

## Architecture Impact Map

Every v1.4 implementation must align these surfaces:

| Surface               | Required v1.4 Alignment                                                    |
| --------------------- | -------------------------------------------------------------------------- |
| Rules docs            | Root v1.4 rule contract defines Cycle-interleaved selected slots.          |
| Engine                | Round scheduler owns selected-slot state and loops Cycle layers 0-11.      |
| Movement              | Advance no longer triggers an extra `post-advance` Backstab boundary.      |
| Backstab              | Cycle-start and Cycle-end boundaries use simultaneous all-board snapshots. |
| Runtime input         | SoldierBrain sees fresh board-derived input on each interleaved Cycle.     |
| Chronicle schema      | Event context supports open selected slots and interleaved Cycle events.   |
| Replay grammar        | Validates per-slot Cycle progression without requiring contiguous events.  |
| Replay reconstruction | Rebuilds board state through interleaved Cycle events.                     |
| Public projection     | Preserves privacy guarantees while exposing safe lifecycle timing.         |
| Fixtures              | Active fixtures are regenerated under `cowards-rules-v1.4`.                |
| Starters/templates    | Starter Strategies account for board changes between own Cycles.           |
| Demo ladder           | Public evidence uses `/ladder/v1-4-demo`, not `v13-demo` or `v14-demo`.    |

## Strategy inputs

The kernel builds canonical inputs from physical ownership. Local unranked
execution resolves each immutable revision’s coordinate mode before runtime
dispatch. Unmarked revisions retain global coordinates. In relative-v1 the
top owner receives a half-turn derived from opening bounds and both owners
receive `startingSide: "bottom"`. TypeScript, Python, Rust and Zig share the
same ABI. The isolated adapter validates returns. The trusted boundary
checks retained orders in program bounds and maps structured targets and
MOVE or TURN directions back exactly once. Kernel checks, Chronicle and
reconstruction remain canonical. See [verification and compatibility](.planning/player-perspectives.md).

The current v1.19 observation schemas require this field. Reject missing
and invalid values. Rebuild clients that construct inputs or validate exact
keys. Historical recordings and archived observation formats stay intact.

## Private memory

Since v3.0.2, the kernel constructs every Match with independent JSON `null`
values for each player’s StrategyMemory (32 KiB) and each Soldier’s
SoldierMemory (2 KiB). The runtime receives the exact last accepted value
for that owner. Valid results replace it, including explicit null. Invalid
results cannot write it. Round and Phase changes preserve both fields.
SoldierMemory also survives Cycle and Activation boundaries.

Null denotes empty memory at any point in play. Memory limits, the runtime
ABI identifier and the Chronicle format are unchanged.
Replay reconstructs public positions from recorded events without running
Strategies. It cannot recover private memory from a public projection.
Re-executing older source can change decisions and private state hashes.
Use the original build for exact historical comparisons. See the
[author examples](CowardsGameSpec_LocalPlay_v2.0.md#using-memory).

## Engine Scheduler

The v4.0.0 kernel emits MOVE_ADVANCED for physical success and marks each MOVE with `advanceCredit`. Only a credited step sets the slot flag. Push clears the target’s last successful direction. Together with unit cardinal movement this makes the opposite step exactly a return. The same slot flag drives observations in every language.

The Round finish transition emits one SOLDIER_FELL per uncredited selected survivor. Every payload carries reason NO_ADVANCE and the same ordered batch of Soldier IDs. Apply that set atomically at its first event. Subsequent confirmations have no visible effect. Evaluate victory once, then proceed to the next Round or contraction only if still playing.

For [v3.0.1 Round selection](CowardsGameSpec_CycleInterleaved_v1.4.md#round-selection),
the kernel validates both Commanders’ lists before the shared scheduler
fills missing slots by Soldier number. This happens before straight interleaving
and applies to offline and live Matches. The Round quota is capped by each
team’s ACTIVE count. A missing objective stays absent in SoldierBrain input.

`MATCH_STARTED` carries `activationRule: "required-v1"` for new Matches.
Replay checks each team’s distinct Activation starts against the Round
start snapshot. Recordings without the marker retain their original slots.

The engine creates the following state for each slot:

- stable slot id/index/order
- acting player id
- Soldier id
- objective payload
- current Cycle index
- whether the slot has Advanced
- whether the slot has ended
- terminal reason

The scheduler iterates Cycle layer 0 through 11. For each layer, it visits the
selected slots in straight alternating order. Ended slots emit skip evidence where the
surface supports it, but do not invoke SoldierBrain and do not write memory.

Match end interrupts immediately at Cycle-start or Cycle-end.

## Backstab Boundaries

`cycle-start` runs before SoldierBrain input for the current opportunity.
`cycle-end` runs after Action resolution for the current opportunity.

Both boundaries check all ACTIVE Soldiers from a simultaneous snapshot. Multiple
victims and mutual Backstabs resolve together.

The engine must not also run `post-advance` Backstab after MOVE/PUSH.

## Runtime Boundary

The web/API process must not execute user Strategy code. Worker/runtime
boundaries continue to treat Strategy code as hostile and schema-validate all
outputs.

Runtime violations and invalid output close only the relevant selected slot.
Blocked MOVE/PUSH are tactical costs, not terminal runtime failures.

## Chronicle and Replay

Chronicle `chronicle-v1.4` data may contain multiple selected slots open in one
Round. Grammar validation must track slot state by `activationId` instead of a
single global active Activation.

Replay UI should group by Round and selected slot while making Cycle alternation
visible. Public DTOs may expose safe lifecycle metadata such as round number,
slot index, Cycle index, skip reason, and terminal reason. They must not expose
Strategy source, StrategyMemory, SoldierMemory, objective payloads, Awareness
Grid details, or raw runtime internals by default.

## Starter and Demo Data

Starter revisions for v1.4 should identify:

- rule version `cowards-rules-v1.4`
- starter version `v1.4`
- source hash
- generation provenance

Old v1.3 demo data is historical only. Active demo generation must clean old
`v13-demo` demo users, Strategies, revisions, MatchSets, jobs, and Chronicles
before generating `/ladder/v1-4-demo` evidence.
