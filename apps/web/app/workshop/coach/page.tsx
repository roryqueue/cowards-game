import { createHmac } from "node:crypto"
import { redirect } from "next/navigation.js"
import { workshopOwner, readRecentSolo } from "../../../lib/local-workshop.js"
import { coachingData } from "./service.js"
import { Coach } from "./client.js"
export const dynamic = "force-dynamic"

export default async function CoachPage({
  searchParams,
}: {
  searchParams: Promise<{ match?: string; sequence?: string }>
}) {
  const owner = await workshopOwner()
  if (!owner?.handle) redirect("/auth/sign-in?next=coach")
  const [{ team, revisions, opponents, examples }, history, query] =
    await Promise.all([coachingData(owner.id), readRecentSolo(), searchParams])
  const target = history.find(
    (r) =>
      r.summary.matches[0]?.matchId === query.match &&
      r.summary.status === "complete",
  )
  const draftKey = createHmac(
    "sha256",
    process.env.COWARDS_GO_BACKEND_INTERNAL_TOKEN!,
  )
    .update("coach-draft-v1/" + owner.id)
    .digest("base64")
  return (
    <Coach
      handle={owner.handle}
      draftKey={draftKey}
      initial={team}
      saved={revisions}
      history={history}
      opponents={opponents}
      examples={examples}
      target={target}
      sequence={Number(query.sequence)}
      missing={!!query.match && !target}
    />
  )
}
