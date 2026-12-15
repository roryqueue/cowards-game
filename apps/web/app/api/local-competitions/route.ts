import { spriteIdSchema } from "@cowards/spec/local-sprites"
import { readWriteBody } from "../../../lib/local-write.js"
import { localWorkshopEnabled } from "../../../lib/workshop-read-service-adapter.js"
import { getAccountSessionId } from "../../../lib/account-service-adapter.js"
import {
  allowLocalWorkshopWrite,
  workshopOwner,
} from "../../../lib/local-workshop.js"
import { SESSION_COOKIE_NAME } from "../../../lib/competitive-session.js"

async function forward(request: Request) {
  if (!localWorkshopEnabled()) return new Response(null, { status: 404 })
  const write = request.method === "POST"
  if (write && !allowLocalWorkshopWrite(request))
    return new Response(null, { status: 403 })
  let body: string | undefined
  if (write) {
    const owner = await workshopOwner()
    const expected = request.headers.get("x-workshop-account")
    if (!owner?.handle || (expected !== null && expected !== owner.handle))
      return new Response(null, { status: 401 })
    const input = await readWriteBody(request, "room", owner.id)
    if (input instanceof Response) return input
    if (!spriteIdSchema.optional().safeParse(input.spriteId).success)
      return new Response(null, { status: 400 })
    body = JSON.stringify(input)
  }
  const token = process.env.COWARDS_GO_BACKEND_INTERNAL_TOKEN
  const base = process.env.COWARDS_GO_BACKEND_URL
  if (!token || !base) return new Response(null, { status: 503 })
  const url = new URL("/internal/workshop/competitions", base)
  if (
    url.protocol !== "http:" ||
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  )
    return new Response(null, { status: 503 })
  const id = new URL(request.url).searchParams.get("id")
  if (id) url.searchParams.set("id", id)
  try {
    const result = await fetch(url, {
      method: request.method,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        "x-cowards-internal-token": token,
        ...(write
          ? {
              "content-type": "application/json",
              cookie:
                SESSION_COOKIE_NAME +
                "=" +
                encodeURIComponent(await getAccountSessionId()),
            }
          : {}),
      },
      ...(body ? { body } : {}),
    })
    if (!result.ok) return new Response(null, { status: result.status })
    return Response.json(await result.json(), {
      headers: { "cache-control": "no-store" },
    })
  } catch {
    return new Response(null, { status: 503 })
  }
}
export { forward as GET, forward as POST }
