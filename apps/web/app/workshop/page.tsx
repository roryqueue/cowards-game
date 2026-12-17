import { workshopEntry } from "./entry.js"
import { createHmac } from "node:crypto"
import { workshopOwner, readRecentSolo } from "../../lib/local-workshop.js"
import { roomId, withRoom } from "../room-invitation.js"
import { redirect } from "next/navigation.js"
import { practiceOpponents } from "@cowards/spec"
import { localWorkshopEnabled } from "../../lib/workshop-read-service-adapter.js"
import { WorkshopClient } from "./workshop-client.js"
import { readCandidates, getWorkshopInitialData } from "./server.js"
import type { JSX } from "react"

export const dynamic = "force-dynamic"

export default async function WorkshopPage({
  searchParams,
}: {
  searchParams: Promise<{
    series?: string
    baseline?: string
    starter?: string
    room?: string | string[]
  }>
}): Promise<JSX.Element> {
  const query = await searchParams
  const room = roomId(query.room)
  const starter =
    !room && localWorkshopEnabled() ? workshopEntry(query.starter) : ""
  const owner = await workshopOwner()
  if (!owner)
    redirect(
      starter
        ? "/auth/sign-in?starter=" + starter
        : room || !localWorkshopEnabled()
          ? withRoom("/auth/sign-in", room)
          : "/auth/sign-in?next=workshop",
    )
  const initialData = await getWorkshopInitialData(owner.id)
  if (localWorkshopEnabled()) {
    const [book, solo] = await Promise.all([
      owner.handle ? readCandidates(owner.id) : undefined,
      readRecentSolo().catch(() => null),
    ])
    const token = process.env.COWARDS_GO_BACKEND_INTERNAL_TOKEN
    const draftKey =
      owner.handle && token
        ? createHmac("sha256", token)
            .update("workshop-draft-v1/" + owner.id)
            .digest("base64")
        : undefined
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
          starter={starter === "1"}
          classicDraft={
            starter === "classic" ||
            (!starter && !room && Boolean(query.series && query.baseline))
          }
          draftKey={draftKey}
          room={room}
          initialBook={book}
          initialSolo={solo}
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
