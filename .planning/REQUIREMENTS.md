# Standing requirements

For new Matches, apply [v4.0.0](../CowardsGameSpec_CycleInterleaved_v1.4.md) to every revision. Keep physical MOVE success independent of sticky Advance credit. Resolve NO_ADVANCE losses in one batch before contraction. Never combine earlier evidence with fresh v4 results.

## Simulation and evidence

- Resolve per-revision [player coordinates](player-perspectives.md) independently of initiative, facing, memory and camera. Both callbacks receive bottom in player coordinates and the fixed physical seat in global coordinates.
- Initialize private [Match memory](../CowardsGameSpec_CycleInterleaved_v1.4.md#match-memory) to null independently per player and Soldier. Replace it only on valid returns, preserving all legal JSON values across Activations, Rounds and Phases. Never carry memory between Matches.
- Enforce [mandatory selection](../CowardsGameSpec_CycleInterleaved_v1.4.md#round-selection) in new Matches. Preserve earlier recordings without filling historical slots.
- Follow the [Cycle-interleaved rules](../CowardsGameSpec_CycleInterleaved_v1.4.md), [architecture](../CowardsGame_Technical_Architecture_Spec_v1.4.md) and [integrity addendum](../CowardsGameSpec_RulesIntegrityAddendum_v1.37.md). The original v1 specifications provide background. Resolve conflicts in favor of the current rules and the addendum’s specific rulings.
- The engine must be pure, deterministic and serializable. Keep time, randomness, I/O and UI logic out of transitions. Preserve Round, Activation, Cycle, Action, Advance, STONE and FALLEN semantics.
- Check legal state, event order, terminal outcomes and deterministic Chronicle reconstruction. Test board bounds, terrain, canonical starting positions and full Match starts in the browser when changing replay or Match creation.
- Require complete, valid side and initiative conditions for counted results. Keep system failures distinct from player violations. Missing or failed observations cannot supply a payoff.

## Trust boundaries

- Freeze each Strategy Revision on submission. Validate hostile inputs and outputs with schemas and enforce source, memory, capability and timeout limits. Never execute Strategy code in the web/API process or Go backend. Node VM contexts cannot serve as the isolation boundary.
- Keep Strategy source, StrategyMemory, SoldierMemory and objective payloads out of public replay. Gate private views on verified ownership and explicit opt-in. Keep local research and raw recordings out of Git and public exports.
- Require focused and invariant tests for rules, reconstruction and integrity tests for replay, failure and isolation tests for runtime, and an end-to-end Workshop to replay check for the live path.

## Local play

Follow the [v2.0 local play rules](../CowardsGameSpec_LocalPlay_v2.0.md). New drafts use Structured orders and Stone cover. Both seats must agree on both settings. Preserve missing settings as JSON and Clear respectively, and keep the fixed practice series on JSON / Clear.

Practice and unranked competitions use the same ABI, providers, limits, arena catalog, Go worker and Chronicle checks. Resolve each owner from the account session. Allow a single entry per account, freeze the entrants, and score only complete side and initiative matrices. Compare practice runs only when the opponents and arena match. Public results contain handles, languages and outcomes. A local result never supplies a counted admission.

## Scope

The [v1.39 acceptance criteria](v1.39.md) govern the playable alpha. All nine league requirements (LEAG-01 through LEAG-09) remain unverified. The [experiment closeout](v1.38-RETEST.md) records the limits of the evidence. Deferred requirements have no completion credit.
