# Coward's Game Rules Integrity Addendum v1.37

## Status and authority

The [v4.0.0 rules](CowardsGameSpec_CycleInterleaved_v1.4.md) govern new Matches. The historical v1.37 proof, pins and approvals remain at dbacdd7e. D-11 and D-12 below reflect the v4 decision.

## Approved rulings, in order

### D-09 — retained activation-order prefix

Cap the raw activation-order list at the Round quota before validating it.
Validate every retained entry for shape, Soldier identity, ownership, ACTIVE
status, and duplication. Entries after the cap are ignored and cannot
invalidate or replace an entry in the retained prefix. This repairs the known
excess-order precedence defect without changing any valid retained order.

### D-10 — Cycle-end Backstab removes the actor

When a Cycle-end Backstab makes the acting Soldier non-ACTIVE, finish the
simultaneous scan and emit all Backstab effects first. Then emit `CYCLE_ENDED`,
close the selected slot exactly once with terminal reason `BACKSTABBED`, and
evaluate Match outcome immediately. No SoldierBrain call or scheduling event
may follow a terminal outcome. This repairs an open-slot lifecycle defect; it
does not change Backstab geometry or simultaneous victim selection.

### D-11 — Round cleanup

After Cycle 12, remove all selected Soldiers still ACTIVE without credit together as FALLEN. Their squares are empty. This includes automatic fills and early closures. Invalid decisions close the slot immediately. Check victory once after removal, before contraction. Mutual elimination draws. Combat ending the Match cancels cleanup.

### D-12 — movement and scheduling

All of the following remain exact compatibility requirements:

- a same-direction rear approach to an ACTIVE Soldier is blocked;
- head-to-head, same-direction, STONE, terrain, open-target, and failed-push
  cases remain distinct;
- a successful push updates the pusher's successful-move history to the
  attempted direction and clears the pushed Soldier’s prior history;
- blocked MOVE and blocked PUSH are non-terminal, do not count as an Advance,
  and do not counterfeit successful-move history;
- returning is legal and earns no new credit, including a successful Push;
- straight alternating scheduling, initiative, lifecycle coordinates,
  memory handoff, objective handoff, and Strategy observations remain exact;
- Backstab uses the victim's rear square and does not require the attacker to
  face the victim;
- simultaneous, mutual, multi-victim, pushed-Soldier, TURN-created, and
  PUSH-created Backstab eligibility retain current event and state order;
- every active-count or status change is followed by outcome evaluation at its
  documented boundary;
- contraction and final 2x2 resolution retain current ordering; and
- a terminal Match emits exactly one `MATCH_ENDED` and schedules nothing later.

Cycle-start Backstab scans remain part of the current rules. They may be
removed only by a separately approved reachable-state differential proof that
establishes identical state, outcome, canonical events, terminal behavior,
runtime calls, and Strategy observations.

### D-13 — one current execution entry point

Remove the obsolete public contiguous-Activation `resolveActivation` entry
point and its internal wrapper. There is no compatibility alias or test-only
copy. Current callers use kernel transitions or the canonical engine Match
driver. Historical evidence is decoded by its immutable version route; it is
not re-executed through a retained current bypass.

### D-14 — current event vocabulary

Remove `PUSH_ATTEMPTED` from the current canonical event vocabulary. Current
push evidence is expressed by `PUSH_RESOLVED`, `PUSH_BLOCKED`, the associated
movement/fall effects, and their transition record. No committed historical
Chronicle event instance requiring `PUSH_ATTEMPTED` was found. If such evidence
is later proved to exist, support may be added only to the exact historical
decoder route, never to the current vocabulary by implication.

### D-15 — tuple consequence and historical routing

Use cowards-rules-v4.0.0, engine-kernel-v4.0.0 and chronicle-recorder-v4.0.0 together. The callback ABI stays v1.19. Keep earlier evidence and archived recordings under their original identity. Start fresh competitions. Never infer counted authorization from local execution.

## Historical v1.37 controls

The following gate and its recorded decisions apply to the original v1.37 corpus. For the source hashes and unmodified rulings, see this file at commit `dbacdd7e`.

### KERN-11 compatibility approval gate

The executable v1.4 corpus compares initial, intermediate, and final state;
ordered event payload/context/privacy; lifecycle coordinates; runtime call and
input/output order; Strategy and SoldierBrain observations; StrategyMemory and
SoldierMemory; objective handoff; outcome; failure trace; terminal-event count;
and deterministic hashes.

Only D-09, D-10, D-11, D-13, D-14, and D-15 can authorize an expected Phase
257 delta. D-12 is a preservation ruling, not a regeneration permission. If a
kernel change alters any other valid Match state, Action legality, event order
or payload, outcome, terminal reason or timing, runtime call, memory/objective
handoff, or Strategy observation, KERN-11 requires explicit user approval
before implementation or fixture regeneration continues.

## Explicitly deferred

`HOLD` and `END_ACTIVATION` are not legal current Actions and are not current
canonical events. Adding either after an Advance remains deferred until its
exact scheduling, Backstab, Chronicle, reconstruction, and replay semantics
receive separate approval and proof. Any reachable-outcome change belongs to a
later experimental-rules milestone.

No cycle cap, starting-position, movement/facing, attacker-facing Backstab,
hidden-information, live-randomness, per-Match rule mutation, new official
arena, or other deferred gameplay experiment is activated by this addendum.
