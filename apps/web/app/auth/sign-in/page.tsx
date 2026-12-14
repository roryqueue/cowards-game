import { workshopEntry } from "../../workshop/entry.js"
import { roomId } from "../../room-invitation.js"
import { AuthClient } from "../auth-client.js"
import type { JSX } from "react"

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ starter?: string; room?: string | string[] }>
}): Promise<JSX.Element> {
  return (
    <AuthClient
      starter={
        process.env.COWARDS_LOCAL_WORKSHOP === "1"
          ? workshopEntry((await searchParams).starter)
          : ""
      }
      room={roomId((await searchParams).room)}
      mode="sign-in"
    />
  )
}
