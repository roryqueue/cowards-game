import { readWriteBody } from "../../../../lib/local-write.js"
import { allowLocalWorkshopWrite } from "../../../../lib/local-workshop.js"
import { competitiveErrorResponse } from "../../../competitive/http.js"
import { requireSelectedGoBackendClient } from "../../../../lib/account-service-adapter.js"

export async function POST(request: Request): Promise<Response> {
  if (!allowLocalWorkshopWrite(request))
    return Response.json({ error: "Invalid request." }, { status: 403 })
  try {
    const body = await readWriteBody(request, "account", "")
    if (body instanceof Response) return body
    const result = await requireSelectedGoBackendClient(
      "auth/session",
    ).createAccount({
      username: body.username,
      password: body.password,
      handle: body.handle,
      displayName: body.displayName,
    })
    if (!result.body.user || !result.setCookie) {
      throw new Error("Go sign-up returned an invalid session result.")
    }
    return Response.json(
      { user: result.body.user },
      {
        status: 201,
        headers: { "Set-Cookie": result.setCookie },
      },
    )
  } catch (error) {
    return competitiveErrorResponse(error)
  }
}
