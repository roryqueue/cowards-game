import {
  PracticeInspectionRequest,
  PracticeSetupRequest,
  DiagnosticPost,
  parsePracticeSeriesMatchId,
  practiceSeriesSlot,
} from "@cowards/spec"
import { practiceReport } from "../../../workshop/practice-report.js"
import {
  inspectActivation,
  practiceSetup,
} from "../../../workshop/activation-inspection.js"
import {
  allowLocalWorkshopWrite,
  workshopOwner,
  readRecentSolo,
  readPracticeTestSummary,
  readPracticeChronicle,
} from "../../../../lib/local-workshop.js"
import {
  buildReadyReplayFromStoredChronicle,
  parsePracticeChronicle,
  LOCAL_WORKSHOP_PLAYER_ID,
} from "../../../matches/replay-ready.js"
import { summarizeSolo } from "../../../workshop/solo-review.js"

const headers = { "cache-control": "private, no-store" }
const missing = () =>
  Response.json({ error: "Position unavailable." }, { status: 404, headers })

// All practice accounts share the same local player ID. Authorize the actual
// Match via Go's account history before reading any owner observations.
export function GET(request: Request) {
  return inspect(request, false)
}
export function POST(request: Request) {
  return inspect(request, true)
}
async function inspect(request: Request, trace: boolean) {
  try {
    const account = await workshopOwner()
    if (!account?.handle) return missing()
    const url = new URL(request.url)
    if (
      trace &&
      (!allowLocalWorkshopWrite(request) ||
        url.search ||
        Number(request.headers.get("content-length")) > 2048)
    )
      return missing()
    const body = trace ? await request.json() : null
    if (trace && body?.report === "playground") {
      const args = { ...body }
      delete args.report
      const query = PracticeSetupRequest.parse(args)
      const stored = await recording(query.matchId, true, false)
      const result = practiceSetup(stored, LOCAL_WORKSHOP_PLAYER_ID, query)
      return result ? Response.json(result, { headers }) : missing()
    }
    if (trace && body?.report === "diagnostics") {
      const { matchId, before } = DiagnosticPost.parse(body)
      const [current, earlier] = await Promise.all([
        recording(matchId, true, !!before),
        before ? recording(before, true, true) : undefined,
      ])
      return Response.json(
        practiceReport(current, LOCAL_WORKSHOP_PLAYER_ID, earlier),
        { headers },
      )
    }
    const query = trace ? PracticeInspectionRequest.parse(body) : null
    const id = query?.matchId ?? url.searchParams.get("match")
    if (!id) return missing()
    const stored = await recording(id, trace, false)
    if (query) {
      const result = inspectActivation(stored, LOCAL_WORKSHOP_PLAYER_ID, query)
      return result ? Response.json(result, { headers }) : missing()
    }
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

async function ownedMatch(id: string, trace: boolean) {
  const slot = parsePracticeSeriesMatchId(id)
  if (trace && slot !== null) {
    // Go authorizes the MatchSet. Its validated summary binds every position
    // to the fixed schedule, including the local suffix of a rematch.
    const setId = id.slice(6, id.lastIndexOf(":"))
    const summary = (await readPracticeTestSummary(setId))?.summary
    if (!summary || !("conditions" in summary)) return null
    const index = summary.matches.findIndex((m) => m.matchId === id)
    const match = summary.matches[index]
    const condition = summary.conditions[index]
    if (!match?.hasReplay || !condition) return null
    return {
      match,
      revisionId: summary.revisionId,
      opponentRevisionId: condition.opponentRevisionId,
      arena: summary.arenaVariantId,
      seed: practiceSeriesSlot(slot).seed,
    }
  }
  const run = (await readRecentSolo()).find(
    (r) => r.summary.matches[0]?.matchId === id,
  )
  const match = run?.summary.matches[0]
  if (!run || !match?.hasReplay || run.summary.status !== "complete")
    return null
  return {
    match,
    revisionId: run.revisionId,
    opponentRevisionId: run.summary.opponentRevisionId,
    arena: run.arena === "Smoke" ? "arena:smoke:v1" : "arena:standard-cross:v1",
    seed: run.summary.seed,
  }
}

async function recording(id: string, trace: boolean, matched: boolean) {
  const run = await ownedMatch(id, trace)
  if (!run || (matched && (!run.seed || !run.opponentRevisionId))) throw Error()
  const stored = parsePracticeChronicle(
    id,
    await readPracticeChronicle(id, process.env),
  )
  const { artifact, metadata } = stored
  const localIndex = run.match.topPlayerId === LOCAL_WORKSHOP_PLAYER_ID ? 1 : 0
  const { strategyRevisionIds, seed } = artifact.reproducibility
  if (
    (run.seed && seed !== run.seed) ||
    metadata.bottomPlayerId !== run.match.bottomPlayerId ||
    metadata.topPlayerId !== run.match.topPlayerId ||
    strategyRevisionIds[localIndex] !== run.revisionId ||
    (run.opponentRevisionId &&
      strategyRevisionIds[1 - localIndex] !== run.opponentRevisionId) ||
    metadata.arenaVariantId !== run.arena
  )
    throw Error()
  return stored
}
