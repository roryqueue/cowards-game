import {
  getCurrentAccountReadUser,
  listAccountReadRevisions,
} from "../../lib/account-service-boundary.js"
import { LocalContests } from "./local-client.js"

export async function LocalCompetitions() {
  const user = await getCurrentAccountReadUser()
  const revisions = user ? await listAccountReadRevisions() : []
  return (
    <LocalContests
      handle={user?.handle ?? ""}
      revisions={revisions
        .filter(
          (r) => r.valid && r.lockedAt && r.tags?.includes("local-practice"),
        )
        .map((r) => ({
          id: r.id,
          label: [r.runtimeSemantics.languageLabel, r.label, r.id.slice(-8)]
            .filter(Boolean)
            .join(" · "),
        }))}
    />
  )
}
