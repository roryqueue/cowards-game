/** Loopback-only practice. No deployment authority, counted results or receipts. */
import { createServer, type ServerResponse } from "node:http"
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { isDeepStrictEqual } from "node:util"
import { MATCH_KERNEL, type StrategyRuntime } from "@cowards/engine"
import {
  recordChronicleFromExecution,
  validateCandidateReplayV119,
  validateCandidateReplayReconstructionV119,
} from "@cowards/replay"
import { buildStrategyRevision } from "@cowards/runtime-js"
import {
  createSelectedCurrentRuntimeFromRevisionV119,
  openPracticeContainer,
} from "@cowards/runtime-js/worker"
import {
  ARENA_CATALOG_VERSION_V1_37,
  CANONICAL_ARENA_CATALOG_V1_37,
  CANDIDATE_RUNTIME_V119_SEMANTIC_TUPLE_RECORD,
  RuntimeExecutionMatchInputSchema,
  StrategyRevisionSchema,
  createSetScenarioV137,
} from "@cowards/spec"
import {
  privateArtifactRequestAuthorized,
  readBody,
  validateStrategyRequest,
} from "./server.js"

const protocol = "local-workshop-v1"
const object = (input: unknown): Record<string, unknown> => {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new Error("Expected object")
  return input as Record<string, unknown>
}

function revision(raw: unknown, expectedId: string) {
  const submitted = StrategyRevisionSchema.parse(raw)
  // Compile the submitted source again. Never let callers substitute executable
  // bytes, increase limits or select the host adapter via revision metadata.
  const checked = buildStrategyRevision({ source: submitted.source })
  if (
    submitted.id !== expectedId ||
    !checked.validation.valid ||
    !submitted.validation.valid ||
    submitted.sourceHash !== checked.sourceHash ||
    submitted.sourceBytes !== checked.sourceBytes ||
    submitted.validation.sourceHash !== checked.sourceHash ||
    submitted.validation.sourceBytes !== checked.sourceBytes ||
    !isDeepStrictEqual(submitted.runtime, checked.runtime) ||
    !isDeepStrictEqual(
      submitted.engineCompatibility,
      checked.engineCompatibility,
    ) ||
    !isDeepStrictEqual(
      submitted.metadata.sourceArtifact,
      checked.metadata.sourceArtifact,
    )
  )
    throw new Error("Revision mismatch")
  return { ...checked, id: submitted.id }
}

export function admitPractice(raw: unknown) {
  const request = object(raw),
    input = object(request.match),
    strategies = object(request.strategies)
  if (
    request.contractVersion !== protocol ||
    typeof request.requestId !== "string" ||
    !request.requestId ||
    typeof input.matchId !== "string" ||
    !/^match:match-set:workshop:practice:[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}:0$/.test(
      input.matchId,
    ) ||
    input.bottomPlayerId !== "player:workshop-local" ||
    (input.topPlayerId !== "player:opponent:cautious" &&
      input.topPlayerId !== "player:opponent:reckless") ||
    // Legacy Chronicle readers derive initiative from the seed. Keep it
    // aligned with the first (bottom-first) v1.19 condition.
    input.seed !== "seed:smoke:001:practice" ||
    input.topStrategyRevisionId === input.bottomStrategyRevisionId ||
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
    arena.id !== "arena:smoke:v1" ||
    geometry.name !== arena.name ||
    !isDeepStrictEqual(geometry.initialBounds, arena.initialBounds) ||
    !isDeepStrictEqual(geometry.terrainStones, arena.terrainStones)
  )
    throw new Error("Arena mismatch")
  // A single, unscored practice Match always uses the first canonical condition.
  const scenario = createSetScenarioV137({
    arenaCatalogVersion: ARENA_CATALOG_VERSION_V1_37,
    arenaSemanticGeometryHash: arena.semanticGeometryHash,
    entrantA: { entrantKey: "practice:bottom", playerId: input.bottomPlayerId },
    entrantB: { entrantKey: "practice:top", playerId: input.topPlayerId },
    baseSeed: input.seed,
  })
  const condition = scenario.conditions[0]!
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
  return {
    requestId: request.requestId,
    match,
    bottom: revision(strategies.bottom, match.bottomStrategyRevisionId),
    top: revision(strategies.top, match.topStrategyRevisionId),
  }
}

type Practice = ReturnType<typeof admitPractice>
function runPractice(request: Practice) {
  const bottom = openPracticeContainer()
  try {
    const top = openPracticeContainer()
    try {
      const runtimeFor = (playerId: string | undefined): StrategyRuntime => {
        if (playerId === request.match.bottomPlayerId) return bottomRuntime
        if (playerId === request.match.topPlayerId) return topRuntime
        throw new Error("Unknown entrant")
      }
      const bottomRuntime = createSelectedCurrentRuntimeFromRevisionV119(
        request.bottom,
        {
          adapter: bottom.adapter,
          timeoutMs: request.bottom.runtime.limits.timeoutMs,
        },
      )
      const topRuntime = createSelectedCurrentRuntimeFromRevisionV119(
        request.top,
        {
          adapter: top.adapter,
          timeoutMs: request.top.runtime.limits.timeoutMs,
        },
      )
      return MATCH_KERNEL.runMatchV119({
        ...request.match,
        initialInitiativePlayerId: request.match.initialInitiativePlayerId!,
        runtime: {
          selectActivations: (input) =>
            runtimeFor(input.mySoldiers[0]?.ownerPlayerId).selectActivations(
              input,
            ),
          runSoldierBrain: (input) =>
            runtimeFor(input.self.ownerPlayerId).runSoldierBrain(input),
        },
      })
    } finally {
      top.close()
    }
  } finally {
    bottom.close()
  }
}

export function executePractice(request: Practice) {
  const execution = runPractice(request)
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

export function createPracticeServer() {
  const token =
    process.env.COWARDS_RUNTIME_SERVICE_PRIVATE_ARTIFACT_TOKEN?.trim() ?? ""
  if (
    process.env.COWARDS_LOCAL_WORKSHOP !== "1" ||
    process.env.NODE_ENV === "production" ||
    token.length < 32 ||
    (process.env.COWARDS_PROVIDER_VALIDATION_SECRET?.trim().length ?? 0) < 32
  )
    throw new Error("Local Workshop configuration required")
  return createServer(async (req, res) => {
    if (req.method === "GET" && req.url === "/health")
      return send(res, 200, { ok: true, service: protocol, counted: false })
    if (
      req.method !== "POST" ||
      !["/local/execute-match", "/validate-strategy"].includes(req.url ?? "")
    )
      return send(res, 404, { ok: false })
    try {
      if (
        req.headers.origin ||
        req.headers["content-type"]?.split(";")[0] !== "application/json"
      )
        return send(res, 403, { ok: false })
      const authorized = privateArtifactRequestAuthorized(req, token)
      if (req.url === "/local/execute-match" && !authorized)
        return send(res, 403, { ok: false })
      const data = object(JSON.parse(await readBody(req, 1024 * 1024)))
      if (req.url === "/validate-strategy") {
        if (data.sourceFormat !== "typescript")
          return send(res, 422, { ok: false, kind: "strategyValidation" })
        if (data.includePrivateArtifact === true && !authorized)
          return send(res, 403, { ok: false })
        const result = validateStrategyRequest(data, {
          includePrivateArtifact: data.includePrivateArtifact === true,
        })
        if (!result.ok) return send(res, 422, result)
        return send(res, 200, {
          ...result,
          metadata: {
            ...result.metadata,
            tags: [
              "typescript",
              "artifact-proven",
              "local-practice",
              "provider",
            ],
          },
        })
      }
      const request = admitPractice(data)
      try {
        return send(res, 200, executePractice(request))
      } catch {
        return send(res, 500, { ok: false, error: "practice_execution_failed" })
      }
    } catch {
      return send(res, 400, { ok: false, error: "invalid_practice_request" })
    }
  })
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const server = createPracticeServer()
  server.listen(Number(process.env.RUNTIME_SERVICE_PORT ?? 3107), "127.0.0.1")
}
