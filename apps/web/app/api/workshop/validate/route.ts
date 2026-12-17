import {
  isLocalVisibility,
  isCallbackVersion,
  type CallbackVersion,
  isCoordinateMode,
  type CoordinateMode,
  type LocalVisibility,
} from "@cowards/spec/local-settings"
import { readWriteBody } from "../../../../lib/local-write.js"
import {
  allowLocalWorkshopWrite,
  workshopOwner,
  workshopSignInRequired,
  workshopRuntimeEndpoint,
} from "../../../../lib/local-workshop.js"
import { Buffer } from "node:buffer"
import { createHash } from "node:crypto"
import {
  WORKSHOP_CHECKER_VALIDATION_POLICY,
  StrategyRevisionValidationReportSchema,
  STRATEGY_SOURCE_BYTES,
  createWorkshopCheckerResponse,
  createWorkshopCheckerUnavailableResponse,
  getSupportedStrategyLanguageBySourceFormat,
  isWorkshopCheckerSourceFormat,
  type StrategyRevisionMetadata,
  type StrategyRevisionValidationReport,
  type WorkshopCheckerResponse,
  type WorkshopCheckerSourceFormat,
} from "@cowards/spec"
import type { WorkshopErrorResponse } from "../../../workshop/types.js"

interface RuntimeServiceValidationResponse {
  ok?: unknown
  kind?: unknown
  sourceFormat?: unknown
  provider?: {
    id?: string | undefined
    contractVersion?: string | undefined
    runtimeAbiVersion?: string | undefined
    abiPosture?: string | undefined
  } | null
  validation?: unknown
  metadata?: unknown
  error?: unknown
}

interface WorkshopValidateResponse {
  checker: WorkshopCheckerResponse
  validation: StrategyRevisionValidationReport
}

const CHECKER_CACHE_TTL_MS = 15_000
const checkerCache = new Map<
  string,
  { expiresAt: number; response: WorkshopValidateResponse }
>()
const inFlightChecks = new Map<string, Promise<WorkshopValidateResponse>>()

const hashSource = (source: string): string =>
  createHash("sha256").update(source).digest("hex")

const sourceBytes = (source: string): number => Buffer.byteLength(source)

const checkerCacheKey = (
  sourceFormat: WorkshopCheckerSourceFormat,
  source: string,
): string => {
  const language =
    getSupportedStrategyLanguageBySourceFormat(sourceFormat) ?? null
  return [
    "workshop-checker-v1.34",
    sourceFormat,
    language?.providerId ?? sourceFormat,
    hashSource(source),
    String(sourceBytes(source)),
    language?.providerId ?? sourceFormat,
    WORKSHOP_CHECKER_VALIDATION_POLICY,
  ].join(":")
}

const publicReasonFor = (
  sourceFormat: WorkshopCheckerSourceFormat,
  status: "runtime_service_unavailable" | "system_unavailable",
): string => {
  const label =
    getSupportedStrategyLanguageBySourceFormat(sourceFormat)?.label ??
    sourceFormat
  if (status === "runtime_service_unavailable") {
    return `${label} checker could not reach runtime-service. The Strategy has not been judged invalid.`
  }
  return `${label} checker could not complete because runtime-service returned an unsupported response.`
}

const unavailableResponse = (
  sourceFormat: WorkshopCheckerSourceFormat,
  source: string,
  status: "runtime_service_unavailable" | "system_unavailable",
  reason = publicReasonFor(sourceFormat, status),
): WorkshopValidateResponse => {
  const checker = createWorkshopCheckerUnavailableResponse({
    sourceFormat,
    sourceHash: hashSource(source),
    sourceBytes: sourceBytes(source),
    status,
    reason,
  })
  return {
    checker,
    validation: {
      valid: false,
      errors: checker.diagnostics.map((diagnostic) => ({
        code:
          status === "runtime_service_unavailable"
            ? "TRANSPILE_FAILED"
            : "ENGINE_INCOMPATIBLE",
        severity: "error",
        message: diagnostic.message,
        constraint: diagnostic.constraint ?? undefined,
        remediation: diagnostic.remediation ?? undefined,
        reference: diagnostic.reference ?? undefined,
      })),
      warnings: [],
      sourceBytes: checker.source.bytes,
      forbiddenPatterns: [],
      sourceHash: checker.source.hash,
      runtimeVersion: "runtime-service-unavailable",
      engineCompatibility: {
        spec: "cowards-rules-v1.4",
        engine: "engine-v1",
      },
    },
  }
}

const normalizeRuntimeServiceResponse = (
  sourceFormat: WorkshopCheckerSourceFormat,
  source: string,
  result: RuntimeServiceValidationResponse,
): WorkshopValidateResponse => {
  if (
    result.kind !== "strategyValidation" ||
    result.sourceFormat !== sourceFormat
  ) {
    return unavailableResponse(sourceFormat, source, "system_unavailable")
  }
  const report = StrategyRevisionValidationReportSchema.safeParse(
    result.validation,
  )
  if (!report.success || result.ok !== report.data.valid) {
    return unavailableResponse(sourceFormat, source, "system_unavailable")
  }
  if (
    report.data.sourceHash !== hashSource(source) ||
    report.data.sourceBytes !== sourceBytes(source)
  ) {
    return unavailableResponse(sourceFormat, source, "system_unavailable")
  }
  const checker = createWorkshopCheckerResponse({
    sourceFormat,
    validation: report.data,
    metadata:
      result.metadata && typeof result.metadata === "object"
        ? (result.metadata as StrategyRevisionMetadata)
        : null,
    provider: result.provider ?? null,
    runtimeServiceAvailability: "available",
  })
  return {
    checker,
    validation: report.data,
  }
}

const runtimeServiceValidateStrategy = async (
  sourceFormat: WorkshopCheckerSourceFormat,
  source: string,
  structured = false,
  visibility?: LocalVisibility,
  coordinateMode?: CoordinateMode,
  callbacks?: CallbackVersion,
): Promise<WorkshopValidateResponse> => {
  const endpoint = workshopRuntimeEndpoint()
  if (!endpoint) {
    return unavailableResponse(
      sourceFormat,
      source,
      "runtime_service_unavailable",
    )
  }
  let response: globalThis.Response
  try {
    response = await fetch(`${endpoint}/validate-strategy`, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(45_000),
      headers: {
        "content-type": "application/json",
        ...(process.env.COWARDS_LOCAL_WORKSHOP === "1"
          ? {
              "x-cowards-private-artifact-token":
                process.env.COWARDS_RUNTIME_SERVICE_PRIVATE_ARTIFACT_TOKEN ??
                "",
            }
          : {}),
      },
      body: JSON.stringify({
        callbacks,
        coordinateMode,
        sourceFormat,
        source,
        ...(structured ? { orderContract: "structured-v1" } : {}),
        visibility,
      }),
    })
  } catch {
    return unavailableResponse(
      sourceFormat,
      source,
      "runtime_service_unavailable",
    )
  }
  let result: RuntimeServiceValidationResponse
  try {
    result = (await response.json()) as RuntimeServiceValidationResponse
  } catch {
    return unavailableResponse(sourceFormat, source, "system_unavailable")
  }
  if (!result || response.status >= 500 || (!response.ok && result.ok === true))
    return unavailableResponse(sourceFormat, source, "system_unavailable")
  return normalizeRuntimeServiceResponse(sourceFormat, source, result)
}

const validateWithCache = (
  sourceFormat: WorkshopCheckerSourceFormat,
  source: string,
): Promise<WorkshopValidateResponse> => {
  const key = checkerCacheKey(sourceFormat, source)
  const now = Date.now()
  const cached = checkerCache.get(key)
  if (cached && cached.expiresAt > now) {
    return Promise.resolve(cached.response)
  }
  const inFlight = inFlightChecks.get(key)
  if (inFlight) {
    return inFlight
  }
  const promise = runtimeServiceValidateStrategy(sourceFormat, source)
    .then((response) => {
      if (
        response.checker.status !== "ready" &&
        response.checker.status !== "invalid"
      )
        return response
      if (checkerCache.size >= 64)
        checkerCache.delete(checkerCache.keys().next().value!)
      checkerCache.set(key, {
        expiresAt: Date.now() + CHECKER_CACHE_TTL_MS,
        response,
      })
      return response
    })
    .finally(() => {
      inFlightChecks.delete(key)
    })
  inFlightChecks.set(key, promise)
  return promise
}

export async function POST(request: Request): Promise<Response> {
  if (!allowLocalWorkshopWrite(request))
    return Response.json(
      { error: "Expected a local Workshop JSON request." },
      { status: 403 },
    )
  const owner = await workshopOwner()
  if (!owner) return workshopSignInRequired()
  const expected = request.headers.get("x-workshop-account")
  if (expected !== null && expected !== (owner.handle ?? ""))
    return workshopSignInRequired()
  const body = await readWriteBody(request, "compiler", owner.id)
  if (body instanceof Response) return body
  if (!body || typeof body.source !== "string") {
    return Response.json(
      { error: "source is required" } satisfies WorkshopErrorResponse,
      { status: 400 },
    )
  }

  if (
    body.sourceFormat !== undefined &&
    !isWorkshopCheckerSourceFormat(body.sourceFormat)
  ) {
    return Response.json(
      { error: "unsupported sourceFormat" } satisfies WorkshopErrorResponse,
      { status: 400 },
    )
  }

  const sourceFormat = body.sourceFormat ?? "typescript"
  if (sourceBytes(body.source) > STRATEGY_SOURCE_BYTES)
    return Response.json(
      { error: "Strategy source exceeds 64 KiB." },
      { status: 413 },
    )
  if (
    body.callbacks !== undefined &&
    (!isCallbackVersion(body.callbacks) ||
      process.env.COWARDS_LOCAL_WORKSHOP !== "1")
  )
    return Response.json(
      { error: "Unknown callback version." },
      { status: 400 },
    )
  if (
    body.coordinateMode !== undefined &&
    (!isCoordinateMode(body.coordinateMode) ||
      process.env.COWARDS_LOCAL_WORKSHOP !== "1")
  )
    return Response.json(
      { error: "Unsupported coordinate mode." },
      { status: 400 },
    )
  if (
    body.visibility !== undefined &&
    (!isLocalVisibility(body.visibility) ||
      !(process.env.COWARDS_LOCAL_WORKSHOP === "1"))
  )
    return Response.json({ error: "Unsupported visibility." }, { status: 400 })
  if (
    body.orderContract !== undefined &&
    body.orderContract !== "json-v1" &&
    !(
      body.orderContract === "structured-v1" &&
      process.env.COWARDS_LOCAL_WORKSHOP === "1"
    )
  )
    return Response.json(
      { error: "Unsupported order format." },
      { status: 400 },
    )
  const response =
    body.callbacks === "author-v1" ||
    body.coordinateMode === "relative-v1" ||
    body.orderContract === "structured-v1" ||
    (body.visibility && body.visibility !== "clear-v1")
      ? await runtimeServiceValidateStrategy(
          sourceFormat,
          body.source,
          body.orderContract === "structured-v1",
          body.visibility,
          body.coordinateMode,
          body.callbacks,
        )
      : await validateWithCache(sourceFormat, body.source)
  return Response.json(response)
}
