// Operator-side practice uses the same isolated local runner and public
// replay projection as the league. Raw recordings stay inside the seat.
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { gzipSync, gunzipSync } from "node:zlib"
import {
  CANONICAL_ARENA_CATALOG_V1_37,
  duelSlot,
  PERSONAL_OPPONENT,
  soloPracticeCondition,
  localRevisionModifiers,
} from "@cowards/spec"
import {
  admitPractice,
  verifyPractice,
  executePractice,
} from "../../apps/runtime-service/src/local.ts"
import { validatePracticeSource } from "../../apps/runtime-service/src/local-provider.ts"
import {
  parsePracticeChronicle,
  buildReadyReplayFromStoredChronicle,
} from "../../apps/web/app/matches/replay-ready.ts"
import {
  replayWindow,
  scouting,
} from "../../apps/web/app/workshop/replay-window.ts"
import { queryReplay } from "../../apps/web/app/workshop/replay-query.ts"
import { practiceReport } from "../../apps/web/app/workshop/practice-report.ts"
import {
  inspectActivation,
  practiceSetup,
} from "../../apps/web/app/workshop/activation-inspection.ts"
import { Problem } from "../../apps/mcp/workshop.ts"
import { scout } from "../../apps/mcp/league.mjs"
import { pool } from "./pool.mjs"

function revision(source, mode = "global-v1") {
  const checked = validatePracticeSource({
    source,
    sourceFormat: "typescript",
    includePrivateArtifact: true,
  })
  assert(checked.ok, "Practice compile failed")
  const id =
    "strategy-revision:workshop:typescript:" +
    localRevisionModifiers("structured-v1", "stone-cover-v1", mode) +
    checked.sourceHash
  return { ...checked, id, source }
}
export function trial(
  source,
  opponent,
  arena,
  saved,
  startingSide = "bottom",
  initialInitiative = "first",
  personal,
) {
  assert(personal ? personal.id === opponent : Object.hasOwn(pool, opponent))
  const { ordinal } = soloPracticeCondition(startingSide, initialInitiative)
  const author = revision(source, "relative-v1"),
    rival = revision(personal?.source ?? pool[opponent])
  if (personal) {
    assert.equal(rival.sourceHash, personal.sourceHash)
    rival.id = personal.id
  }
  const [bottom, top] =
    startingSide === "top" ? [rival, author] : [author, rival]
  if (saved) {
    assert.equal(author.sourceHash, saved.sourceHash)
    author.id = saved.id
  }
  const { id, name, initialBounds, terrainStones } =
    CANONICAL_ARENA_CATALOG_V1_37.arenas.find(
      (a) => a.id === "arena:" + arena + ":v1",
    )
  const condition = duelSlot(ordinal)
  const seat = (player) =>
    personal
      ? player === "player:duel:a"
        ? "player:workshop-local"
        : PERSONAL_OPPONENT
      : player
  const requestId = randomUUID()
  const matchId = personal
    ? "match:match-set:workshop:practice:" + requestId + ":0"
    : "match:match-set:workshop:practice:duel-v1:" + requestId + ":" + ordinal
  const match = {
    matchId,
    seed: condition.seed,
    bottomPlayerId: seat(condition.bottomPlayerId),
    topPlayerId: seat(condition.topPlayerId),
    arenaVariant: { id, name, initialBounds, terrainStones },
    bottomStrategyRevisionId: bottom.id,
    topStrategyRevisionId: top.id,
  }
  const { chronicle } = executePractice(
    verifyPractice(
      admitPractice({
        contractVersion: "local-workshop-v1",
        requestId,
        match,
        strategies: { bottom, top },
      }),
    ),
  )
  return { matchId, chronicle, opponentRevisionId: rival.id }
}
function windowFor(matchId, chronicle, sequence, perspective, options) {
  const data = buildReadyReplayFromStoredChronicle(
    parsePracticeChronicle(matchId, chronicle),
    { mode: "public" },
  )
  assert.equal(data.status, "ready")
  const page = replayWindow(data, sequence, perspective, options)
  if (!page)
    throw new Problem(
      "No public event here. Omit through and exact to locate a nearby public sequence.",
    )
  return scout.parse({ ...page, scouting: scouting(data) })
}
const path = (dir, id) => dir + "/private/" + id.split(":").at(-2) + ".json.gz"
export function runSolo(dir, entry, slot, personal) {
  const { matchId, chronicle, opponentRevisionId } = trial(
    entry.source,
    slot.opponent,
    slot.arena,
    entry,
    slot.startingSide,
    slot.initialInitiative,
    personal,
  )
  slot.opponentRevisionId = opponentRevisionId
  writeFileSync(path(dir, matchId), gzipSync(JSON.stringify(chronicle)), {
    flag: "wx",
    mode: 0o600,
  })
  return windowFor(matchId, chronicle, 0)
}
export function soloWindow(dir, matchId, sequence, perspective, options) {
  return windowFor(
    matchId,
    JSON.parse(gunzipSync(readFileSync(path(dir, matchId)))),
    sequence,
    perspective,
    options,
  )
}

// Only the seat's stored slot determines the file, role and player identity.
// Training presets use duel A. Personal Matches use the Workshop author.
function seatRecording(dir, slot) {
  const id = slot.matchId
  const stored = parsePracticeChronicle(
    id,
    JSON.parse(gunzipSync(readFileSync(path(dir, id)))),
  )
  const author = Object.hasOwn(pool, slot.opponent)
    ? "player:duel:a"
    : "player:workshop-local"
  const top = slot.startingSide === "top"
  const { strategyRevisionIds: ids, seed } = stored.artifact.reproducibility
  if (
    stored.metadata[top ? "topPlayerId" : "bottomPlayerId"] !== author ||
    ids[top ? 1 : 0] !== slot.revision ||
    ids[top ? 0 : 1] !== slot.opponentRevisionId ||
    stored.metadata.arenaVariantId !== "arena:" + slot.arena + ":v1" ||
    seed !== slot.seed
  )
    return null
  return { stored, author }
}
export function soloInspection(dir, slot, args) {
  const row = seatRecording(dir, slot)
  return row && inspectActivation(row.stored, row.author, args)
}
export function soloDiagnostics(dir, slot, prior) {
  const row = seatRecording(dir, slot)
  const other = prior && seatRecording(dir, prior)
  if (!row || (prior && (!other || other.author !== row.author))) return null
  return practiceReport(row.stored, row.author, other?.stored)
}
export function soloQuery(dir, slot, args) {
  const row = seatRecording(dir, slot)
  if (!row) return null
  const data = buildReadyReplayFromStoredChronicle(row.stored, {
    mode: "public",
  })
  return data.status === "ready" ? queryReplay(data, args) : null
}

export function soloSetup(dir, slot, args) {
  const row = seatRecording(dir, slot)
  return row && practiceSetup(row.stored, row.author, args)
}
