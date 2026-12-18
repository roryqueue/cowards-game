/** Loopback-only practice. No deployment authority, counted results or receipts. */
import { createServer, type ServerResponse } from "node:http"
import { Worker } from "node:worker_threads"
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { isDeepStrictEqual } from "node:util"
import {
  MATCH_KERNEL,
  playgroundInput,
  createStrategyInput,
  createSoldierBrainInput,
} from "@cowards/engine"
import type { LocalStrategyRuntime } from "@cowards/engine"
import { runUnrankedMatchV119 } from "@cowards/engine/unranked-match"
import {
  recordChronicleFromExecution,
  validateCandidateReplayV119,
  validateCandidateReplayReconstructionV119,
} from "@cowards/replay"
import { Buffer } from "node:buffer"
import { openPracticeContainer } from "@cowards/runtime-js/worker"
import {
  ARENA_CATALOG_VERSION_V1_37,
  CANONICAL_ARENA_CATALOG_V1_37,
  CANDIDATE_RUNTIME_V119_SEMANTIC_TUPLE_RECORD,
  RuntimeExecutionMatchInputSchema,
  StrategyRuntimeRequestEnvelopeSchema,
  AuthorRuntimeRequestSchema,
  CoveredAuthorRuntimeRequestSchema,
  revisionCallbacks,
  revisionVisibility,
  CoveredRuntimeRequestV1Schema,
  PlaygroundRequest,
  type PlaygroundReply,
  parseAuthorResult,
  type JsonValue,
  SoldierBrainResultSchema,
  type CallbackVersion,
  AuthorCommanderSchema,
  AuthorBrainSchema,
  CoveredAuthorBrainSchema,
  StrategyInputV119Schema,
  SoldierBrainInputV119Schema,
  CoveredSoldierBrainInputV1Schema,
  parseRetainedSelection,
  matchOrders,
  revisionOrders,
  isLocalVisibility,
  isCallbackVersion,
  isCoordinateMode,
  type CoordinateMode,
  localRevisionModifiers,
  type LocalOrderContract,
  type LocalVisibility,
  type StrategyRevision,
  type StrategyResult,
  createSetScenarioV137,
  parsePracticeSeriesMatchId,
  parseDuelMatchId,
  practiceSeriesSlot,
  soloPracticeCondition,
  soloInitiative,
  PERSONAL_OPPONENT,
  isLocalRevision,
} from "@cowards/spec"
import { privateArtifactRequestAuthorized, readBody } from "./server.js"

import {
  checkPracticeProvider,
  parsePracticeRevision,
  verifyPracticeRevision,
  validatePracticeSource,
} from "./local-provider.js"

import { timePractice } from "./local-timing.js"

const protocol = "local-workshop-v1"
const object = (input: unknown): Record<string, unknown> => {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new Error("Expected object")
  return input as Record<string, unknown>
}

// A practice request identifies one scheduled position. Never accept the
// caller's own initiative or candidate authority, even on the loopback route.
function practiceCondition(input: Record<string, unknown>) {
  if (typeof input.matchId !== "string")
    throw new Error("Practice request required")
  const duel = parseDuelMatchId(input.matchId)
  if (duel) {
    return {
      entrantA: { entrantKey: "duel:a", playerId: "player:duel:a" },
      entrantB: { entrantKey: "duel:b", playerId: "player:duel:b" },
      baseSeed: duel.seed,
      ordinal: duel.ordinal,
    }
  }
  const index = parsePracticeSeriesMatchId(input.matchId)
  if (index !== null) {
    const slot = practiceSeriesSlot(index)
    return {
      entrantA: {
        entrantKey: "practice:local",
        playerId: "player:workshop-local",
      },
      entrantB: {
        entrantKey: `practice:${slot.slug}`,
        playerId: `player:opponent:${slot.slug}`,
      },
      baseSeed: slot.seed,
      ordinal: slot.ordinal,
    }
  }
  const side = input.topPlayerId === "player:workshop-local" ? "top" : "bottom"
  const opponent = side === "top" ? input.bottomPlayerId : input.topPlayerId
  if (
    !/^match:match-set:workshop:practice:[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}:0$/.test(
      input.matchId,
    ) ||
    (opponent !== "player:opponent:cautious" &&
      opponent !== "player:opponent:reckless" &&
      opponent !== PERSONAL_OPPONENT)
  )
    throw new Error("Practice request required")
  if (
    opponent === PERSONAL_OPPONENT &&
    (!isLocalRevision(input.bottomStrategyRevisionId) ||
      !isLocalRevision(input.topStrategyRevisionId))
  )
    throw new Error("Invalid personal opponent")
  const condition = soloPracticeCondition(
    side,
    soloInitiative(side, input.seed),
  )
  return {
    entrantA: {
      entrantKey: side === "top" ? "practice:local" : "practice:bottom",
      playerId: "player:workshop-local",
    },
    entrantB: {
      entrantKey: side === "top" ? "practice:opponent" : "practice:top",
      playerId: opponent,
    },
    baseSeed: condition.seed,
    ordinal: condition.ordinal,
  }
}

export function admitPractice(raw: unknown) {
  const request = object(raw),
    input = object(request.match),
    strategies = object(request.strategies)
  if (
    request.contractVersion !== protocol ||
    typeof request.requestId !== "string" ||
    !request.requestId ||
    (input.topStrategyRevisionId === input.bottomStrategyRevisionId &&
      ((input.topPlayerId !== PERSONAL_OPPONENT &&
        input.bottomPlayerId !== PERSONAL_OPPONENT) ||
        !isDeepStrictEqual(strategies.bottom, strategies.top))) ||
    Object.keys(request).some(
      (key) =>
        !["contractVersion", "requestId", "match", "strategies"].includes(key),
    ) ||
    Object.keys(strategies).some((key) => !["bottom", "top"].includes(key)) ||
    "initialInitiativePlayerId" in input ||
    "candidateMatch" in input ||
    "maxPhases" in input
  )
    throw new Error("Practice request required")
  const geometry = object(input.arenaVariant)
  const arena = CANONICAL_ARENA_CATALOG_V1_37.arenas.find(
    (a) => a.id === geometry.id && a.status === "active" && a.schedulable,
  )
  if (
    !arena ||
    geometry.name !== arena.name ||
    !isDeepStrictEqual(
      geometry.atlasStarts,
      "atlasStarts" in arena ? arena.atlasStarts : undefined,
    ) ||
    !isDeepStrictEqual(geometry.initialBounds, arena.initialBounds) ||
    !isDeepStrictEqual(geometry.terrainStones, arena.terrainStones)
  )
    throw new Error("Arena mismatch")
  const { entrantA, entrantB, baseSeed, ordinal } = practiceCondition(input)
  const scenario = createSetScenarioV137({
    arenaCatalogVersion: ARENA_CATALOG_VERSION_V1_37,
    arenaSemanticGeometryHash: arena.semanticGeometryHash,
    entrantA,
    entrantB,
    baseSeed,
  })
  const condition = scenario.conditions[ordinal]!
  if (
    input.seed !== condition.baseSeed ||
    input.bottomPlayerId !== condition.bottomPlayerId ||
    input.topPlayerId !== condition.topPlayerId
  )
    throw new Error("Practice condition mismatch")
  const match = RuntimeExecutionMatchInputSchema.parse({
    ...input,
    initialInitiativePlayerId: condition.initialInitiativePlayerId,
    candidateMatch: {
      semanticAuthorityKey: "runtime-v1.19",
      matchId: input.matchId,
      seed: input.seed,
      arenaVariantId: arena.id,
      bottomStrategyRevisionId: input.bottomStrategyRevisionId,
      topStrategyRevisionId: input.topStrategyRevisionId,
      bottomPlayerId: condition.bottomPlayerId,
      topPlayerId: condition.topPlayerId,
      bottomEntrantKey: condition.bottomEntrantKey,
      topEntrantKey: condition.topEntrantKey,
      scenarioId: scenario.scenarioId,
      setPolicyVersion: scenario.setPolicyVersion,
      conditionId: condition.conditionId,
      conditionOrdinal: condition.ordinal,
      conditionSuffix: condition.suffix,
      requestIdentity: condition.requestIdentity,
      arenaCatalogVersion: scenario.arenaCatalogVersion,
      arenaSemanticGeometryHash: scenario.arenaSemanticGeometryHash,
      initialInitiativeEntrantKey: condition.initialInitiativeEntrantKey,
      initialInitiativePlayerId: condition.initialInitiativePlayerId,
    },
  })
  const orders = matchOrders(
    match.bottomStrategyRevisionId,
    match.topStrategyRevisionId,
  )
  if (
    parsePracticeSeriesMatchId(match.matchId) !== null &&
    (orders !== "json-v1" ||
      revisionVisibility(match.bottomStrategyRevisionId) !== "clear-v1")
  )
    throw new Error("Practice series require JSON and Clear.")
  return {
    requestId: request.requestId,
    match,
    bottom: parsePracticeRevision(
      strategies.bottom,
      match.bottomStrategyRevisionId,
    ),
    top: parsePracticeRevision(strategies.top, match.topStrategyRevisionId),
  }
}

type Practice = ReturnType<typeof admitPractice>
function practiceRuntime(
  revision: StrategyRevision,
  container: ReturnType<typeof openPracticeContainer>,
  openingIssue?: (path: string) => void,
  capture?: (value: unknown) => void,
): LocalStrategyRuntime {
  const { adapter } = container
  const { timeoutMs, stdoutBytes: outputByteLimit } = revision.runtime.limits
  const source =
    revision.runtime.language.id === "typescript"
      ? Buffer.from(
          revision.metadata.sourceArtifact!.bytesBase64!,
          "base64",
        ).toString("utf8")
      : revision.source
  const clear = revisionVisibility(revision.id) === "clear-v1"
  const author = revisionCallbacks(revision.id) === "author-v1"
  const brainSchema = author
    ? clear
      ? AuthorBrainSchema
      : CoveredAuthorBrainSchema
    : clear
      ? SoldierBrainInputV119Schema
      : CoveredSoldierBrainInputV1Schema
  const call = (
    methodName: "selectActivations" | "soldierBrain",
    input: unknown,
  ) => {
    if (revision.runtime.language.id === "typescript") {
      ;(author
        ? clear
          ? AuthorRuntimeRequestSchema
          : CoveredAuthorRuntimeRequestSchema
        : clear
          ? StrategyRuntimeRequestEnvelopeSchema
          : CoveredRuntimeRequestV1Schema
      ).parse({
        abiVersion: revision.runtime.abiVersion,
        runtime: revision.runtime,
        methodName,
        input,
        source: {
          hash: revision.sourceHash,
          bytes: revision.sourceBytes,
          entrypoint: revision.runtime.package.entrypoint,
          text: revision.source,
        },
      })
    } else {
      // Python and WASI use their own wrappers around the same observations.
      const schema =
        methodName === "selectActivations"
          ? author
            ? AuthorCommanderSchema
            : StrategyInputV119Schema
          : brainSchema
      schema.parse(input)
    }
    const result = adapter.execute({
      source,
      methodName,
      input,
      timeoutMs,
      outputByteLimit,
    })
    if (result.ok) capture?.(result.value)
    return result
  }
  const invalid = (issues: readonly { message: string }[]) => ({
    ok: false as const,
    violation: {
      type: issues.some((issue) => issue.message.includes("exceeds"))
        ? ("OVERSIZED_OUTPUT" as const)
        : ("INVALID_OUTPUT" as const),
      message: "Strategy output did not match the runtime ABI.",
    },
  })
  return {
    selectActivations(input) {
      const result = call("selectActivations", input)
      if (!result.ok) return result
      const parsed = parseRetainedSelection(
        result.value,
        input.activationCount,
        revisionOrders(revision.id),
        input.board.bounds,
      )
      if (!parsed.success && openingIssue) {
        const issue = parsed.error.issues[0]
        openingIssue(issue?.path.join(".") || "selection")
      }
      return parsed.success
        ? { ok: true, value: parsed.data as StrategyResult }
        : invalid(parsed.error.issues)
    },
    runSoldierBrain(input) {
      const result = call("soldierBrain", input)
      if (!result.ok) return result
      const parsed = author
        ? parseAuthorResult(
            result.value,
            (input as unknown as { activationMemory: JsonValue })
              .activationMemory,
          )
        : SoldierBrainResultSchema.safeParse(result.value)
      return parsed.success
        ? { ok: true, value: parsed.data }
        : invalid(parsed.error.issues)
    },
  }
}

// Deliberately bypass checkOpening. It can call both entrypoints.
export function evaluatePlayground(body: unknown): PlaygroundReply {
  const parsed = PlaygroundRequest.safeParse(body)
  if (!parsed.success || !parsed.data.draft)
    return {
      status: "invalid_setup",
      message: "Check the position, callback and source (up to 64 KiB).",
    }
  const { setup, draft, preview } = parsed.data
  let observation
  try {
    observation = playgroundInput(setup, draft)
  } catch (error) {
    return {
      status: "invalid_setup",
      message:
        error instanceof Error && error.name === "Error"
          ? error.message
          : "Check objective, memory limits and synthetic cells.",
    }
  }
  const details = {
    input: { ...observation.input },
    synthetic: observation.synthetic,
  }
  if (preview) return { ...details, status: "preview" }
  try {
    const checked = checkPracticeProvider(draft.sourceFormat, draft.source)
    if (!checked.ok)
      return {
        ...details,
        status: "strategy_violation",
        message:
          checked.validation.errors[0]?.message ?? "Compilation rejected.",
      }
    const revision = {
      ...checked.revision,
      id:
        "practice:" +
        localRevisionModifiers(
          draft.orderContract,
          draft.visibility,
          draft.coordinateMode,
          draft.callbacks,
        ) +
        "playground",
    }
    const container = openPracticeContainer(revision)
    try {
      let raw: unknown
      const runtime = practiceRuntime(
        revision,
        container,
        undefined,
        (value) => {
          raw = value
        },
      )
      const result =
        observation.method === "selectActivations"
          ? runtime.selectActivations(observation.input)
          : runtime.runSoldierBrain(observation.input)
      const report = { ...details, raw }
      if (!result.ok) {
        if ("systemFailure" in result)
          return { ...details, status: "system_failure" }
        return {
          ...report,
          status:
            result.violation.type === "TIMEOUT"
              ? "timeout"
              : "strategy_violation",
          message: result.violation.type,
        }
      }
      if (
        "activationOrders" in result.value &&
        observation.method === "selectActivations"
      ) {
        const available = new Set(
          observation.input.mySoldiers
            .filter((s) => s.status === "ACTIVE")
            .map((s) => s.id),
        )
        if (
          result.value.activationOrders.some(
            (o) => !available.delete(o.soldierId),
          )
        )
          return {
            ...report,
            status: "strategy_violation",
            message:
              "Each retained order must name a different ACTIVE Soldier on your team.",
          }
      }
      return { ...report, status: "valid" }
    } finally {
      container.close()
    }
  } catch {
    return { ...details, status: "system_failure" }
  }
}

// Validation can check one real selection without creating a Match. Return
// field paths only. A compiler or container failure supplies no verdict.
export function checkStructuredOpening(checked: StrategyRevision) {
  return checkOpening(checked, "structured-v1", "clear-v1")
}
export function checkOpening(
  checked: StrategyRevision,
  orders: LocalOrderContract,
  visibility: LocalVisibility,
  coordinateMode: CoordinateMode = "global-v1",
  callbacks: CallbackVersion = "classic",
) {
  const prefix =
    "practice:" +
    localRevisionModifiers(orders, visibility, coordinateMode, callbacks)
  const revision = { ...checked, id: prefix + "blue" }
  const arenaVariant = CANONICAL_ARENA_CATALOG_V1_37.arenas.find(
    (a) => a.id === "arena:smoke:v1",
  )!
  const { state } = MATCH_KERNEL.createMachineV119({
    matchId: "match:practice:opening",
    seed: "seed:smoke:001:practice",
    arenaVariant,
    bottomPlayerId: "player:workshop-local",
    topPlayerId: "player:opponent:reckless",
    bottomStrategyRevisionId: revision.id,
    topStrategyRevisionId: prefix + "orange",
    initialInitiativePlayerId: "player:workshop-local",
  })
  const input = createStrategyInput(
    state,
    state.players[0].id,
    "strategy-runtime-abi-v1.19",
    true,
  )
  const container = openPracticeContainer(revision)
  try {
    let path = ""
    const runtime = practiceRuntime(revision, container, (p) => {
      path = p
    })
    const result = runtime.selectActivations(input)
    if (!result.ok) {
      if ("systemFailure" in result)
        throw new Error("Opening check unavailable")
      if (path && orders === "structured-v1")
        return `Smoke opening rejected at ${path}. Use soldierId and omit objective or give exactly targetX and targetY (integers 0–11) and signal (integer 0–15). Check for extra fields and return strategyMemory.`
      return "Smoke opening selection failed (" + result.violation.type + ")."
    }
    // Smoke starts with a one-Soldier quota and the entire roster ACTIVE.
    // An empty list still calls the first Soldier's brain without an objective.
    const first = result.value.activationOrders[0] ?? {
      soldierId: input.mySoldiers[0]!.id,
      objective: undefined,
    }
    if (
      !input.mySoldiers.some(
        (s) => s.id === first.soldierId && s.status === "ACTIVE",
      )
    )
      return "Smoke opening rejected at soldierId. Choose one of your ACTIVE Soldiers."
    if (
      callbacks === "author-v1" ||
      visibility !== "clear-v1" ||
      coordinateMode === "relative-v1"
    ) {
      const brain = runtime.runSoldierBrain(
        createSoldierBrainInput(
          state,
          first.soldierId,
          0,
          first.objective,
          false,
          "strategy-runtime-abi-v1.19",
          visibility,
          true,
        ),
      )
      if (!brain.ok) {
        if ("systemFailure" in brain)
          throw new Error("Opening check unavailable")
        return (
          "Smoke opening SoldierBrain failed (" +
          brain.violation.type +
          "). Check how you handle UNKNOWN cells."
        )
      }
    }
    return undefined
  } finally {
    container.close()
  }
}

// Verify on the service side of the worker boundary. Submission and Match
// admission share the same bounded compiler cache. Only checked copies cross
// into the runner, never the caller's artifacts or a live guest.
export function verifyPractice(admitted: Practice) {
  return timePractice("providers", () => ({
    requestId: admitted.requestId,
    match: admitted.match,
    checked: {
      bottom: verifyPracticeRevision(admitted.bottom),
      top: verifyPracticeRevision(admitted.top),
    },
  }))
}

type VerifiedPractice = ReturnType<typeof verifyPractice>

function runPractice(request: VerifiedPractice) {
  const bottom = timePractice("open", () =>
    openPracticeContainer(request.checked.bottom),
  )
  try {
    const top = timePractice("open", () =>
      openPracticeContainer(request.checked.top),
    )
    try {
      const runtimeFor = (
        playerId: string | undefined,
      ): LocalStrategyRuntime => {
        if (playerId === request.match.bottomPlayerId) return bottomRuntime
        if (playerId === request.match.topPlayerId) return topRuntime
        throw new Error("Unknown entrant")
      }
      const bottomRuntime = practiceRuntime(request.checked.bottom, bottom)
      const topRuntime = practiceRuntime(request.checked.top, top)
      return timePractice("match", () =>
        runUnrankedMatchV119({
          ...request.match,
          recordPracticeSelection: true,
          initialInitiativePlayerId: request.match.initialInitiativePlayerId!,
          runtime: {
            selectActivations: (input) =>
              runtimeFor(input.mySoldiers[0]?.ownerPlayerId).selectActivations(
                input,
              ),
            runSoldierBrain: (input) =>
              runtimeFor(input.self.ownerPlayerId).runSoldierBrain(input),
          },
        }),
      )
    } finally {
      timePractice("close", top.close)
    }
  } finally {
    timePractice("close", bottom.close)
  }
}

export function executePractice(request: VerifiedPractice) {
  const execution = runPractice(request)
  return timePractice("chronicle", () => verifyRecording(request, execution))
}

function verifyRecording(
  request: VerifiedPractice,
  execution: ReturnType<typeof runPractice>,
) {
  if (execution.kind !== "completed") throw new Error(execution.failure.code)
  const candidateMatch = request.match.candidateMatch!
  const authority = CANDIDATE_RUNTIME_V119_SEMANTIC_TUPLE_RECORD
  const recording = recordChronicleFromExecution({
    execution,
    metadata: {
      schemaVersion: "chronicle-v1.4",
      semanticTupleId: authority.tupleId,
      semanticTuple: authority.tuple,
    },
    candidateMatch,
  })
  if (!recording.ok) throw new Error(recording.failure.code)
  const { chronicle, finalState, boundaryAnchors, candidateReproducibility } =
    recording
  if (
    !candidateReproducibility ||
    !validateCandidateReplayV119({
      profile: "candidate-v1.19",
      compatibility: recording.semanticIdentity,
      chronicle,
      boundaryAnchors,
      execution,
      candidateReproducibility,
      persistedMatch: candidateMatch,
    }).ok ||
    !validateCandidateReplayReconstructionV119({
      chronicle,
      execution,
      boundaryAnchors,
      recordedTransitions: recording.recordedTransitions,
      transitionTraceRoot: recording.transitionTraceRoot,
      recordedFinalState: finalState,
      recordedOutcome: finalState.outcome,
      candidateMatch,
      candidateReproducibility,
    }).ok
  )
    throw new Error("Replay integrity failed")
  return {
    ok: true,
    requestId: request.requestId,
    chronicle,
    finalState,
    boundaryAnchors,
    candidateReproducibility,
  }
}

function send(res: ServerResponse, status: number, value: unknown) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  })
  res.end(JSON.stringify(value))
}

// A slot owns one trusted coordinator. Guest containers and all Match state
// are created inside each job and discarded before the coordinator replies.
function practiceSlot() {
  let runner: Worker | undefined
  const run = (request: VerifiedPractice) => {
    if (!runner) {
      const worker = new Worker(
        new URL("./local-runner.mjs", import.meta.url),
        {
          workerData: import.meta.url,
          execArgv: [],
          env: {
            PATH: process.env.PATH,
            HOME: process.env.HOME,
            COWARDS_LOCAL_TIMING: process.env.COWARDS_LOCAL_TIMING,
            COWARDS_LOCAL_WORKSHOP: "1",
          },
        },
      )
      worker.on("error", () => {
        // An unexpected exit fails the current job. Do not log private input.
        if (runner === worker) runner = undefined
      })
      worker.on("exit", () => {
        if (runner === worker) runner = undefined
      })
      runner = worker
    }
    const worker = runner
    return new Promise<unknown>((resolve, reject) => {
      function failed() {
        worker.off("message", received)
        reject(new Error("Practice runner stopped"))
      }
      function received(value: unknown) {
        worker.off("exit", failed)
        if (!value) reject(new Error("Practice execution failed"))
        else resolve(value)
      }
      worker.once("exit", failed)
      worker.once("message", received)
      worker.postMessage(request)
    })
  }
  return { run, close: () => void runner?.terminate() }
}

export function createPracticeServer() {
  const token =
    process.env.COWARDS_RUNTIME_SERVICE_PRIVATE_ARTIFACT_TOKEN?.trim() ?? ""
  if (
    process.env.COWARDS_LOCAL_WORKSHOP !== "1" ||
    process.env.NODE_ENV === "production" ||
    token.length < 32
  )
    throw new Error("Local Workshop configuration required")
  const capacity = process.env.COWARDS_LOCAL_MATCH_SLOTS || "1"
  if (capacity !== "1" && capacity !== "2")
    throw new Error("COWARDS_LOCAL_MATCH_SLOTS must be 1 or 2")
  const slots = Array.from({ length: Number(capacity) }, practiceSlot)
  const available = [...slots]
  const server = createServer(async (req, res) => {
    if (req.method === "GET" && req.url === "/health")
      return send(res, 200, { ok: true, service: protocol, counted: false })
    if (
      req.method !== "POST" ||
      ![
        "/local/execute-match",
        "/validate-strategy",
        "/local/playground",
      ].includes(req.url ?? "")
    )
      return send(res, 404, { ok: false })
    try {
      if (
        req.headers.origin ||
        req.headers["content-type"]?.split(";")[0] !== "application/json"
      )
        return send(res, 403, { ok: false })
      const authorized = privateArtifactRequestAuthorized(req, token)
      if (!authorized) return send(res, 403, { ok: false })
      const data = object(
        JSON.parse(
          await readBody(
            req,
            (req.url === "/local/execute-match" ? 14 : 1) * 1024 * 1024,
          ),
        ),
      )
      if (req.url === "/local/playground")
        return send(res, 200, evaluatePlayground(data))
      if (req.url === "/validate-strategy") {
        const callbacks =
          data.callbacks === undefined ? "classic" : data.callbacks
        const mode =
          data.coordinateMode === undefined ? "global-v1" : data.coordinateMode
        const visibility =
          data.visibility === undefined ? "clear-v1" : data.visibility
        const orders =
          data.orderContract === undefined ? "json-v1" : data.orderContract
        if (
          !isCallbackVersion(callbacks) ||
          !isCoordinateMode(mode) ||
          !isLocalVisibility(visibility) ||
          (orders !== "json-v1" && orders !== "structured-v1")
        )
          return send(res, 400, { ok: false })
        try {
          const result = timePractice("validate", () =>
            validatePracticeSource(
              data,
              callbacks === "author-v1" ||
                mode === "relative-v1" ||
                visibility !== "clear-v1" ||
                orders === "structured-v1"
                ? (checked) =>
                    checkOpening(checked, orders, visibility, mode, callbacks)
                : undefined,
            ),
          )
          return send(res, result.ok ? 200 : 422, result)
        } catch {
          return send(res, 503, {
            ok: false,
            error: "practice_provider_unavailable",
          })
        }
      }
      if (!available.length)
        return send(res, 503, { ok: false, error: "practice_busy" })
      const request = admitPractice(data)
      const slot = available.pop()!
      try {
        return send(res, 200, await slot.run(verifyPractice(request)))
      } catch {
        return send(res, 500, { ok: false, error: "practice_execution_failed" })
      } finally {
        available.push(slot)
      }
    } catch {
      return send(res, 400, { ok: false, error: "invalid_practice_request" })
    }
  })
  server.once("close", () => slots.forEach((slot) => slot.close()))
  return server
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const server = createPracticeServer()
  server.listen(Number(process.env.RUNTIME_SERVICE_PORT ?? 3107), "127.0.0.1")
}
