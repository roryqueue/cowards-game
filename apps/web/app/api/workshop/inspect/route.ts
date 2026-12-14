import { parsePracticeChronicle } from "../../../matches/server.js"
import {
  workshopOwner,
  readRecentSolo,
  readPracticeChronicle,
} from "../../../../lib/local-workshop.js"
import { buildReadyReplayFromStoredChronicle } from "../../../matches/replay-ready.js"
import { summarizeSolo } from "../../../workshop/solo-review.js"

const headers = { "cache-control": "private, no-store" }
const missing = () =>
  Response.json({ error: "Position unavailable." }, { status: 404, headers })

// All practice accounts share the same Blue player ID. Authorize the actual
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
    const blue = "player:workshop-local"
    if (
      metadata.bottomPlayerId !== blue ||
      metadata.topPlayerId !== run.summary.matches[0]?.topPlayerId ||
      artifact.reproducibility.strategyRevisionIds[0] !== run.revisionId ||
      metadata.arenaVariantId !==
        (run.arena === "Smoke" ? "arena:smoke:v1" : "arena:standard-cross:v1")
    )
      return missing()
    const data = buildReadyReplayFromStoredChronicle(stored, {})
    const owner = buildReadyReplayFromStoredChronicle(
      stored,
      { mode: "owner", allowOwnerDebug: true, ownerPlayerId: blue },
      [blue],
    )
    if (data.status !== "ready" || owner.status !== "ready") return missing()
    const result = summarizeSolo(data, owner)
    return result ? Response.json(result, { headers }) : missing()
  } catch {
    return missing()
  }
}
