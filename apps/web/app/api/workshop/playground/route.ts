import { PlaygroundRequest, PlaygroundResult } from "@cowards/spec"
import {
  allowLocalWorkshopWrite,
  workshopOwner,
  workshopRuntimeEndpoint,
  workshopSignInRequired,
} from "../../../../lib/local-workshop.js"
import {
  getAccountSessionId,
  requireSelectedGoBackendClient,
} from "../../../../lib/account-service-adapter.js"
import { localWorkshopEnabled } from "../../../../lib/workshop-read-service-adapter.js"
import { readWriteBody } from "../../../../lib/local-write.js"
import { settingsForRevision } from "../../../workshop/local-draft.js"

const reply = (value: unknown, status = 200) =>
  Response.json(value, {
    status,
    headers: { "cache-control": "private, no-store" },
  })

export async function POST(request: Request) {
  if (!localWorkshopEnabled()) return new Response(null, { status: 404 })
  if (!allowLocalWorkshopWrite(request))
    return reply({ error: "Expected a local JSON request." }, 403)
  const owner = await workshopOwner()
  if (
    !owner ||
    request.headers.get("x-workshop-account") !== (owner.handle ?? "")
  )
    return workshopSignInRequired()
  const preview = new URL(request.url).searchParams.get("preview") === "1"
  const body = await readWriteBody(
    request,
    preview ? "preview" : "compiler",
    owner.id,
  )
  if (body instanceof Response) return body
  try {
    const parsed = PlaygroundRequest.safeParse(body)
    if (!parsed.success || parsed.data.preview !== preview)
      return reply({
        status: "invalid_setup",
        message: "Choose one draft or revision and check the callback fields.",
      })
    const { setup, revisionId } = parsed.data
    let draft: unknown = parsed.data.draft
    if (revisionId) {
      if (!owner.handle) return workshopSignInRequired()
      const dto = await requireSelectedGoBackendClient(
        "account revisions",
      ).getStrategyRevisionSource(await getAccountSessionId(), revisionId)
      if (!dto) return reply({ error: "Revision unavailable." }, 404)
      draft = {
        ...settingsForRevision(revisionId),
        sourceFormat: revisionId.split(":")[2],
        source: dto.source,
      }
    }
    const token =
      process.env.COWARDS_RUNTIME_SERVICE_PRIVATE_ARTIFACT_TOKEN?.trim()
    const endpoint = workshopRuntimeEndpoint()
    if (!token || !endpoint) throw new Error()
    const response = await fetch(endpoint + "/local/playground", {
      method: "POST",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(50000),
      headers: {
        "content-type": "application/json",
        "x-cowards-private-artifact-token": token,
      },
      body: JSON.stringify({ draft, setup, preview }),
    })
    if (!response.ok) throw new Error()
    return reply(PlaygroundResult.parse(await response.json()))
  } catch {
    return reply({
      status: "system_failure",
      message: "Playground unavailable. No Strategy verdict.",
    })
  }
}
