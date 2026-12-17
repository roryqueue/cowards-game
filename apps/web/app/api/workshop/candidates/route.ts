import { isLocalRevision } from "@cowards/spec/local-settings"
import {
  allowLocalWorkshopWrite,
  workshopOwner,
  workshopSignInRequired,
} from "../../../../lib/local-workshop.js"
import { localWorkshopEnabled } from "../../../../lib/workshop-read-service-adapter.js"
import { readWriteBody } from "../../../../lib/local-write.js"
import { readCandidates, annotateCandidate } from "../../../workshop/server.js"

const reply = (value: unknown, status = 200) =>
  Response.json(value, {
    status,
    headers: { "cache-control": "private, no-store" },
  })
async function handle(request: Request, write: boolean) {
  if (!localWorkshopEnabled()) return new Response(null, { status: 404 })
  if (write && !allowLocalWorkshopWrite(request))
    return reply({ error: "Expected a local JSON request." }, 403)
  const owner = await workshopOwner()
  if (
    !owner?.handle ||
    request.headers.get("x-workshop-account") !== owner.handle
  )
    return workshopSignInRequired()
  try {
    if (write) {
      const input = await readWriteBody(request, "coach", owner.id)
      if (input instanceof Response) return input
      const { action, revisionId, label } = input
      if (
        !isLocalRevision(revisionId) ||
        !(
          action === "select" ||
          (action === "name" &&
            typeof label === "string" &&
            label.trim() &&
            label.length <= 60 &&
            !label.includes("\0"))
        )
      )
        return reply(
          { error: "Choose a candidate and a name up to 60 characters." },
          400,
        )
      if (
        !(await annotateCandidate(
          owner.id,
          revisionId,
          action === "name" ? String(label).trim() : undefined,
        ))
      )
        return reply({ error: "Candidate unavailable." }, 404)
    }
    return reply(await readCandidates(owner.id))
  } catch {
    return reply(
      { error: "Candidate list unavailable. Refresh before retrying." },
      503,
    )
  }
}
export const GET = (request: Request) => handle(request, false)
export const POST = (request: Request) => handle(request, true)
