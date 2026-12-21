import { programFrame, replayView } from "../matches/perspective.js"
import {
  CoveredSoldierBrainInputV1Schema,
  PracticeInspection,
  type PracticeSetupQuery,
  PlaygroundSetup,
  halfTurn,
  INITIAL_BOUNDS,
  soloInitiative,
  revisionCallbacks,
  REQUIRED_ACTIVATION_RULE,
  type InspectionRequest,
  type JsonValue,
} from "@cowards/spec"
import {
  buildReadyReplayFromStoredChronicle,
  type parsePracticeChronicle,
} from "../matches/replay-ready.js"
import type { ReplayTimelineEntryDto as Event } from "../matches/types.js"

export const object = (
  value: JsonValue | undefined,
): Record<string, JsonValue> =>
  value && typeof value === "object" && !Array.isArray(value) ? value : {}
export const commander = (e: Event) =>
  e.type === "STRATEGY_EVALUATED" ||
  (e.type === "RUNTIME_VIOLATION" && !e.context.soldierId)

// Call only after authorizing the run. The account service and the league
// seat supply the author independently of the caller's requested coordinates.
export function practiceEvidence(
  stored: ReturnType<typeof parsePracticeChronicle>,
  author: string,
) {
  const { artifact } = stored
  const canonical = buildReadyReplayFromStoredChronicle(
    stored,
    { mode: "owner", allowOwnerDebug: true, ownerPlayerId: author },
    [author],
  )
  if (canonical.status !== "ready") return null
  const data = replayView(
    canonical,
    programFrame(canonical, author).perspective,
  )
  if (data.mode !== "owner" || data.ownerPlayerId !== author) return null
  const privateData = data.projection.ownerPrivate
  const byRef = privateData?.playerId === author ? object(privateData.data) : {}
  function evidence(event?: Event): Record<string, JsonValue> {
    if (!event || event.context.actingPlayerId !== author) return {}
    const ref = artifact.events[event.sequence]?.privateRef
    if (ref !== "private:event:" + event.sequence) return {}
    const row = object(byRef[ref])
    if (commander(event)) return row.playerId === author ? row : {}
    if (
      row.ownerPlayerId !== author ||
      row.soldierId !== event.context.soldierId ||
      (event.type === "AWARENESS_GRID_OBSERVED" &&
        row.cycleIndex !== event.context.cycleIndex)
    )
      return {}
    return row
  }
  const own = data.timeline.filter((e) => e.context.actingPlayerId === author)
  const slots = own
    .filter((e) => e.type === "ACTIVATION_STARTED")
    .map(({ sequence, context: c }) => ({
      sequence,
      phase: c.phaseNumber!,
      round: c.roundNumber!,
      activation: c.activationIndex! + 1,
      soldier: c.soldierId!,
    }))
  const required =
    object(data.timeline[0]?.payload).activationRule ===
    REQUIRED_ACTIVATION_RULE
  function orders(phase: number, round: number) {
    const peers = slots
      .filter((s) => s.phase === phase && s.round === round)
      .map((s) => s.soldier)
    const selection = own.find(
      (e) =>
        commander(e) &&
        e.context.phaseNumber === phase &&
        e.context.roundNumber === round,
    )
    const count = evidence(selection).acceptedOrderCount
    const accepted =
      required && selection?.type === "RUNTIME_VIOLATION"
        ? 0
        : required &&
            typeof count === "number" &&
            Number.isInteger(count) &&
            count >= 0 &&
            count <= peers.length
          ? count
          : null

    return { peers, selection, accepted }
  }
  // The prefix field first shipped after null initialization. Older builds
  // used different initial values under the same ABI. Each later successful
  // return replaces the whole value, even when the recording lacks that row.
  const initial =
    required &&
    typeof evidence(own.find(commander)).acceptedOrderCount === "number"
      ? null
      : undefined
  const reversed = [...own].reverse()
  function memory(
    call: Event,
    returned: Event | undefined,
    key: "strategyMemory" | "soldierMemory",
  ) {
    const prior = reversed.find(
      (e) =>
        e.sequence < call.sequence &&
        (key === "strategyMemory"
          ? e.type === "STRATEGY_EVALUATED"
          : e.type === "ACTION_EMITTED" &&
            e.context.soldierId === call.context.soldierId),
    )
    const before = prior ? evidence(prior)[key] : initial
    const after =
      returned?.type === "RUNTIME_VIOLATION" ? before : evidence(returned)[key]
    return { before, after }
  }
  return { own, slots, evidence, data, orders, memory }
}

export function inspectActivation(
  stored: ReturnType<typeof parsePracticeChronicle>,
  author: string,
  request: InspectionRequest,
) {
  const { metadata, artifact } = stored
  if (metadata.matchId !== request.matchId) return null
  const facts = practiceEvidence(stored, author)
  if (!facts) return null
  const { own, slots, evidence, data, memory } = facts
  const selected = slots.find(
    (s) =>
      (request.phase === undefined || request.phase === s.phase) &&
      (request.round === undefined || request.round === s.round) &&
      (request.activation === undefined ||
        request.activation === s.activation) &&
      (request.soldier === undefined || request.soldier === s.soldier),
  )
  if (!selected) return null
  const { phase, round, soldier, sequence } = selected
  const { peers, selection, accepted } = facts.orders(phase, round)
  const activationId = data.timeline[sequence]!.context.activationId
  const events = own.filter(
    (e) =>
      e.context.activationId === activationId &&
      e.context.soldierId === soldier,
  )
  const observed = events.find((e) => e.type === "AWARENESS_GRID_OBSERVED")
  const delivery = evidence(observed)
  const hasObjective = object(delivery.objectiveRef).hasObjective
  const cycles = events
    .filter((e) => e.type === "CYCLE_STARTED")
    .map((start) => {
      const layer = events.filter(
        (e) => e.context.cycleIndex === start.context.cycleIndex,
      )
      const view = layer.find((e) => e.type === "AWARENESS_GRID_OBSERVED")
      const action = layer.find((e) => e.type === "ACTION_EMITTED")
      const violation = layer.find((e) => e.type === "RUNTIME_VIOLATION")
      const grid =
        CoveredSoldierBrainInputV1Schema.shape.awarenessGrid.safeParse(
          evidence(view).awarenessGrid,
        )
      const resolution = layer
        .filter(
          (e) =>
            e.privacy === "public" &&
            e.type !== "CYCLE_STARTED" &&
            e.type !== "CYCLE_ENDED",
        )
        .map((e) => {
          const {
            reason,
            soldierId,
            targetSoldierId,
            pushedOffBoard,
            advanceCredit,
          } = object(e.payload)
          return {
            sequence: e.sequence,
            type: e.type,
            reason,
            soldierId,
            targetSoldierId,
            pushedOffBoard,
            advanceCredit,
          }
        })
      return {
        cycle: start.context.cycleIndex! + 1,
        sequence: start.sequence,
        advanced: resolution.some(
          (e) => e.type === "MOVE_ADVANCED" && e.advanceCredit !== false,
        ),
        action:
          evidence(action).waited === true
            ? { type: "WAIT" }
            : object(action?.payload).action,
        violation: object(violation?.payload).type,
        resolution,
        observation: view
          ? {
              hasAdvancedThisActivation:
                evidence(view).hasAdvancedThisActivation,
              lastAction: evidence(view).lastAction,
              clock: evidence(view).clock,
              ...(request.includeMemory &&
                Object.hasOwn(evidence(view), "activationMemory") && {
                  activationMemory: {
                    before: evidence(view).activationMemory,
                    after: violation
                      ? evidence(view).activationMemory
                      : evidence(action).activationMemory,
                  },
                }),
              board: data.states[view.sequence]!.board,
              cells: grid.success ? grid.data.cells : null,
              ...(request.includeMemory && {
                soldierMemory: memory(
                  view,
                  action ?? violation,
                  "soldierMemory",
                ),
              }),
            }
          : undefined,
      }
    })
  const visible = cycles.filter(
    (c) => request.cycle === undefined || c.cycle === request.cycle,
  )
  if (request.cycle !== undefined && !visible.length) return null
  const close = events.find((e) => e.type === "ACTIVATION_ENDED")
  const terminal = data.timeline.at(-1)
  const noAdvance = events.find(
    (e) =>
      (e.type === "SOLDIER_FELL" || e.type === "SOLDIER_STONED") &&
      object(e.payload).reason === "NO_ADVANCE",
  )
  const { seed, strategyRevisionIds: ids } = artifact.reproducibility
  const top = metadata.topPlayerId === author
  return PracticeInspection.parse({
    ...programFrame(data, author),
    matchId: metadata.matchId,
    startingSide: top ? "top" : "bottom",
    seed,
    arena: metadata.arenaVariantId,
    revisionId: ids[top ? 1 : 0],
    opponentRevisionId: ids[top ? 0 : 1],
    slots,
    selected,
    selection: {
      facts: evidence(selection).selectionFacts,
      sequence: selection?.sequence,
      accepted: accepted === null ? null : peers.slice(0, accepted),
      automatic: accepted === null ? null : peers.slice(accepted),
      violation:
        selection?.type === "RUNTIME_VIOLATION"
          ? object(selection.payload).type
          : undefined,
      ...(request.includeMemory &&
        selection && {
          strategyMemory: memory(selection, selection, "strategyMemory"),
        }),
    },
    objective: !observed
      ? "no call"
      : hasObjective === false
        ? "absent"
        : hasObjective === true
          ? "delivered"
          : "unavailable",
    ...(request.includeObjective &&
      hasObjective === true && { objectivePayload: delivery.objectivePayload }),
    cycles: visible,
    advanced: cycles.some((c) => c.advanced),
    end: close
      ? {
          sequence: close.sequence,
          reason: object(close.payload).reason,
          ...(noAdvance && {
            consequence:
              noAdvance.type === "SOLDIER_FELL"
                ? "FALLEN · NO_ADVANCE at Round end #" + noAdvance.sequence
                : "STONE · NO_ADVANCE",
          }),
        }
      : terminal?.type === "MATCH_ENDED" &&
          !data.timeline
            .slice(sequence)
            .some(
              (e) =>
                e.type === "ROUND_STARTED" || e.type === "CONTRACTION_RESOLVED",
            )
        ? { sequence: terminal.sequence, reason: "MATCH_ENDED" }
        : null,
  })
}

// Only accept a public Cycle start or resolution belonging to the practicing
// Soldier. Resolve the pre-Action observation, never the post-resolution board.
export function practiceSetup(
  stored: ReturnType<typeof parsePracticeChronicle>,
  author: string,
  query: PracticeSetupQuery,
) {
  const { matchId, sequence } = query
  const event = stored.artifact.events[sequence]
  if (
    !query.includeMemory ||
    !query.includeObjective ||
    event?.privacy !== "public" ||
    event.sequence !== sequence
  )
    return null
  const c = event.context
  if (
    c.actingPlayerId !== author ||
    !c.soldierId ||
    c.cycleIndex === undefined ||
    c.activationIndex === undefined
  )
    return null
  const trace = inspectActivation(stored, author, {
    matchId,
    phase: c.phaseNumber,
    round: c.roundNumber,
    soldier: c.soldierId,
    activation: c.activationIndex + 1,
    cycle: c.cycleIndex + 1,
    includeMemory: true,
    includeObjective: true,
  })
  const call = trace?.cycles[0]
  const obs = call?.observation
  if (
    !trace ||
    !call ||
    !obs?.cells ||
    !(
      call.sequence === sequence ||
      call.resolution.some((r) => r.sequence === sequence)
    )
  )
    return null
  const modern = revisionCallbacks(trace.revisionId) === "author-v1"
  if (
    obs.soldierMemory?.before === undefined ||
    obs.hasAdvancedThisActivation === undefined ||
    (modern &&
      (!obs.clock ||
        obs.activationMemory?.before === undefined ||
        obs.lastAction === undefined)) ||
    !(
      trace.objective === "absent" ||
      (trace.objective === "delivered" && trace.objectivePayload !== undefined)
    )
  )
    return null
  // The inspector uses callback coordinates. The editor accepts a physical
  // board but keeps feedback, opaque memory and delivered orders as observed.
  const board =
    trace.perspective === "top"
      ? halfTurn(INITIAL_BOUNDS).board(obs.board)
      : obs.board
  const setup = PlaygroundSetup.parse({
    method: "soldierBrain",
    side: trace.startingSide,
    selfOwner: author,
    initialInitiative: soloInitiative(trace.startingSide, trace.seed),
    phaseNumber: trace.selected.phase,
    roundNumber: trace.selected.round,
    soldier: Number(trace.selected.soldier.at(-1)),
    cycleIndex: call.cycle - 1,
    bounds: board.bounds,
    terrainStones: board.terrainStones,
    soldiers: board.soldiers.map(
      ({ id, status, position, facing, lastSuccessfulMoveDirection }) => ({
        side: id.split("-")[0],
        number: Number(id.at(-1)),
        status,
        position,
        facing,
        lastSuccessfulMoveDirection,
      }),
    ),
    hasAdvancedThisActivation: obs.hasAdvancedThisActivation,
    soldierMemory: obs.soldierMemory.before,
    ...(modern && {
      activationMemory: obs.activationMemory!.before,
      lastAction: obs.lastAction,
    }),
    ...(trace.objective === "delivered" && {
      objective: trace.objectivePayload,
    }),
  })
  return { revisionId: trace.revisionId, setup, preview: true }
}
