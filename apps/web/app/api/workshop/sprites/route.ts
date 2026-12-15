import { spriteIdSchema, spriteSetSchema } from "@cowards/spec/local-sprites"
import { readWriteBody } from "../../../../lib/local-write.js"
import {
  localWorkshopEnabled,
  readSpriteLibrary,
} from "../../../../lib/workshop-read-service-adapter.js"
import {
  allowLocalWorkshopWrite,
  workshopOwner,
  workshopSignInRequired,
} from "../../../../lib/local-workshop.js"
import { submitSprite, setDefaultSprite } from "../../../workshop/server.js"

function reply(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  })
}
async function sprites(request: Request) {
  if (!localWorkshopEnabled()) return new Response(null, { status: 404 })
  const write = request.method === "POST"
  if (write && !allowLocalWorkshopWrite(request))
    return new Response(null, { status: 403 })
  try {
    const owner = await workshopOwner()
    const expected = request.headers.get("x-workshop-account")
    if (!owner?.handle || (expected !== null && expected !== owner.handle))
      return workshopSignInRequired()
    if (!write) return reply(await readSpriteLibrary(owner.id))
    const input = await readWriteBody(request, "sprite", owner.id)
    if (input instanceof Response) return input
    if (Object.keys(input).length === 1 && "defaultId" in input) {
      const id = spriteIdSchema.safeParse(input.defaultId)
      if (!id.success || !(await setDefaultSprite(owner.id, id.data)))
        return reply({ error: "Choose a set from your library." }, 400)
      return reply({ defaultId: id.data })
    }
    const parsed = spriteSetSchema.safeParse(input)
    if (!parsed.success)
      return reply(
        { error: "Invalid sprite set.", issues: parsed.error.issues },
        400,
      )
    const result = await submitSprite(owner.id, parsed.data)
    return result
      ? reply(result, 201)
      : reply({ error: "You already have a set with this name." }, 409)
  } catch {
    return reply({ error: "Sprite library unavailable." }, 503)
  }
}
export { sprites as GET, sprites as POST }
