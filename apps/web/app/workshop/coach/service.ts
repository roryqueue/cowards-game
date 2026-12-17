import {
  readRecentSolo,
  readPracticeChronicle,
} from "../../../lib/local-workshop.js"
import {
  parsePracticeChronicle,
  buildReadyReplayFromStoredChronicle,
} from "../../matches/replay-ready.js"
import {
  readCandidates,
  getWorkshopInitialData,
  readNotebook,
} from "../server.js"
import { evidence } from "./evidence.js"
import { ownedBook } from "./team.js"

export async function coachingData(owner: string) {
  const [team, data, book] = await Promise.all([
    readNotebook(owner),
    getWorkshopInitialData(owner),
    readCandidates(owner),
  ])
  const revisions = data.revisions
    .filter((r) => r.valid && r.metadata.tags?.includes("local-practice"))
    .map(({ id, label, sourceFormat }) => {
      const item = book.candidates.find((c) => c.revisionId === id)
      return {
        id,
        label: item?.label ?? label,
        sourceFormat,
        tested: item?.tested ?? false,
      }
    })
  const ids = new Set<string>(revisions.map((r) => r.id))
  if (team.notebook && !ownedBook(team.notebook, ids))
    throw Error("Revision unavailable")
  return {
    team,
    ids,
    revisions,
    opponents: data.opponents,
    examples: data.templates
      .filter(
        (t) => t.id === "template:cautious" || t.id === "template:reckless",
      )
      .map(({ label, source, id }) => ({ label, source, id })),
  }
}
export async function recentEvidence(id: string) {
  const run = (await readRecentSolo()).find(
    (r) =>
      r.summary.matches[0]?.matchId === id && r.summary.status === "complete",
  )
  if (!run) return null
  const stored = parsePracticeChronicle(
    id,
    await readPracticeChronicle(id, process.env),
  )
  const data = buildReadyReplayFromStoredChronicle(stored, {})
  return data.status === "ready" ? evidence(data, run) : null
}
