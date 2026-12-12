import { practiceOpponents } from "@cowards/spec"
import { localWorkshopEnabled } from "../../lib/workshop-read-service-adapter.js"
import { WorkshopClient } from "./workshop-client.js"
import { getWorkshopInitialData } from "./server.js"
import type { JSX } from "react"

export const dynamic = "force-dynamic"

export default async function WorkshopPage(): Promise<JSX.Element> {
  const initialData = await getWorkshopInitialData()
  if (localWorkshopEnabled()) {
    return (
      <WorkshopClient
        localPractice
        practiceOpponents={practiceOpponents}
        initialData={{
          ...initialData,
          templates: initialData.templates.filter(
            ({ sourceFormat }) => sourceFormat === "typescript",
          ),
          samples: initialData.samples.filter(
            ({ sourceFormat }) =>
              !sourceFormat || sourceFormat === "typescript",
          ),
          presets: initialData.presets.filter(({ id }) => id === "smoke-v1"),
          revisions: initialData.revisions.filter(({ metadata }) =>
            metadata.tags?.includes("local-practice"),
          ),
        }}
      />
    )
  }
  return <WorkshopClient initialData={initialData} />
}
