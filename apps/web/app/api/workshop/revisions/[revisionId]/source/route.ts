import type { WorkshopErrorResponse } from "../../../../../workshop/types.js"

export async function GET(_request: Request): Promise<Response> {
  return Response.json(
    {
      error:
        "Workshop revision source aliases are deprecated. Use account-owned Strategy source routes with a server-authorized account session.",
    } satisfies WorkshopErrorResponse,
    {
      status: 410,
      headers: {
        "cache-control": "private, no-store",
      },
    },
  )
}
