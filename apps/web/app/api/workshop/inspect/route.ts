import {
  workshopOwner,
  readRecentSolo,
  readPracticeChronicle,
} from "../../../../lib/local-workshop.js"
import {
  buildReadyReplayFromStoredChronicle,
  parsePracticeChronicle,
  LOCAL_WORKSHOP_PLAYER_ID,
} from "../../../matches/replay-ready.js"
import { soloSeat } from "../../../../lib/solo-seats.js"
import { summarizeSolo } from "../../../workshop/solo-review.js"

const headers = { "cache-control": "private, no-store" }
const missing = () =>
  Response.json({ error: "Position unavailable." }, { status: 404, headers })

// All practice accounts share the same local player ID. Authorize the actual
// Match via Go's account history before reading any owner observations.
export async function GET(request: Request) {
  try {
    const account = await workshopOwner()
    if (!account?.handle) return missing()
    const id = new URL(request.url).searchParams.get("match")
    if (!id) return missing()
    const run = (await readRecentSolo()).find(
      (r) => r.summary.matches[0]?.matchId === id,
    )
    if (!run || run.summary.status !== "complete") return missing()
    const stored = parsePracticeChronicle(
      id,
      await readPracticeChronicle(id, process.env),
    )
    const { artifact, metadata } = stored
    const { localIndex, opponentIndex } = soloSeat(metadata)
    if (
      (run.summary.seed &&
        artifact.reproducibility.seed !== run.summary.seed) ||
      metadata.bottomPlayerId !== run.summary.matches[0]?.bottomPlayerId ||
      metadata.topPlayerId !== run.summary.matches[0]?.topPlayerId ||
      artifact.reproducibility.strategyRevisionIds[localIndex] !==
        run.revisionId ||
      (run.summary.opponentRevisionId &&
        artifact.reproducibility.strategyRevisionIds[opponentIndex] !==
          run.summary.opponentRevisionId) ||
      metadata.arenaVariantId !==
        (run.arena === "Smoke" ? "arena:smoke:v1" : "arena:standard-cross:v1")
    )
      return missing()
    const data = buildReadyReplayFromStoredChronicle(stored, {})
    const owner = buildReadyReplayFromStoredChronicle(
      stored,
      {
        mode: "owner",
        allowOwnerDebug: true,
        ownerPlayerId: LOCAL_WORKSHOP_PLAYER_ID,
      },
      [LOCAL_WORKSHOP_PLAYER_ID],
    )
    if (data.status !== "ready" || owner.status !== "ready") return missing()
    const result = summarizeSolo(data, owner)
    return result ? Response.json(result, { headers }) : missing()
  } catch {
    return missing()
  }
}
