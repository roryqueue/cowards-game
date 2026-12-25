import process from "node:process"
import { Buffer } from "node:buffer"
import { URL } from "node:url"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs"
import { resolve } from "node:path"
import { gzipSync, gunzipSync } from "node:zlib"
import {
  duelSlot,
  ChronicleSchema,
  arenaStarts,
  validAtlasSetup,
} from "@cowards/spec"
import { createReplay, projectPublicChronicle } from "@cowards/replay"
import { checkOpening } from "../../apps/runtime-service/src/local.ts"
import { checkPracticeProvider } from "../../apps/runtime-service/src/local-provider.ts"
import { replayBoardRealismError } from "../../apps/web/app/matches/replay-ready.ts"
import { game } from "../balance/arenas/frames.mjs"
import { studySprites } from "../balance/arenas/sprites.mjs"
import { hash, digest, format, rules } from "./format.mjs"

export const read = (file) => JSON.parse(readFileSync(file, "utf8"))
export function write(file, data) {
  const tmp = file + "." + randomUUID()
  writeFileSync(
    tmp,
    typeof data === "string" || data instanceof Uint8Array
      ? data
      : JSON.stringify(data),
    { flag: "wx", mode: 0o600, flush: true },
  )
  renameSync(tmp, file)
}
export function validate(source) {
  const checked = checkPracticeProvider("typescript", source)
  return (
    checked.ok &&
    !checkOpening(
      checked.revision,
      "structured-v1",
      "stone-cover-v1",
      "relative-v1",
      "author-v1",
    )
  )
}
export function build(dir) {
  const path = resolve(dir, "runner-" + randomUUID())
  execFileSync(
    "go",
    ["build", "-tags", "localworkshop,championship", "-o", path, "."],
    { cwd: "apps/go-backend" },
  )
  renameSync(path, dir + "/runner")
}

function request(row, board) {
  const { id, name, initialBounds, terrainStones, atlasStarts } = board
  assert(validAtlasSetup(board))
  if (atlasStarts)
    assert.equal(id, "arena:atlas-" + row.geometry.slice(7) + ":v1")
  const { bottomPlayerId, topPlayerId, seed } = duelSlot(row.ordinal)
  return {
    matchId: row.matchId,
    seed,
    bottomPlayerId,
    topPlayerId,
    arenaVariant: {
      id,
      name,
      initialBounds,
      terrainStones,
      ...(atlasStarts ? { atlasStarts } : {}),
    },
    bottomStrategyRevisionId: row.bottomRevision.id,
    topStrategyRevisionId: row.topRevision.id,
  }
}
export function verify(row, board, bytes) {
  const record = JSON.parse(gunzipSync(bytes))
  assert.equal(record.ok, true)
  assert.equal(record.requestId, row.key)
  const match = request(row, board)
  const slot = duelSlot(row.ordinal)
  const authority = record.candidateReproducibility.match
  const c = ChronicleSchema.parse(record.chronicle)
  const r = c.reproducibility
  assert.deepEqual(record.finalState.arenaVariant, match.arenaVariant)
  assert.equal(authority.arenaSemanticGeometryHash, row.geometry)
  assert.equal(authority.conditionOrdinal, row.ordinal)
  assert.equal(
    authority.initialInitiativePlayerId,
    slot.initialInitiativePlayerId,
  )
  assert.equal(
    row.first,
    slot.initialInitiativePlayerId === slot.bottomPlayerId
      ? row.bottom
      : row.top,
  )
  assert.equal(r.matchId, row.matchId)
  assert.equal(r.seed, row.seed)
  assert.equal(r.arenaVariantId, row.arena)
  assert.equal(r.versions.spec, rules.rules)
  assert.equal(r.versions.engine, rules.engine)
  assert.equal(r.versions.chronicle, rules.chronicle)
  assert.equal(c.events[0].payload.activationRule, rules.activation)
  assert.deepEqual(r.strategyRevisionIds, [
    row.bottomRevision.id,
    row.topRevision.id,
  ])
  const reconstructed = createReplay(c)
  assert(reconstructed.ok, "Invalid Chronicle")
  const projection = projectPublicChronicle(c)
  const states = [...reconstructed.replay.iterateReplay()].map(
    ({ state, sequence }) => ({
      sequence,
      board: state.board,
      outcome: state.outcome,
    }),
  )
  assert.equal(
    replayBoardRealismError(
      states,
      board.atlasStarts ? board.id : "arena:smoke:v1",
    ),
    null,
  )
  const opening = states[0].board
  assert.deepEqual(opening.bounds, board.initialBounds)
  assert.equal(opening.soldiers.length, 16)
  for (const [side, positions] of Object.entries(arenaStarts(board))) {
    for (const [i, p] of positions.entries()) {
      const soldier = opening.soldiers.find(
        (s) => s.id === side + "-soldier-" + (i + 1),
      )
      assert.equal(soldier.status, "ACTIVE")
      assert.equal(soldier.facing, side === "bottom" ? "UP" : "DOWN")
      assert.deepEqual(soldier.position, p)
    }
  }
  for (const s of opening.soldiers)
    assert.equal(
      s.ownerPlayerId,
      s.id.startsWith("bottom-") ? slot.bottomPlayerId : slot.topPlayerId,
    )
  for (const snapshot of c.snapshots)
    assert.deepEqual(states[snapshot.sequence].board, snapshot.board)
  const end = states.at(-1).outcome
  assert.equal(c.events.at(-1).type, "MATCH_ENDED")
  assert.deepEqual(end, record.finalState.outcome)
  assert.deepEqual(end, c.events.at(-1).payload)
  assert(
    end.type === "DRAW" ||
      (end.type === "WIN" &&
        [slot.bottomPlayerId, slot.topPlayerId].includes(end.winnerPlayerId)),
  )
  const winner =
    end.type === "DRAW"
      ? null
      : end.winnerPlayerId === slot.bottomPlayerId
        ? row.bottom
        : row.top
  const setup = {
    soldiers: opening.soldiers.toSorted((a, b) => a.id.localeCompare(b.id)),
    terrainStones: board.terrainStones,
  }
  const { matchId, bottom, top, first, stage, day, arena, ordinal, seed } = row
  const packed = game(
    { key: "match-no-1-board", slot, setup, match, bottom, top },
    { projection, states },
  )
  const replay = {
    format,
    events: projection.events,
    packed,
    opening: {
      key: "board",
      name: board.name,
      terrain: board.terrainStones,
      pieces: packed.frames[0][6],
    },
  }
  assert.doesNotMatch(
    JSON.stringify(replay),
    /"(objectivePayload|objective|strategyMemory|activationMemory|soldierMemory|source|awarenessGrid|privateRef|ownerPrivate|UNKNOWN)"/,
  )
  return {
    replay,
    result: {
      matchId,
      bottom,
      top,
      first,
      stage,
      day,
      arena,
      ordinal,
      seed,
      terrain: board.terrain,
      stones: board.terrainStones.length,
      formation: board.formation,
      winner,
      violations: c.events.filter((e) => e.type === "RUNTIME_VIOLATION").length,
    },
  }
}

export function viewer({ opening, packed }) {
  const data = {
    study: "league",
    openings: [opening],
    games: [{ ...packed, art: ["rook", "fox"] }],
    sprites: studySprites(),
  }
  return readFileSync(
    new URL("../balance/arenas/viewer.html", import.meta.url),
    "utf8",
  )
    .replace("Arena study", "Model League")
    .replace("ARENA STUDY · V2.2", "MODEL LEAGUE · LOCAL")
    .replace(/\/\*DATA\*\/\s*null/, () =>
      JSON.stringify(data).replaceAll("<", "\\u003c"),
    )
}

export function evidence(dir, row) {
  const stem = dir + "/matches/" + row.key
  const log = read(stem + ".json")
  assert.deepEqual(log.row, row)
  assert(
    log.verified && hash(readFileSync(stem + ".gz")) === log.recording,
    "Missing or altered recording",
  )
  const bytes = readFileSync(stem + ".public.gz")
  assert.equal(hash(bytes), log.result.replay)
  assert.equal(digest([log.row, log.recording, log.result]), log.verified)
  return log.result
}
export function publicReplay(dir, row) {
  evidence(dir, row)
  return JSON.parse(
    gunzipSync(readFileSync(dir + "/matches/" + row.key + ".public.gz")),
  )
}

// Optional positions in packed arrays serialize as null. Compare wire bytes.
export function checkProjection(projection, replay) {
  assert(
    gunzipSync(projection).equals(Buffer.from(JSON.stringify(replay))),
    "Conflicting replay projection",
  )
}
export function checkRecording(dir, row, board) {
  const stem = dir + "/matches/" + row.key
  const log = read(stem + ".json")
  assert.deepEqual(log.row, row)
  const raw = readFileSync(stem + ".gz")
  const { replay, result } = verify(row, board, raw)
  if (log.verified || existsSync(stem + ".public.gz")) {
    const projection = readFileSync(stem + ".public.gz")
    checkProjection(projection, replay)
    if (log.verified) {
      assert.equal(log.attempts.at(-1).status, "verified")
      assert.deepEqual(evidence(dir, row), {
        ...result,
        replay: hash(projection),
      })
    }
  }
}

export function execute(
  dir,
  row,
  board,
  sources,
  clock = Date.now,
  session,
  onStart,
  permit,
) {
  assert.equal(hash(sources.bottom), row.bottomRevision.sourceHash)
  assert.equal(hash(sources.top), row.topRevision.sourceHash)
  const stem = dir + "/matches/" + row.key
  const path = stem + ".json"
  const known = existsSync(path)
  assert(known || permit === undefined, "Missing original attempt")
  const log = known ? read(path) : { row, attempts: [] }
  assert.deepEqual(log.row, row)
  if (log.verified) return evidence(dir, row)
  assert(!log.result && !log.recording, "Incomplete verification evidence")
  if (existsSync(stem + ".gz")) {
    assert(known && log.attempts.length, "Missing attempt history")
    return restoreRecording(dir, row, board, clock)
  }
  assert(!existsSync(stem + ".public.gz"), "Missing recording")
  const previous = log.attempts.at(-1)
  if (known) {
    assert(
      previous?.status === "technical" &&
        previous.error === "dispatch-or-go-verification",
      "Unresolved prior attempt",
    )
    if (row.stage !== "practice")
      assert(
        permit === digest(previous),
        "Confirm the technical retry with resume",
      )
  }
  const input = JSON.stringify({
    requestId: row.key,
    match: request(row, board),
    sources,
  })
  const attempt = {
    started: clock(),
    status: "running",
    worker: process.pid,
    number: log.attempts.length + 1,
    bytes: Buffer.byteLength(input),
    phase: "dispatch",
  }
  log.attempts.push(attempt)
  write(path, log)
  try {
    execFileSync(dir + "/runner", [stem + ".gz"], {
      input,
      env:
        row.stage === "practice"
          ? process.env
          : { ...process.env, CG_MATCH_KEY: row.key },
      stdio: ["pipe", "ignore", "pipe"],
    })
  } catch (error) {
    attempt.status = "technical"
    attempt.error = "dispatch-or-go-verification"
    attempt.exit = error.signal
      ? "signal"
      : typeof error.status === "number"
        ? "exit"
        : "launch"
    attempt.ended = clock()
    write(path, log)
    throw Object.assign(
      Error("Technical dispatch or Go verification failure. Inspect recovery."),
      { code: attempt.exit === "launch" ? "INFRASTRUCTURE" : "DISPATCH" },
    )
  }
  attempt.dispatched = clock()
  attempt.exit = "success"
  return finishRecording(stem, log, row, board, clock)
}

export function restoreRecording(dir, row, board, clock) {
  const stem = dir + "/matches/" + row.key
  const log = read(stem + ".json")
  assert.deepEqual(log.row, row)
  assert(!log.result && !log.recording && !log.verified && log.attempts.length)
  checkRecording(dir, row, board)
  return finishRecording(stem, log, row, board, clock, true)
}

// Recovery has no dispatch path, even if a recording disappears while read.
export function recoverPractice(dir, row, board, clock) {
  assert(row.stage === "practice" && /^[0-9a-f]{64}$/.test(row.key))
  const stem = dir + "/matches/" + row.key
  const raw = existsSync(stem + ".gz")
  if (!existsSync(stem + ".json")) {
    assert(!raw && !existsSync(stem + ".public.gz"))
    return
  }
  const log = read(stem + ".json")
  assert.deepEqual(log.row, row)
  if (log.verified) return evidence(dir, row)
  const attempt = log.attempts.at(-1)
  assert(attempt && !log.result && !log.recording)
  if (raw) return finishRecording(stem, log, row, board, clock, true)
  assert(
    !existsSync(stem + ".public.gz") &&
      ["running", "interrupted", "technical"].includes(attempt.status),
  )
  if (attempt.status === "running") {
    Object.assign(attempt, { status: "interrupted", ended: clock() })
    write(stem + ".json", log)
  }
}

function finishRecording(stem, log, row, board, clock, recovering = false) {
  const path = stem + ".json"
  // A durable Go response takes precedence over an interrupted attempt.
  const bytes = readFileSync(stem + ".gz")
  const attempt = log.attempts.at(-1)
  assert(attempt, "Restore missing attempt log")
  let verified
  try {
    verified = verify(row, board, bytes)
  } catch (error) {
    Object.assign(attempt, {
      status: "technical",
      error: "reconstruction",
      ended: clock(),
    })
    write(path, log)
    throw error
  }
  const { replay, result } = verified
  let projected = gzipSync(JSON.stringify(replay))
  if (recovering && existsSync(stem + ".public.gz")) {
    const prior = readFileSync(stem + ".public.gz")
    checkProjection(prior, replay)
    projected = prior
  } else write(stem + ".public.gz", projected)
  log.recording = hash(bytes)
  log.result = { ...result, replay: hash(projected) }
  log.verified = digest([row, log.recording, log.result])
  Object.assign(attempt, {
    status: "verified",
    phase: "verified",
    ended: clock(),
  })
  write(path, log)
  return log.result
}
