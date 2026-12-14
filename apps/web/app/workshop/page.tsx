import { workshopOwner, readRecentSolo } from "../../lib/local-workshop.js"
import { roomId, withRoom } from "../room-invitation.js"
import { redirect } from "next/navigation.js"
import { practiceOpponents } from "@cowards/spec"
import { localWorkshopEnabled } from "../../lib/workshop-read-service-adapter.js"
import { WorkshopClient } from "./workshop-client.js"
import { getWorkshopInitialData } from "./server.js"
import type { JSX } from "react"

export const dynamic = "force-dynamic"

export default async function WorkshopPage({
  searchParams,
}: {
  searchParams: Promise<{ starter?: string; room?: string | string[] }>
}): Promise<JSX.Element> {
  const room = roomId((await searchParams).room)
  const starter =
    !room && (await searchParams).starter === "1" && localWorkshopEnabled()
  const owner = await workshopOwner()
  if (!owner)
    redirect(
      starter ? "/auth/sign-in?starter=1" : withRoom("/auth/sign-in", room),
    )
  const initialData = await getWorkshopInitialData(owner.id)
  if (localWorkshopEnabled()) {
    return (
      <>
        {/* History can restore cached HTML without attaching React handlers.
          Refresh that document once, before editing. A reload has type "reload". */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
        if (performance.getEntriesByType("navigation")[0]?.type === "back_forward") {
          location.reload()
        }
      `,
          }}
        />
        <WorkshopClient
          room={room}
          initialSolo={await readRecentSolo().catch(() => null)}
          localPractice
          accountHandle={owner.handle}
          practiceOpponents={practiceOpponents}
          initialData={{
            ...initialData,
            presets: initialData.presets.filter(
              ({ id }) => id === "smoke-v1" || id === "standard-v1",
            ),
            revisions: initialData.revisions.filter(({ metadata }) =>
              metadata.tags?.includes("local-practice"),
            ),
          }}
        />
      </>
    )
  }
  return <WorkshopClient initialData={initialData} />
}
