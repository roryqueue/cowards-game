import { localWorkshopEnabled } from "../../../../lib/workshop-read-service-adapter.js"
import {
  isLocalVisibility,
  isCallbackVersion,
  type CallbackVersion,
  isCoordinateMode,
  type CoordinateMode,
  type LocalVisibility,
} from "@cowards/spec/local-settings"
import { readWriteBody } from "../../../../lib/local-write.js"
import { Buffer } from "node:buffer"
import {
  allowLocalWorkshopWrite,
  workshopOwner,
  workshopSignInRequired,
  workshopRuntimeEndpoint,
} from "../../../../lib/local-workshop.js"
import {
  STRATEGY_SOURCE_BYTES,
  StrategyRevisionValidationReportSchema,
  getSupportedStrategyLanguageBySourceFormat,
} from "@cowards/spec"
import { workshopServer } from "../../../workshop/server.js"
import { isStorageUnavailableError } from "../../../workshop/server.js"
import type {
  WorkshopErrorResponse,
  WorkshopSubmitRequest,
} from "../../../workshop/types.js"

const runtimeServiceSubmitError = (
  sourceFormat: "typescript" | "python" | "rust" | "zig",
): string => {
  const label =
    getSupportedStrategyLanguageBySourceFormat(sourceFormat)?.label ??
    "Strategy"
  return `${label} submission could not reach runtime-service provider validation. The Strategy has not been judged invalid.`
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)

const runtimeServiceValidateStrategy = async (
  sourceFormat: "typescript" | "python" | "rust" | "zig",
  source: string,
  visibility?: LocalVisibility,
  structured = false,
  coordinateMode?: CoordinateMode,
  callbacks?: CallbackVersion,
): Promise<Partial<WorkshopSubmitRequest> | { error: string }> => {
  const endpoint = workshopRuntimeEndpoint()
  if (!endpoint) {
    return {
      error: runtimeServiceSubmitError(sourceFormat),
    }
  }
  const privateArtifactToken =
    process.env.COWARDS_RUNTIME_SERVICE_PRIVATE_ARTIFACT_TOKEN?.trim()
  if (!privateArtifactToken) {
    return {
      error: runtimeServiceSubmitError(sourceFormat),
    }
  }
  let response: globalThis.Response
  try {
    response = await fetch(`${endpoint}/validate-strategy`, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(45_000),
      headers: {
        "content-type": "application/json",
        "x-cowards-private-artifact-token": privateArtifactToken,
      },
      body: JSON.stringify({
        callbacks,
        coordinateMode,
        sourceFormat,
        source,
        includePrivateArtifact: true,
        ...(structured || (visibility && visibility !== "clear-v1")
          ? {
              visibility,
              orderContract: structured ? "structured-v1" : "json-v1",
            }
          : {}),
      }),
    })
  } catch {
    return { error: runtimeServiceSubmitError(sourceFormat) }
  }
  let result: Record<string, unknown>
  try {
    const parsed = await response.json()
    if (!isRecord(parsed)) {
      return {
        error:
          "Strategy submission could not complete because runtime-service returned an unsupported response.",
      }
    }
    result = parsed
  } catch {
    return {
      error:
        "Strategy submission could not complete because runtime-service returned an unsupported response.",
    }
  }
  const report = StrategyRevisionValidationReportSchema.safeParse(
    result.validation,
  )
  if (
    result.kind !== "strategyValidation" ||
    result.sourceFormat !== sourceFormat ||
    !report.success ||
    result.ok !== report.data.valid ||
    (!response.ok && report.data.valid) ||
    response.status >= 500
  )
    return { error: runtimeServiceSubmitError(sourceFormat) }
  if (!report.data.valid) return { validation: report.data }
  return {
    runtime: result.runtime as WorkshopSubmitRequest["runtime"],
    validation: report.data,
    engineCompatibility:
      result.engineCompatibility as WorkshopSubmitRequest["engineCompatibility"],
    metadata: result.metadata as WorkshopSubmitRequest["metadata"],
    runtimeServiceValidated: true,
  }
}

export async function GET(): Promise<Response> {
  const owner = await workshopOwner()
  if (!owner) return workshopSignInRequired()
  const data = await workshopServer.getInitialData(owner.id)
  return Response.json(
    { revisions: data.revisions },
    {
      headers: {
        "cache-control": "private, no-store",
        "x-workshop-account": owner.handle ?? "",
      },
    },
  )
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
  if (
    !isRecord(body) ||
    typeof body.source !== "string" ||
    body.source.length === 0
  ) {
    return Response.json(
      { error: "source is required" } satisfies WorkshopErrorResponse,
      { status: 400 },
    )
  }

  if (
    body.sourceFormat !== undefined &&
    body.sourceFormat !== "typescript" &&
    body.sourceFormat !== "python" &&
    body.sourceFormat !== "rust" &&
    body.sourceFormat !== "zig"
  ) {
    return Response.json(
      { error: "unsupported sourceFormat" } satisfies WorkshopErrorResponse,
      { status: 400 },
    )
  }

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
    (!isLocalVisibility(body.visibility) || !localWorkshopEnabled())
  )
    return Response.json({ error: "Unsupported visibility." }, { status: 400 })
  if (
    body.orderContract !== undefined &&
    body.orderContract !== "json-v1" &&
    !(body.orderContract === "structured-v1" && localWorkshopEnabled())
  )
    return Response.json(
      { error: "Unsupported order format." },
      { status: 400 },
    )
  const sourceFormat = body.sourceFormat ?? "typescript"
  if (Buffer.byteLength(body.source) > STRATEGY_SOURCE_BYTES)
    return Response.json(
      { error: "Strategy source exceeds 64 KiB." },
      { status: 413 },
    )
  const runtimeValidation = await runtimeServiceValidateStrategy(
    sourceFormat,
    body.source,
    body.visibility,
    body.orderContract === "structured-v1",
    body.coordinateMode,
    body.callbacks,
  )
  if ("error" in runtimeValidation) {
    return Response.json(
      { error: runtimeValidation.error } satisfies WorkshopErrorResponse,
      { status: 503 },
    )
  }

  let response: Awaited<ReturnType<typeof workshopServer.submitSource>>
  try {
    response = await workshopServer.submitSource(
      {
        source: body.source,
        sourceFormat,
        ...runtimeValidation,
        visibility: body.visibility,
        callbacks: body.callbacks,
        coordinateMode: body.coordinateMode,
        ...(body.orderContract === "structured-v1"
          ? { orderContract: body.orderContract }
          : {}),
        ...(typeof body.label === "string" ? { label: body.label } : {}),
        ...(typeof body.notes === "string" ? { notes: body.notes } : {}),
      } satisfies WorkshopSubmitRequest,
      owner.id,
    )
  } catch (error) {
    if (!isStorageUnavailableError(error)) {
      return Response.json(
        {
          error: "Strategy Revision could not be saved.",
        } satisfies WorkshopErrorResponse,
        { status: 500 },
      )
    }
    return Response.json(
      {
        error: "Storage is unavailable; start local services and retry.",
      } satisfies WorkshopErrorResponse,
      { status: 503 },
    )
  }

  return Response.json(response, { status: response.ok ? 201 : 422 })
}
