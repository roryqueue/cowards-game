import { soloSeat } from "../../lib/solo-seats.js"
import {
  buildSoldierInactivityExplanations,
  createReplay,
  projectOwnerChronicle,
  projectPublicChronicle,
} from "@cowards/replay"
import {
  createChronicleMetadata,
  type StoredChronicle,
} from "@cowards/persistence/quarantine-lifecycle"
import type {
  CanonicalCompatibilityTupleLifecycle,
  Chronicle,
  ChronicleEvent,
  ChronicleEventType,
  ChroniclePublicEvent,
  ChronicleProjection,
} from "@cowards/spec"
import {
  ChronicleSchema,
  parsePracticeSeriesMatchId,
  parseDuelMatchId,
  practiceSeriesSlot,
  soloInitiative,
  PERSONAL_OPPONENT,
  isLocalRevision,
  matchOrders,
  BOTTOM_STARTING_POSITIONS,
  CANONICAL_ARENA_CATALOG_V1_37,
  INITIAL_BOUNDS,
  TOP_STARTING_POSITIONS,
  classifyCanonicalCompatibilityTupleId,
  parseMatchExecutionPublicResultV119,
} from "@cowards/spec"
import type {
  GetMatchReplayOptions,
  ReplayFocusDto,
  ReplayFocusRequest,
  ReplayMetadataDto,
  ReplayPageData,
  ReplayReadyDto,
  ReplayTimelineEntryDto,
  ReplayViewMode,
} from "./types.js"

const V1_37_CURRENT_REPLAY_READY_EVENT_TYPES = new Set<string>([
  "MATCH_STARTED",
  "ROUND_STARTED",
  "STRATEGY_EVALUATED",
  "ACTIVATION_STARTED",
  "ACTIVATION_SKIPPED",
  "ACTIVATION_ENDED",
  "CYCLE_STARTED",
  "CYCLE_ENDED",
  "AWARENESS_GRID_OBSERVED",
  "ACTION_EMITTED",
  "MOVE_ADVANCED",
  "MOVE_BLOCKED",
  "TURN_RESOLVED",
  "PUSH_RESOLVED",
  "PUSH_BLOCKED",
  "BACKSTAB_RESOLVED",
  "SOLDIER_STONED",
  "SOLDIER_FELL",
  "CONTRACTION_RESOLVED",
  "MATCH_ENDED",
  "RUNTIME_VIOLATION",
])

export const resolveReplayReadyEventContract = (
  semanticTupleId: string,
  eventType: string,
): CanonicalCompatibilityTupleLifecycle =>
  V1_37_CURRENT_REPLAY_READY_EVENT_TYPES.has(eventType)
    ? classifyCanonicalCompatibilityTupleId(semanticTupleId)
    : "historical-or-unknown"

const eventLabels = {
  MATCH_STARTED: "Match start",
  ROUND_STARTED: "Round",
  STRATEGY_EVALUATED: "Strategy evaluated",
  ACTIVATION_STARTED: "Activation",
  ACTIVATION_SKIPPED: "Slot skipped",
  ACTIVATION_ENDED: "Slot ended",
  CYCLE_STARTED: "Cycle start",
  CYCLE_ENDED: "Cycle end",
  AWARENESS_GRID_OBSERVED: "Awareness",
  ACTION_EMITTED: "Action",
  MOVE_ADVANCED: "Move",
  MOVE_BLOCKED: "Blocked",
  TURN_RESOLVED: "Turn",
  PUSH_ATTEMPTED: "Push",
  PUSH_RESOLVED: "Push",
  PUSH_BLOCKED: "Blocked",
  BACKSTAB_RESOLVED: "Backstab",
  SOLDIER_STONED: "Stone",
  SOLDIER_FELL: "Fall",
  CONTRACTION_RESOLVED: "Contraction",
  MATCH_ENDED: "Outcome",
  RUNTIME_VIOLATION: "Runtime violation",
} satisfies Record<ChronicleEventType, string>

const payloadReason = (event: ChroniclePublicEvent): string | undefined =>
  event.payload !== null &&
  typeof event.payload === "object" &&
  !Array.isArray(event.payload) &&
  typeof event.payload.reason === "string"
    ? event.payload.reason
    : undefined

const eventLabel = (event: ChroniclePublicEvent): string => {
  if (
    event.type === "ROUND_STARTED" &&
    typeof event.context.roundNumber === "number"
  ) {
    return `Round ${event.context.roundNumber}`
  }
  if (event.type === "MOVE_BLOCKED") {
    return payloadReason(event) === "IMMEDIATE_REVERSAL"
      ? "No reverse"
      : "Blocked"
  }
  if (event.type === "SOLDIER_FELL" && payloadReason(event) === "NO_ADVANCE")
    return "No Advance → FALLEN"
  if (
    event.type === "MOVE_ADVANCED" &&
    (event.payload as { advanceCredit?: boolean }).advanceCredit === false
  )
    return "Return · no credit"
  return eventLabels[event.type]
}

const buildTimeline = (
  projectedEvents: ChroniclePublicEvent[],
  originalEvents: ChronicleEvent[],
): ReplayTimelineEntryDto[] =>
  projectedEvents.map((event) => {
    const original = originalEvents[event.sequence]
    return {
      sequence: event.sequence,
      type: event.type,
      round: event.context.roundNumber,
      activation: event.context.activationIndex,
      cycle: event.context.cycleIndex,
      label: eventLabel(event),
      privacy: original?.privacy === "owner" ? "owner" : "public",
      context: event.context,
      payload: event.payload,
    }
  })

const isInsideBounds = (
  position: { x: number; y: number },
  bounds: { minX: number; maxX: number; minY: number; maxY: number },
): boolean =>
  position.x >= bounds.minX &&
  position.x <= bounds.maxX &&
  position.y >= bounds.minY &&
  position.y <= bounds.maxY

const PHASE_259_CURRENT_CANONICAL_ARENA_VARIANT_IDS = new Set([
  "arena:smoke:v1",
  "arena:standard-cross:v1",
  "arena:open-field:v1",
])

export type ReplayArenaAuthorityInput =
  | {
      profile: "phase-259-current"
      arenaVariantId: string
    }
  | {
      profile: "runtime-v1.19-candidate"
      result: unknown
    }

export type ReplayArenaAuthorityResolution =
  | {
      status: "current"
      profile: "phase-259-current"
      arenaVariantId: string
      canonicalStartRequired: boolean
    }
  | {
      status: "candidate"
      profile: "runtime-v1.19-candidate"
      candidate: true
      current: false
      publishable: false
      matchSetId: string
      matchId: string
      arena: {
        variantId: string
        catalogVersion: string
        catalogStatus: "active"
      }
      condition: {
        scenarioId: string
        conditionId: string
        ordinal: 0 | 1 | 2 | 3
        label:
          | "a-bottom-a-first"
          | "a-bottom-b-first"
          | "a-top-a-first"
          | "a-top-b-first"
      }
    }
  | {
      status: "unavailable"
      profile: "runtime-v1.19-candidate"
      candidate: true
      current: false
      publishable: false
      reason: "candidate-data-unavailable"
    }

const candidateReplayUnavailable = (): ReplayArenaAuthorityResolution => ({
  status: "unavailable",
  profile: "runtime-v1.19-candidate",
  candidate: true,
  current: false,
  publishable: false,
  reason: "candidate-data-unavailable",
})

export const resolveReplayArenaAuthority = (
  input: ReplayArenaAuthorityInput,
): ReplayArenaAuthorityResolution => {
  if (input.profile === "phase-259-current") {
    return {
      status: "current",
      profile: input.profile,
      arenaVariantId: input.arenaVariantId,
      canonicalStartRequired: PHASE_259_CURRENT_CANONICAL_ARENA_VARIANT_IDS.has(
        input.arenaVariantId,
      ),
    }
  }

  try {
    const result = parseMatchExecutionPublicResultV119(input.result)
    const arena = CANONICAL_ARENA_CATALOG_V1_37.arenas.find(
      (candidate) => candidate.id === result.arena.variantId,
    )
    if (
      !arena ||
      arena.status !== "active" ||
      !arena.schedulable ||
      arena.semanticGeometryHash !== result.arena.semanticGeometryHash
    ) {
      return candidateReplayUnavailable()
    }
    return {
      status: "candidate",
      profile: input.profile,
      candidate: true,
      current: false,
      publishable: false,
      matchSetId: result.matchSetId,
      matchId: result.matchId,
      arena: {
        variantId: result.arena.variantId,
        catalogVersion: result.arena.catalogVersion,
        catalogStatus: result.arena.catalogStatus,
      },
      condition: {
        scenarioId: result.condition.scenarioId,
        conditionId: result.condition.conditionId,
        ordinal: result.condition.ordinal,
        label: result.condition.label,
      },
    }
  } catch {
    return candidateReplayUnavailable()
  }
}

const samePosition = (
  left: { x: number; y: number } | null | undefined,
  right: { x: number; y: number },
): boolean => left?.x === right.x && left.y === right.y

const canonicalStartError = (
  state: ReplayReadyDto["states"][number] | undefined,
  arenaVariantId: string,
): string | null => {
  const arenaAuthority = resolveReplayArenaAuthority({
    profile: "phase-259-current",
    arenaVariantId,
  })
  if (
    !state ||
    arenaAuthority.status !== "current" ||
    !arenaAuthority.canonicalStartRequired
  ) {
    return null
  }
  const { bounds, soldiers } = state.board
  if (
    bounds.minX !== INITIAL_BOUNDS.minX ||
    bounds.maxX !== INITIAL_BOUNDS.maxX ||
    bounds.minY !== INITIAL_BOUNDS.minY ||
    bounds.maxY !== INITIAL_BOUNDS.maxY
  ) {
    return "Replay board canonical Match start has non-canonical bounds."
  }
  const bottom = soldiers.filter((soldier) =>
    soldier.id.startsWith("bottom-soldier-"),
  )
  const top = soldiers.filter((soldier) =>
    soldier.id.startsWith("top-soldier-"),
  )
  if (bottom.length !== 8 || top.length !== 8 || soldiers.length !== 16) {
    return "Replay board canonical Match start must contain 16 Soldiers."
  }
  for (const [index, position] of BOTTOM_STARTING_POSITIONS.entries()) {
    const soldier = bottom.find(
      (candidate) => candidate.id === `bottom-soldier-${index + 1}`,
    )
    if (
      !soldier ||
      soldier.status !== "ACTIVE" ||
      soldier.facing !== "UP" ||
      !samePosition(soldier.position, position)
    ) {
      return "Replay board canonical starting position mismatch."
    }
  }
  for (const [index, position] of TOP_STARTING_POSITIONS.entries()) {
    const soldier = top.find(
      (candidate) => candidate.id === `top-soldier-${index + 1}`,
    )
    if (
      !soldier ||
      soldier.status !== "ACTIVE" ||
      soldier.facing !== "DOWN" ||
      !samePosition(soldier.position, position)
    ) {
      return "Replay board canonical starting position mismatch."
    }
  }
  return null
}

export const replayBoardRealismError = (
  states: ReplayReadyDto["states"],
  arenaVariantId: string,
): string | null => {
  const startError = canonicalStartError(
    states.find((state) => state.board.soldiers.length > 0) ?? states[0],
    arenaVariantId,
  )
  if (startError) {
    return startError
  }
  for (const state of states) {
    if (
      state.board.bounds.minX > state.board.bounds.maxX ||
      state.board.bounds.minY > state.board.bounds.maxY
    ) {
      return `Replay board has invalid bounds at sequence ${state.sequence}.`
    }
    const visibleCells = new Map<string, string>()
    for (const soldier of state.board.soldiers) {
      if (soldier.status === "FALLEN" && soldier.position) {
        return `Replay board contains a visible fallen Soldier at sequence ${state.sequence}.`
      }
      if (soldier.status !== "FALLEN" && !soldier.position) {
        return `Replay board contains a visible Soldier without a position at sequence ${state.sequence}.`
      }
      if (
        soldier.position &&
        !isInsideBounds(soldier.position, state.board.bounds)
      ) {
        return `Replay board contains an out-of-bounds Soldier at sequence ${state.sequence}.`
      }
      if (soldier.position) {
        const cellKey = `${soldier.position.x}:${soldier.position.y}`
        const previous = visibleCells.get(cellKey)
        if (previous) {
          return `Replay board contains overlapping visible pieces at sequence ${state.sequence}.`
        }
        visibleCells.set(cellKey, soldier.id)
      }
    }
    for (const terrainStone of state.board.terrainStones) {
      if (!isInsideBounds(terrainStone, state.board.bounds)) {
        return `Replay board contains out-of-bounds terrain at sequence ${state.sequence}.`
      }
      if (visibleCells.has(`${terrainStone.x}:${terrainStone.y}`)) {
        return `Replay board contains overlapping terrain and Soldier at sequence ${state.sequence}.`
      }
    }
  }
  return null
}

const momentEventTypes = {
  BACKSTAB: ["BACKSTAB_RESOLVED"],
  CONTRACTION: ["CONTRACTION_RESOLVED"],
  NO_ADVANCE_CLEANUP: ["SOLDIER_FELL", "SOLDIER_STONED"],
  FALL: ["SOLDIER_FELL"],
  DECISIVE_PUSH: ["PUSH_RESOLVED"],
  LATE_CYCLE_STABILIZATION: ["CYCLE_ENDED"],
} satisfies Record<
  NonNullable<ReplayFocusRequest["moment"]>,
  ChronicleEventType[]
>

const entryMatchesMoment = (
  entry: ReplayTimelineEntryDto,
  moment: ReplayFocusRequest["moment"],
): boolean => {
  if (!moment) {
    return true
  }
  const targetTypes: readonly ChronicleEventType[] = momentEventTypes[moment]
  if (!targetTypes.includes(entry.type)) {
    return false
  }
  if (moment === "NO_ADVANCE_CLEANUP") {
    return JSON.stringify(entry.payload).includes("NO_ADVANCE")
  }
  if (moment === "LATE_CYCLE_STABILIZATION") {
    return entry.cycle !== undefined && entry.cycle >= 10
  }
  return true
}

const latestTimelineSequence = (
  timeline: readonly ReplayTimelineEntryDto[],
): number => timeline.at(-1)?.sequence ?? 0

const resolveReplayFocus = (
  timeline: readonly ReplayTimelineEntryDto[],
  focus: ReplayFocusRequest | undefined,
): { initialSequence: number; focus?: ReplayFocusDto | undefined } => {
  if (!focus) {
    return { initialSequence: 0 }
  }
  const exactEntry =
    focus.sequence === undefined
      ? undefined
      : timeline.find((entry) => entry.sequence === focus.sequence)
  if (
    focus.sequence !== undefined &&
    exactEntry &&
    entryMatchesMoment(exactEntry, focus.moment)
  ) {
    return {
      initialSequence: focus.sequence,
      focus: {
        requestedMoment: focus.moment,
        requestedSequence: focus.sequence,
        resolvedSequence: focus.sequence,
        label: focus.moment
          ? `Focused ${focus.moment}`
          : `Focused sequence ${focus.sequence}`,
        fallback: "none",
      },
    }
  }
  if (focus.sequence !== undefined && !focus.moment) {
    return {
      initialSequence: 0,
      focus: {
        requestedSequence: focus.sequence,
        resolvedSequence: 0,
        label: "Requested sequence unavailable; showing Match start.",
        fallback: "match_start",
      },
    }
  }
  const matching = timeline.find((entry) => {
    if (!entryMatchesMoment(entry, focus.moment)) return false
    if (focus.moment === "NO_ADVANCE_CLEANUP") {
      return JSON.stringify(entry.payload).includes("NO_ADVANCE")
    }
    if (focus.moment === "LATE_CYCLE_STABILIZATION") {
      return (
        entry.cycle !== undefined &&
        entry.cycle >= 10 &&
        entry.sequence >= latestTimelineSequence(timeline) - 12
      )
    }
    return true
  })
  if (matching) {
    return {
      initialSequence: matching.sequence,
      focus: {
        requestedMoment: focus.moment,
        requestedSequence: focus.sequence,
        resolvedSequence: matching.sequence,
        label: `Focused ${focus.moment ?? "moment"}`,
        fallback: focus.sequence === undefined ? "none" : "moment_not_found",
      },
    }
  }
  return {
    initialSequence: 0,
    focus: {
      requestedMoment: focus.moment,
      requestedSequence: focus.sequence,
      resolvedSequence: 0,
      label: "Requested moment unavailable; showing Match start.",
      fallback: "match_start",
    },
  }
}

const projectionFailure = (
  matchId: ReplayMetadataDto["matchId"],
  message: string,
  source: "projection" | "validation" = "projection",
): ReplayPageData => ({
  status: "unavailable",
  matchId,
  reason: "invalid-chronicle",
  message:
    source === "validation"
      ? "Replay unavailable: the public Chronicle could not be validated for safe playback."
      : "Replay unavailable: public replay evidence could not be projected for safe playback.",
  evidenceRows: [
    { label: "reason", value: "invalid Chronicle" },
    { label: "source", value: source },
    {
      label: "privacy",
      value:
        "Validation details are withheld from public replay output to avoid exposing private or internal data.",
    },
    {
      label: "check",
      value:
        source === "validation"
          ? "public Chronicle validation failed"
          : "public replay projection failed",
    },
  ],
})

export interface BuildReadyReplayFromChronicleInput {
  chronicle: Chronicle
  metadata: ReplayMetadataDto
  options?: GetMatchReplayOptions | undefined
}

export interface BuildReadyReplayFromPublicEvidenceInput {
  projection: ChronicleProjection
  metadata: ReplayMetadataDto
  contract?: ReplayReadyDto["contract"] | undefined
  options?: GetMatchReplayOptions | undefined
}

export const trustedOwnerReplayOptions = (
  metadata: ReplayMetadataDto,
  options: GetMatchReplayOptions = {},
  authorizedRequestedOwners: readonly string[] = [],
): GetMatchReplayOptions => {
  if (options.allowOwnerDebug !== true) {
    return options
  }

  if (
    options.mode === "owner" &&
    options.ownerPlayerId &&
    authorizedRequestedOwners.includes(options.ownerPlayerId) &&
    (options.ownerPlayerId === metadata.bottomPlayerId ||
      options.ownerPlayerId === metadata.topPlayerId)
  ) {
    return options
  }

  const requestedOwner = options.requestedOwnerPlayerId
  if (
    requestedOwner &&
    authorizedRequestedOwners.includes(requestedOwner) &&
    (requestedOwner === metadata.bottomPlayerId ||
      requestedOwner === metadata.topPlayerId)
  ) {
    return {
      ...options,
      mode: "owner",
      ownerPlayerId: requestedOwner,
    }
  }

  return {
    ...options,
    mode: "public",
    ownerPlayerId: undefined,
  }
}

export const buildReadyReplayFromChronicle = ({
  chronicle,
  metadata,
  options = {},
}: BuildReadyReplayFromChronicleInput): ReplayPageData => {
  const mode: ReplayViewMode =
    options.allowOwnerDebug === true &&
    options.mode === "owner" &&
    options.ownerPlayerId
      ? "owner"
      : "public"
  const replayResult = createReplay(chronicle)

  if (!replayResult.ok) {
    const firstError = replayResult.errors[0]
    return projectionFailure(
      metadata.matchId,
      firstError === undefined
        ? "Chronicle could not be replayed."
        : `${firstError.code}: ${firstError.message}`,
      "validation",
    )
  }

  try {
    const projection =
      mode === "owner"
        ? projectOwnerChronicle(chronicle, options.ownerPlayerId!)
        : projectPublicChronicle(chronicle)
    const states = [...replayResult.replay.iterateReplay()].map((entry) => ({
      sequence: entry.sequence,
      board: entry.state.board,
      ...(entry.state.outcome === undefined
        ? {}
        : { outcome: entry.state.outcome }),
    }))
    const boardRealismError = replayBoardRealismError(
      states,
      metadata.arenaVariantId,
    )
    if (boardRealismError) {
      return projectionFailure(
        metadata.matchId,
        boardRealismError,
        "validation",
      )
    }
    const ownerDebug =
      mode === "owner" && options.ownerPlayerId
        ? {
            soldierInactivityExplanations: buildSoldierInactivityExplanations({
              chronicle,
              ownerPlayerId: options.ownerPlayerId,
            }),
          }
        : undefined

    const timeline = buildTimeline(projection.events, chronicle.events)
    const focus = resolveReplayFocus(timeline, options.focus)

    return {
      status: "ready",
      mode,
      metadata,
      projection,
      timeline,
      states,
      initialSequence: focus.initialSequence,
      ...(focus.focus === undefined ? {} : { focus: focus.focus }),
      ...(mode === "owner" && options.ownerPlayerId
        ? { ownerPlayerId: options.ownerPlayerId }
        : {}),
      ...(ownerDebug === undefined ? {} : { ownerDebug }),
    } satisfies ReplayReadyDto
  } catch (error) {
    return projectionFailure(
      metadata.matchId,
      error instanceof Error ? error.message : "Chronicle projection failed.",
    )
  }
}

export const buildReadyReplayFromStoredChronicle = (
  stored: StoredChronicle,
  options: GetMatchReplayOptions,
  authorizedRequestedOwners: readonly string[] = [],
): ReplayPageData => {
  const metadata = {
    matchId: stored.metadata.matchId,
    chronicleId: stored.metadata.id,
    hash: stored.metadata.hash,
    schemaVersion: stored.metadata.schemaVersion,
    eventCount: stored.metadata.eventCount,
    snapshotCount: stored.metadata.snapshotCount,
    outcome: stored.metadata.outcome,
    bottomPlayerId: stored.metadata.bottomPlayerId,
    topPlayerId: stored.metadata.topPlayerId,
    arenaVariantId: stored.metadata.arenaVariantId,
  }

  return buildReadyReplayFromChronicle({
    chronicle: stored.artifact,
    metadata,
    options: trustedOwnerReplayOptions(
      metadata,
      options,
      authorizedRequestedOwners,
    ),
  })
}

export const buildReadyReplayFromPublicEvidence = ({
  projection,
  metadata,
  contract,
  options = {},
}: BuildReadyReplayFromPublicEvidenceInput): ReplayPageData => {
  try {
    const states = projection.snapshots.map((snapshot) => ({
      sequence: snapshot.sequence,
      board: snapshot.board,
      ...(snapshot.outcome === undefined ? {} : { outcome: snapshot.outcome }),
    }))
    const boardRealismError = replayBoardRealismError(
      states,
      metadata.arenaVariantId,
    )
    if (boardRealismError) {
      return projectionFailure(
        metadata.matchId,
        boardRealismError,
        "validation",
      )
    }
    const timeline = projection.events.map((event) => ({
      sequence: event.sequence,
      type: event.type,
      round: event.context.roundNumber,
      activation: event.context.activationIndex,
      cycle: event.context.cycleIndex,
      label: eventLabel(event),
      privacy: "public" as const,
      context: event.context,
      payload: event.payload,
    }))
    const focus = resolveReplayFocus(timeline, options.focus)
    const clientContract = contract
      ? {
          contractVersion: contract.contractVersion,
          kind: contract.kind,
          matchId: contract.matchId,
          lifecycle: contract.lifecycle,
        }
      : undefined
    return {
      status: "ready",
      mode: "public",
      metadata,
      ...(clientContract === undefined ? {} : { contract: clientContract }),
      projection,
      timeline,
      states,
      initialSequence: focus.initialSequence,
      ...(focus.focus === undefined ? {} : { focus: focus.focus }),
    } satisfies ReplayReadyDto
  } catch (error) {
    return projectionFailure(
      metadata.matchId,
      error instanceof Error
        ? error.message
        : "Public replay evidence projection failed.",
    )
  }
}

export { LOCAL_WORKSHOP_PLAYER_ID } from "../../lib/solo-seats.js"

// Owner inspection and public replay must agree on the arena and seats.
export function parsePracticeChronicle(matchId: string, data: unknown) {
  const artifact = ChronicleSchema.parse(data) as Chronicle
  const metadata = createChronicleMetadata(artifact)
  const index = parsePracticeSeriesMatchId(matchId)
  const slot =
    index === null ? parseDuelMatchId(matchId) : practiceSeriesSlot(index)
  if (!slot) {
    const seat = soloSeat(metadata)
    soloInitiative(seat.side, artifact.reproducibility.seed)
    if (seat.opponent === PERSONAL_OPPONENT) {
      const [bottom, top] = artifact.reproducibility.strategyRevisionIds
      if (!isLocalRevision(bottom) || !isLocalRevision(top))
        throw Error("Invalid personal opponent.")
      matchOrders(bottom, top)
    }
  }
  if (
    metadata.matchId !== matchId ||
    !["arena:smoke:v1", "arena:standard-cross:v1"].includes(
      metadata.arenaVariantId,
    ) ||
    (slot && artifact.reproducibility.seed !== slot.seed) ||
    (slot &&
      (metadata.bottomPlayerId !== slot.bottomPlayerId ||
        metadata.topPlayerId !== slot.topPlayerId))
  ) {
    throw new Error("Mismatched practice Chronicle.")
  }
  return { artifact, metadata }
}
