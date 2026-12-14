import {
  allowLocalWorkshopWrite,
  workshopOwner,
  workshopSignInRequired,
} from "../../../../lib/local-workshop.js"
import { readWriteBody } from "../../../../lib/local-write.js"
import {
  coachingData,
  recentEvidence,
} from "../../../workshop/coach/service.js"
import { applyCommand } from "../../../workshop/coach/team.js"
import { saveNotebook } from "../../../workshop/server.js"

const reply = (value: unknown, status = 200) =>
  Response.json(value, {
    status,
    headers: { "cache-control": "private, no-store" },
  })
const missing = () =>
  reply(
    {
      error:
        "Choose one of your recent completed solo Matches or saved revisions.",
    },
    404,
  )
const stale = () =>
  reply(
    {
      error:
        "Your team changed in another tab. Copy any unsaved text and reload to review the current lineup.",
    },
    409,
  )
const unavailable = () =>
  reply(
    {
      error: "Coaching is unavailable. Check the local services and try again.",
    },
    503,
  )

export async function GET(request: Request) {
  try {
    const owner = await workshopOwner()
    if (!owner?.handle) return workshopSignInRequired()
    const match = new URL(request.url).searchParams.get("match")
    if (match === null) return reply((await coachingData(owner.id)).team)
    const run = await recentEvidence(match)
    return run ? reply(run) : missing()
  } catch {
    return unavailable()
  }
}
export async function POST(request: Request) {
  if (!allowLocalWorkshopWrite(request))
    return reply({ error: "Expected local JSON." }, 403)
  try {
    const owner = await workshopOwner()
    if (
      !owner?.handle ||
      request.headers.get("x-workshop-account") !== owner.handle
    )
      return workshopSignInRequired()
    const input = await readWriteBody(request, "coach", owner.id)
    if (input instanceof Response) return input
    const { team, ids } = await coachingData(owner.id)
    if (input.version !== team.version) return stale()
    const run =
      typeof input.match === "string" ? await recentEvidence(input.match) : null
    if (input.match !== undefined && !run) return missing()
    const book = applyCommand(team.notebook, input, ids, run)
    if (!book) return missing()
    if (!(await saveNotebook(owner.id, team.version, book))) return stale()
    return reply({ version: team.version + 1, notebook: book })
  } catch {
    return unavailable()
  }
}
