# AGENTS.md

## Project

Coward's Game is a deterministic two-player programmable strategy game for the web. Players author autonomous Strategy Revisions that control Soldiers on a shrinking board; once a Match begins, there is no human input and no live model inference.

Read these planning files before implementation work:

- `.planning/PROJECT.md`
- `.planning/REQUIREMENTS.md`
- `.planning/ROADMAP.md`
- `.planning/STATE.md`
- `.planning/research/SUMMARY.md`

Current rules and architecture:

- `./CowardsGameSpec_LocalPlay_v2.0.md` for local orders, visibility and compatibility
- `./CowardsGameSpec_CycleInterleaved_v1.4.md` for the official rules, including mandatory Round selection since v3.0.1
- `./CowardsGame_Technical_Architecture_Spec_v1.4.md`
- `./CowardsGameSpec_RulesIntegrityAddendum_v1.37.md`

Original specifications for background:

- `./CowardsGameSpec_Full_Consolidated_v1.md`
- `./CowardsGame_Technical_Architecture_Spec_V1.md`

## Non-Negotiables

- Keep player coordinates at the local Strategy and display boundaries. Resolve each frozen revision independently. Unmarked records use global coordinates. Preserve physical seats, Soldier IDs, canonical Chronicles and opaque JSON. See [.planning/player-perspectives.md](.planning/player-perspectives.md).
- Keep the engine pure, deterministic, serializable, and side-effect free.
- Do not put game rules in React components.
- Do not execute user Strategy code in the web/API process.
- Do not use `Math.random`, `Date.now`, system time, filesystem, network, or database access inside engine logic.
- Do not use Node `vm` as a security boundary for untrusted code.
- Treat Strategy code as hostile and validate every runtime boundary with schemas.
- Preserve canonical terminology: Soldier, Match, Phase, Round, Activation, Cycle, Action, Advance, STONE, FALLEN, Chronicle.
- Strategy Revisions are immutable once submitted for Match or MatchSet play.
- Public replay output must not expose Strategy source, StrategyMemory, SoldierMemory, or objective payloads by default.

## Dependency Order

The original build sequence is complete. Preserve these dependencies:

1. Foundation and Spec Contracts
2. Pure Rules Engine
3. Chronicle and Replay Core
4. Strategy Runtime Sandbox
5. Match Orchestration and Persistence
6. Strategy Workshop UX
7. Replay Viewer and End-to-End Verification

## Testing Expectations

- Engine rules require focused unit tests and invariant/property-style tests.
- Replay requires deterministic reconstruction and integrity tests.
- Replay or Match creation changes must include board realism checks: visible Soldier and terrain positions must stay inside declared board bounds, canonical arenas must contain canonical starting positions, and local browser validation should confirm the replay board shows a plausible full Match start instead of clipped or off-screen pieces.
- Runtime requires tests for invalid outputs, timeout behavior, forbidden capabilities, memory/source limits, and schema validation.
- Worker tests must distinguish strategy failure from system failure.
- End-to-end tests should cover edit -> submit revision -> create MatchSet -> execute -> replay.

## GSD Workflow

- Read `.planning/STATE.md` for the current handoff. v1.38 is closed partial. Historical plans, approvals and review records retained for tests are inactive.
- For a new milestone, agree on scope before using `$gsd-discuss-phase`, `$gsd-plan-phase` and `$gsd-execute-phase` with its actual phase number.
- Keep planning docs committed when updated. Replace superseded handoffs with concise current decisions and link to Git history for detail. Check for test and proof dependencies before removing historical files.
