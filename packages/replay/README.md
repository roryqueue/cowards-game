# @cowards/replay

Replay owns the Chronicle lifecycle outside the pure engine. It builds
canonical Chronicle artifacts from deterministic Match execution, validates and
hashes replay content, reconstructs board state from recorded events, and
projects public or owner-scoped replay views.

## Chronicle Construction

The [local runtime service](../../apps/runtime-service/src/local.ts) calls
`runUnrankedMatchV119` and passes the completed execution, version metadata and
candidate Match to `recordChronicleFromExecution`. It checks the recording with
`validateCandidateReplayV119`. Preserve the recorded version and revision IDs
when loading historical Matches.

New Matches use [required Activations](../../CowardsGameSpec_CycleInterleaved_v1.4.md#round-selection)
even for older Strategies. When `MATCH_STARTED.payload.activationRule` is
`required-v1`, check each team’s distinct Activation starts against the
Round quota and ACTIVE roster in the Round start snapshot. Earlier Chronicles
omit this marker and can have empty Rounds. Never fill slots during replay.

A final state alone lacks transition boundaries. The legacy
`buildChronicleFromResult` adapter returns `SNAPSHOT_MISSING` for that reason.

## Validation and Integrity

Use `normalizeChronicle(chronicle)` when comparing deterministic Chronicle
content. Normalization includes replay-relevant Chronicle data and excludes
storage metadata and existing integrity metadata.

Use `createChronicleContentHash(chronicle)` to compute a sha256 hash over the
normalized Chronicle content. Use `validateChronicle(chronicle)` before replay
or projection to check schema compatibility, required completed-Match events,
boundary snapshots, event ordering, supported versions, and optional integrity
metadata.

Validation failures return structured Chronicle errors instead of raw throws.
`assertChronicleCompatible(chronicle)` is available for callers that prefer an
exception after validation fails.

## Reconstruction

Use `createReplay(chronicle)` to reconstruct replay state from Chronicle
snapshots and semantic events. The replay API exposes:

- `stateAt(sequence)` for direct timeline lookup.
- `iterateReplay()` for ordered event/state playback.

Reconstruction treats Chronicle data as the recorded truth. It does not rerun
strategies, call the StrategyRuntime, or depend on strategy source code.

## Projections

Use `projectPublicChronicle(chronicle)` for default public replay output. Public
projection preserves board truth, event markers, snapshots, outcomes, and
public-safe replay data while stripping full-Chronicle integrity metadata,
private refs, exact Awareness Grids, objective payloads, StrategyMemory,
SoldierMemory, strategy source, and raw runtime details. Full Chronicle
integrity hashes cover private content and stay out of public projections.

Verify ownership before using `projectOwnerChronicle(chronicle, playerId)` for owner debug views. Owner
projection includes the public projection plus only that player's private debug
section.

Use `projectChronicle(chronicle, viewer)` when dispatching from a
`ChronicleViewer` descriptor.

The local Workshop’s **Inspect my decisions** view compares the actual board
with the owner’s recorded pre-Action cells. A hidden cell remains `UNKNOWN`
in that view even when the public board reveals its occupant. Public replay
links carry no private observation.
