import { roomId } from "../../room-invitation.js"
import { AuthClient } from "../auth-client.js"
import type { JSX } from "react"

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ room?: string | string[] }>
}): Promise<JSX.Element> {
  return <AuthClient room={roomId((await searchParams).room)} mode="sign-in" />
}
