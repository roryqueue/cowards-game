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
import { inspectActivation } from "../../apps/web/app/workshop/activation-inspection.ts"
import { scout } from "../../apps/mcp/league.mjs"
import { pool } from "./pool.mjs"

function revision(source) {
  const checked = validatePracticeSource({
    source,
    sourceFormat: "typescript",
    includePrivateArtifact: true,
  })
  assert(checked.ok, "Practice compile failed")
  const id =
    "strategy-revision:workshop:typescript:" +
    localRevisionModifiers("structured-v1", "stone-cover-v1") +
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
  const author = revision(source),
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
function windowFor(matchId, chronicle, sequence) {
  const data = buildReadyReplayFromStoredChronicle(
    parsePracticeChronicle(matchId, chronicle),
    { mode: "public" },
  )
  assert.equal(data.status, "ready")
  const page = replayWindow(data, sequence)
  assert(page, "Choose a public sequence")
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
export function soloWindow(dir, matchId, sequence) {
  return windowFor(
    matchId,
    JSON.parse(gunzipSync(readFileSync(path(dir, matchId)))),
    sequence,
  )
}

// Only the seat's stored slot determines the file, role and player identity.
// Training presets use duel A. Personal Matches use the Workshop author.
export function soloInspection(dir, slot, args) {
  const id = slot.matchId
  const stored = parsePracticeChronicle(
    id,
    JSON.parse(gunzipSync(readFileSync(path(dir, id)))),
  )
  const author = Object.hasOwn(pool, slot.opponent)
    ? "player:duel:a"
    : "player:workshop-local"
  return inspectActivation(stored, author, args)
}
