import { workshopOwner } from "../../lib/local-workshop.js"
import { redirect } from "next/navigation.js"
import { practiceOpponents } from "@cowards/spec"
import { localWorkshopEnabled } from "../../lib/workshop-read-service-adapter.js"
import { WorkshopClient } from "./workshop-client.js"
import { getWorkshopInitialData } from "./server.js"
import type { JSX } from "react"

export const dynamic = "force-dynamic"

export default async function WorkshopPage(): Promise<JSX.Element> {
  const owner = await workshopOwner()
  if (!owner) redirect("/auth/sign-in")
  const initialData = await getWorkshopInitialData(owner.id)
  if (localWorkshopEnabled()) {
    return (
      <WorkshopClient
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
    )
  }
  return <WorkshopClient initialData={initialData} />
}
