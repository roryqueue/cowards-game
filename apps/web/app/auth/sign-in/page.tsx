import { authEntry, type AuthQuery } from "../entry.js"
import { AuthClient } from "../auth-client.js"
import type { JSX } from "react"

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<AuthQuery>
}): Promise<JSX.Element> {
  return (
    <AuthClient
      {...authEntry(
        await searchParams,
        process.env.COWARDS_LOCAL_WORKSHOP === "1",
      )}
      mode="sign-in"
    />
  )
}
