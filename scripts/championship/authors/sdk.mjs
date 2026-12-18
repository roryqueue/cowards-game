// Development only. Bundle the actual local kernel without the director or its catalog.
import assert from "node:assert/strict"
import { runUnrankedMatchV119 } from "@cowards/engine/unranked-match"
import {
  atlasGeometry,
  duelSlot,
  INITIAL_BOUNDS,
  localRevisionModifiers,
  parseAuthorResult,
  parseRetainedSelection,
  validateCanonicalArena,
  deriveArenaSemanticGeometryHashV137,
} from "@cowards/spec"

export function board(stones = [], starts) {
  const terrainStones = stones
    .map(({ x, y }) => ({ x, y }))
    .sort((a, b) => a.y - b.y || a.x - b.x)
  const initialBounds = { ...INITIAL_BOUNDS }
  if (starts !== undefined) {
    const atlasStarts = starts.map((p) => {
      assert(Object.keys(p).length === 2)
      return { x: p.x, y: p.y }
    })
    const hash = atlasGeometry(atlasStarts, terrainStones)
    return {
      id: "arena:atlas-" + hash + ":v1",
      name: "Training",
      initialBounds,
      terrainStones,
      atlasStarts,
    }
  }
  const hash = deriveArenaSemanticGeometryHashV137({
    initialBounds,
    terrainStones,
    arenaOwnedSetup: {},
  })
  const arena = {
    id: "arena:training-" + hash + ":v1",
    name: "Training",
    initialBounds,
    terrainStones,
  }
  assert(validateCanonicalArena(arena).ok, "Invalid board or starting square")
  return arena
}
const prefix =
  "strategy-revision:workshop:typescript:" +
  localRevisionModifiers(
    "structured-v1",
    "stone-cover-v1",
    "relative-v1",
    "author-v1",
  )
export function simulate(a, b, { ordinal = 0, stones = [], starts } = {}) {
  assert(Number.isInteger(ordinal) && ordinal >= 0 && ordinal < 4)
  const slot = duelSlot(ordinal)
  const agents = new Map([
    ["player:duel:a", a],
    ["player:duel:b", b],
  ])
  function call(player, method, input) {
    try {
      const value = JSON.parse(
        JSON.stringify(
          agents.get(player)[method](globalThis.structuredClone(input)),
        ),
      )
      const parsed =
        method === "selectActivations"
          ? parseRetainedSelection(
              value,
              input.activationCount,
              "structured-v1",
              input.board.bounds,
            )
          : parseAuthorResult(value, input.activationMemory)
      if (parsed.success) return { ok: true, value: parsed.data }
    } catch {
      return {
        ok: false,
        violation: {
          type: "THROWN_EXCEPTION",
          message: "Development callback failed",
        },
      }
    }
    return {
      ok: false,
      violation: {
        type: "INVALID_OUTPUT",
        message: "Invalid development return",
      },
    }
  }
  const result = runUnrankedMatchV119({
    ...slot,
    matchId: "development",
    arenaVariant: board(stones, starts),
    bottomStrategyRevisionId: prefix + "a".repeat(64),
    topStrategyRevisionId: prefix + "b".repeat(64),
    recordPracticeSelection: true,
    runtime: {
      selectActivations: (input) =>
        call(input.mySoldiers[0].ownerPlayerId, "selectActivations", input),
      runSoldierBrain: (input) =>
        call(input.self.ownerPlayerId, "soldierBrain", input),
    },
  })
  assert.equal(result.kind, "completed")
  return {
    development: true,
    slot,
    opening: result.recorderMaterial.initialState,
    events: result.result.events,
    outcome: result.result.state.outcome,
  }
}
