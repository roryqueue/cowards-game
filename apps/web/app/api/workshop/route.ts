import {
  workshopOwner,
  workshopSignInRequired,
} from "../../../lib/local-workshop.js"
import { workshopServer } from "../../workshop/server.js"

export async function GET(): Promise<Response> {
  const owner = await workshopOwner()
  if (!owner) return workshopSignInRequired()
  return Response.json(await workshopServer.getInitialData(owner.id), {
    headers: { "cache-control": "private, no-store" },
  })
}
