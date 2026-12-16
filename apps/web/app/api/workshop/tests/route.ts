import { spriteIdSchema } from "@cowards/spec/local-sprites"
import { readWriteBody } from "../../../../lib/local-write.js"
import { practiceRematchOffset, isLocalRevision } from "@cowards/spec"
import {
  allowLocalWorkshopWrite,
  readRecentSolo,
  workshopOwner,
  workshopSignInRequired,
} from "../../../../lib/local-workshop.js"
import { localWorkshopEnabled } from "../../../../lib/workshop-read-service-adapter.js"
import { workshopServer } from "../../../workshop/server.js"
import type {
  WorkshopErrorResponse,
  WorkshopLaunchTestRequest,
} from "../../../workshop/types.js"

const isWorkshopInputError = (error: unknown): error is Error =>
  error instanceof Error && error.name === "WorkshopInputError"

const readLaunchRequest = (
  body: Record<string, unknown>,
): WorkshopLaunchTestRequest | WorkshopErrorResponse => {
  if (!body || typeof body !== "object")
    return { error: "Expected a launch request." }
  if (
    body.practiceSeries !== undefined &&
    (body.practiceSeries !== true || !localWorkshopEnabled())
  ) {
    return { error: "Practice series require the local Workshop." }
  }
  if (
    body.rematchOpponent !== undefined &&
    (body.practiceSeries !== true ||
      typeof body.rematchOpponent !== "string" ||
      practiceRematchOffset(body.rematchOpponent) === null)
  ) {
    return { error: "Choose a practice opponent for the rematch." }
  }
  if (
    typeof body.revisionId !== "string" ||
    typeof body.opponentId !== "string" ||
    typeof body.presetId !== "string"
  ) {
    return { error: "revisionId, opponentId, and presetId are required" }
  }

  if (
    body.opponentId !== "opponent:cautious" &&
    body.opponentId !== "opponent:reckless" &&
    (!localWorkshopEnabled() ||
      body.practiceSeries ||
      !isLocalRevision(body.opponentId))
  )
    return {
      error: "Choose a preset or one of your own revisions for solo practice.",
    }
  const side = body.startingSide
  if (
    side !== undefined &&
    (!localWorkshopEnabled() ||
      body.practiceSeries ||
      (side !== "bottom" && side !== "top"))
  )
    return { error: "Choose bottom or top for a single practice Match." }
  const initiative = body.initialInitiative
  if (
    initiative !== undefined &&
    (!localWorkshopEnabled() ||
      body.practiceSeries ||
      (initiative !== "first" && initiative !== "second"))
  )
    return { error: "Choose first or second for a single practice Match." }
  const sprite = spriteIdSchema.optional().safeParse(body.spriteId)
  if (!sprite.success || (sprite.data && !localWorkshopEnabled()))
    return { error: "Choose a local team sprite." }
  return {
    ...(initiative !== undefined ? { initialInitiative: initiative } : {}),
    ...(side !== undefined ? { startingSide: side } : {}),
    ...(sprite.data ? { spriteId: sprite.data } : {}),
    ...(body.practiceSeries === true ? { practiceSeries: true } : {}),
    ...(body.rematchOpponent ? { rematchOpponent: body.rematchOpponent } : {}),
    revisionId: body.revisionId,
    opponentId: body.opponentId,
    presetId: body.presetId as WorkshopLaunchTestRequest["presetId"],
  }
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
  const input = await readWriteBody(request, "match", owner.id)
  if (input instanceof Response) return input
  const body = readLaunchRequest(input)
  if ("error" in body) {
    return Response.json(body, { status: 400 })
  }

  try {
    return Response.json(await workshopServer.launchTest(body, owner.id), {
      status: 201,
    })
  } catch (error) {
    if (isWorkshopInputError(error)) {
      return Response.json(
        { error: error.message } satisfies WorkshopErrorResponse,
        { status: 400 },
      )
    }
    return Response.json(
      {
        error: "Storage is unavailable; start local services and retry.",
      } satisfies WorkshopErrorResponse,
      { status: 503 },
    )
  }
}

export async function GET() {
  if (!localWorkshopEnabled()) return new Response(null, { status: 404 })
  if (!(await workshopOwner())?.handle) return workshopSignInRequired()
  return Response.json(
    { runs: await readRecentSolo() },
    { headers: { "cache-control": "private, no-store" } },
  )
}
