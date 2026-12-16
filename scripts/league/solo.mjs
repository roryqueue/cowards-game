// Operator-side practice uses the same isolated local runner and public
// replay projection as the league. Raw recordings stay inside the seat.
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { gzipSync, gunzipSync } from "node:zlib"
import {
  CANONICAL_ARENA_CATALOG_V1_37,
  duelSlot,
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
export function trial(source, opponent, arena, saved, startingSide = "bottom") {
  assert(Object.hasOwn(pool, opponent))
  const { ordinal } = soloPracticeCondition(startingSide)
  const author = revision(source),
    rival = revision(pool[opponent])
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
  const { seed, bottomPlayerId, topPlayerId } = duelSlot(ordinal)
  const requestId = randomUUID()
  const matchId =
    "match:match-set:workshop:practice:duel-v1:" + requestId + ":" + ordinal
  const match = {
    matchId,
    seed,
    bottomPlayerId,
    topPlayerId,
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
  return { matchId, chronicle }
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
export function runSolo(dir, entry, slot) {
  const { matchId, chronicle } = trial(
    entry.source,
    slot.opponent,
    slot.arena,
    entry,
    slot.startingSide,
  )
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
