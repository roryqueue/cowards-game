import {
  getCurrentAccountReadUser,
  listAccountReadRevisions,
} from "../../lib/account-service-boundary.js"
import { readSpriteLibrary } from "../../lib/workshop-read-service-adapter.js"
import { LocalContests } from "./local-client.js"

export async function LocalCompetitions() {
  const user = await getCurrentAccountReadUser()
  const [revisions, library] = user
    ? await Promise.all([
        listAccountReadRevisions(),
        readSpriteLibrary(user.id).catch(() => null),
      ])
    : [[], null]
  return (
    <LocalContests
      library={library}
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
