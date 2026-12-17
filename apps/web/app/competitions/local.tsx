import {
  getCurrentAccountReadUser,
  listAccountReadRevisions,
} from "../../lib/account-service-boundary.js"
import { readSpriteLibrary } from "../../lib/workshop-read-service-adapter.js"
import { readCandidates } from "../workshop/server.js"
import { LocalContests } from "./local-client.js"

export async function LocalCompetitions() {
  const user = await getCurrentAccountReadUser()
  const [revisions, library, book] = user
    ? await Promise.all([
        listAccountReadRevisions(),
        readSpriteLibrary(user.id).catch(() => null),
        readCandidates(user.id),
      ])
    : [[], null, null]
  return (
    <LocalContests
      book={book}
      library={library}
      handle={user?.handle ?? ""}
      revisions={revisions
        .filter(
          (r) => r.valid && r.lockedAt && r.tags?.includes("local-practice"),
        )
        .map((r) => ({
          id: r.id,
          label: [
            r.runtimeSemantics.languageLabel,
            book?.candidates.find((c) => c.revisionId === r.id)?.label ??
              r.label,
            r.id.slice(-8),
          ]
            .filter(Boolean)
            .join(" · "),
        }))}
    />
  )
}
