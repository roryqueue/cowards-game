import assert from "node:assert/strict"
import {
  MATCH_KERNEL,
  type GameState,
  type StrategyRuntime,
  type TransitionEventSummary,
} from "@cowards/engine"
import { buildStrategyRevision } from "@cowards/runtime-js"
import {
  createSelectedCurrentRuntimeFromRevisionV119,
  openPracticeContainer,
} from "@cowards/runtime-js/worker"
import { STARTER_STRATEGY_DEFINITIONS } from "@cowards/persistence/starter-strategies"
import {
  BOTTOM_STARTING_POSITIONS,
  TOP_STARTING_POSITIONS,
  CURRENT_SEMANTIC_AUTHORITY_KEY,
} from "@cowards/spec"
import { player, probeSource, type Policy, type Trial } from "./design.js"
import { sentinelSource } from "./sentinel.js"

function strategySource(key: Policy) {
  switch (key) {
    case "sentinel":
      return sentinelSource
    case "separate":
    case "approach":
    case "separate-contact":
    case "approach-contact":
      return probeSource(key)
    default:
      return STARTER_STRATEGY_DEFINITIONS.find((s) => s.id === "starter:" + key)
        ?.source
  }
}

export function revision(key: Policy) {
  const source = strategySource(key)
  assert(source)
  const result = buildStrategyRevision({
    source,
    strategyId: "strategy:balance:" + key,
  })
  assert(
    result.validation.valid &&
      result.runtime.abiVersion === "strategy-runtime-abi-v1.19",
  )
  return result
}

function checkBoard(state: GameState) {
  const { minX, minY, maxX, maxY } = state.bounds
  for (const point of [
    ...state.terrainStones,
    ...state.soldiers.map((s) => s.position),
  ]) {
    if (point)
      assert(
        point.x >= minX &&
          point.x <= maxX &&
          point.y >= minY &&
          point.y <= maxY,
      )
  }
}

// Count the first departure from ACTIVE, not subsequent falls of STONE.
export function causes(
  events: readonly TransitionEventSummary[],
  ids: Set<string>,
) {
  const counts = {
    backstab: 0,
    noAdvance: 0,
    chosenStone: 0,
    contraction: 0,
    pushed: 0,
    other: 0,
    advances: 0,
    pushes: 0,
  }
  const left = new Set<string>()
  for (const e of events) {
    if (!e.payload || typeof e.payload !== "object" || Array.isArray(e.payload))
      continue
    const { soldierId, reason } = e.payload
    if (typeof soldierId !== "string" || !ids.has(soldierId)) continue
    if (e.type === "MOVE_ADVANCED") counts.advances++
    if (e.type === "PUSH_RESOLVED") counts.pushes++
    if (
      (e.type !== "SOLDIER_STONED" && e.type !== "SOLDIER_FELL") ||
      left.has(soldierId)
    )
      continue
    left.add(soldierId)
    if (reason === "BACKSTAB") counts.backstab++
    else if (reason === "TURN_TO_STONE") counts.chosenStone++
    else if (reason === "NO_ADVANCE") counts.noAdvance++
    else if (reason === "BOARD_CONTRACTION") counts.contraction++
    else if (reason === "PUSHED_OFF_BOARD") counts.pushed++
    else counts.other++
  }
  return { ...counts, active: ids.size - left.size }
}

export function execute({ id, a, b, condition: c, arena }: Trial) {
  assert.equal(CURRENT_SEMANTIC_AUTHORITY_KEY, "runtime-v1.19")
  const ra = revision(a),
    rb = revision(b)
  const bottomA = c.bottomPlayerId === player(a)
  const first = openPracticeContainer()
  try {
    const second = openPracticeContainer()
    try {
      const runtime = (rev: typeof ra, container: typeof first) =>
        createSelectedCurrentRuntimeFromRevisionV119(rev, {
          adapter: container.adapter,
          timeoutMs: rev.runtime.limits.timeoutMs,
        })
      const one = runtime(ra, first),
        two = runtime(rb, second)
      const observations = { adjacent: 0, distant: 0, unseen: 0 }
      function side(owner?: string): StrategyRuntime {
        if (owner === player(a)) return one
        if (owner === player(b)) return two
        throw new Error("Unrecognized entrant")
      }
      const run = MATCH_KERNEL.runMatchV119({
        matchId: "match:balance:" + c.conditionId,
        seed: c.baseSeed,
        arenaVariant: {
          id: arena.id,
          name: arena.name,
          initialBounds: arena.initialBounds,
          terrainStones: arena.terrainStones,
        },
        bottomPlayerId: c.bottomPlayerId,
        topPlayerId: c.topPlayerId,
        initialInitiativePlayerId: c.initialInitiativePlayerId,
        bottomStrategyRevisionId: bottomA ? ra.id : rb.id,
        topStrategyRevisionId: bottomA ? rb.id : ra.id,
        runtime: {
          selectActivations: (input) =>
            side(input.mySoldiers[0]?.ownerPlayerId).selectActivations(input),
          runSoldierBrain: (input) => {
            if (input.self.ownerPlayerId === player(a)) {
              const enemies = input.awarenessGrid.cells.filter(
                (c) => c.contents === "ENEMY_ACTIVE",
              )
              if (enemies.some((c) => Math.abs(c.dx) + Math.abs(c.dy) === 1))
                observations.adjacent++
              else if (enemies.length) observations.distant++
              else observations.unseen++
            }
            return side(input.self.ownerPlayerId).runSoldierBrain(input)
          },
        },
      })
      if (run.kind !== "completed") throw new Error(run.failure.code)
      const { events, state } = run.result
      const start = run.recorderMaterial.initialState
      checkBoard(start)
      checkBoard(state)
      assert.deepEqual(start.bounds, arena.initialBounds)
      assert.deepEqual(start.terrainStones, arena.terrainStones)
      assert.equal(start.initialInitiativePlayerId, c.initialInitiativePlayerId)
      for (const [owner, positions] of [
        [c.bottomPlayerId, BOTTOM_STARTING_POSITIONS],
        [c.topPlayerId, TOP_STARTING_POSITIONS],
      ] as const) {
        const soldiers = start.soldiers.filter(
          (s) => s.ownerPlayerId === owner && s.status === "ACTIVE",
        )
        assert.deepEqual(
          soldiers.map((s) => s.position),
          positions,
        )
      }
      assert.equal(events.at(-1)?.type, "MATCH_ENDED")
      assert.equal(events.filter((e) => e.type === "MATCH_ENDED").length, 1)
      const outcome = state.outcome
      assert(outcome && outcome.type !== "FAILED")
      if (outcome.type === "WIN")
        assert([player(a), player(b)].includes(outcome.winnerPlayerId))
      const metrics = (key: Policy) => {
        const ids = new Set(
          start.soldiers
            .filter((s) => s.ownerPlayerId === player(key))
            .map((s) => s.id),
        )
        const stats = causes(events, ids)
        assert.equal(
          stats.active,
          state.soldiers.filter((s) => ids.has(s.id) && s.status === "ACTIVE")
            .length,
        )
        return stats
      }
      return {
        id,
        conditionId: c.conditionId,
        hashA: ra.sourceHash,
        hashB: rb.sourceHash,
        result:
          outcome.type === "DRAW"
            ? "D"
            : outcome.winnerPlayerId === player(a)
              ? "W"
              : "L",
        violations: events.filter((e) => e.type === "RUNTIME_VIOLATION").length,
        ...(a === "sentinel" || a.endsWith("-contact") ? { observations } : {}),
        a: metrics(a),
        b: metrics(b),
      } as const
    } finally {
      second.close()
    }
  } finally {
    first.close()
  }
}
