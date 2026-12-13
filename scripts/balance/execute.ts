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
  type SoldierSnapshot,
} from "@cowards/spec"
import {
  extended,
  crossChallengers,
  newRivals,
  player,
  probeSource,
  type Policy,
  type Trial,
} from "./design.js"
import { sentinelSource } from "./sentinel.js"
import { sentinelV2Source } from "./sentinel-v2.js"
import { recovery } from "./recovery.js"
import { citadelSource } from "./citadel.js"
import { flankerSource } from "./flanker.js"
import { pressSource } from "./press.js"
import { anchorSource } from "./anchor.js"
import { scoutSource } from "./scout.js"
import { pincerSource } from "./pincer.js"
import { wardenSource } from "./warden.js"
import { relayOpenSource, relaySource } from "./relay.js"
import { harrierSource } from "./harrier.js"
import { bastionSource } from "./bastion.js"
import { tempoSource } from "./tempo.js"
import { pinSources } from "./pins.js"
import { orbitSource } from "./orbit.js"
import { viceSource } from "./vice.js"
import { havenSource } from "./haven.js"

// Both policies are stateless. Each sets a distinct objective shape.
// Remember the opening side after the Soldiers leave their starting row.
const sideSwitchSource = `
const pincer = (() => {${pincerSource.replace("export default", "return")}})()
const harrier = (() => {${harrierSource.replace("export default", "return")}})()
export default {
  selectActivations(input) {
    const bottom = input.strategyMemory?.bottom ??
      (input.mySoldiers[0].position.y === input.board.bounds.maxY)
    const {activationOrders} = (bottom ? pincer : harrier).selectActivations(input)
    return {activationOrders,strategyMemory:{bottom}}
  },
  soldierBrain(input) {
    return (input.objective.post ? pincer : harrier).soldierBrain(input)
  }
}`

// A single legal revision can choose between these two stateless policies.
// Remember the opening terrain even after contraction removes stones.
// Only Flanker supplies a goal. Press and Pincer supply different objectives.
function switchSource(key: "switch" | "switch-v3") {
  const usePincer = key === "switch-v3"
  // Keep the original Press revision frozen. Pincer and Flanker both
  // define depth, so Pincer needs its own lexical scope.
  const partner = usePincer
    ? "const pincer = (() => {" +
      pincerSource.replace("export default", "return") +
      "})()"
    : pressSource.replace("export default", "const press =")
  return `
${partner}
${flankerSource.replace("export default", "const flanker =")}
export default {
  selectActivations(input) {
    const cross = input.strategyMemory?.cross ?? (input.board.terrainStones.length > 0)
    const {activationOrders} = (cross ? ${usePincer ? "pincer : flanker" : "flanker : press"}).selectActivations(input)
    return {activationOrders,strategyMemory:{cross}}
  },
  soldierBrain(input) {
    return (input.objective.goal ? flanker : ${usePincer ? "pincer" : "press"}).soldierBrain(input)
  }
}`
}

function strategySource(key: Policy) {
  switch (key) {
    case "orbit":
      return orbitSource
    case "vice":
      return viceSource
    case "haven":
      return havenSource
    case "citadel-pin":
    case "flanker-pin":
    case "press-pin":
      return pinSources[key]
    case "side-switch":
      return sideSwitchSource
    case "harrier":
      return harrierSource
    case "bastion":
      return bastionSource
    case "tempo":
      return tempoSource
    case "switch":
    case "switch-v3":
      return switchSource(key)
    case "relay":
      return relaySource
    case "relay-open":
      return relayOpenSource
    case "warden":
      return wardenSource
    case "anchor":
      return anchorSource
    case "scout":
      return scoutSource
    case "pincer":
      return pincerSource
    // Disable one decision at a time while keeping observations and memory identical.
    case "priority-only":
      return sentinelV2Source.replace("if (recovering) {", "if (false) {")
    case "movement-only":
      return sentinelV2Source.replace("+rescue}", "}")
    case "citadel":
      return citadelSource
    case "flanker":
      return flankerSource
    case "press":
      return pressSource
    case "sentinel":
      return sentinelSource
    case "sentinel-v2":
      return sentinelV2Source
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
  if (key === "sentinel") {
    assert.equal(
      result.sourceHash,
      "62a3bf6ebb9675b7f873efdfa72f4f4e63c6a287489350120633b7324c25ab80",
      "Sentinel changed since the shared-contact study",
    )
  }
  return result
}

// The middle four rows and columns are the same on both 12x12 arenas.
export const centerCount = (soldiers: readonly SoldierSnapshot[]) =>
  soldiers.filter(
    ({ status, position: p }) =>
      status === "ACTIVE" && p && p.x >= 4 && p.x <= 7 && p.y >= 4 && p.y <= 7,
  ).length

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

// The kernel carries Strategy and Soldier memory in the inputs. Each call
// already gets a fresh guest process. For long trials the trusted relay can
// also be replaced between Phases without changing any invocation limit.
function studyPlayer(rev: ReturnType<typeof revision>, perPhase: boolean) {
  let container = openPracticeContainer()
  const bind = () =>
    createSelectedCurrentRuntimeFromRevisionV119(rev, {
      adapter: container.adapter,
      timeoutMs: rev.runtime.limits.timeoutMs,
    })
  let runtime = bind()
  let phase = 1
  return {
    selectActivations(input) {
      if (perPhase && input.phaseNumber !== phase) {
        const previous = container
        container = openPracticeContainer()
        previous.close()
        runtime = bind()
        phase = input.phaseNumber
      }
      return runtime.selectActivations(input)
    },
    runSoldierBrain: (input) => runtime.runSoldierBrain(input),
    close: () => container.close(),
  } satisfies StrategyRuntime & { close(): void }
}

export function execute(
  { id, a, b, condition: c, arena, measureRecovery }: Trial,
  perPhase = false,
) {
  assert.equal(CURRENT_SEMANTIC_AUTHORITY_KEY, "runtime-v1.19")
  const ra = revision(a),
    rb = revision(b)
  const bottomA = c.bottomPlayerId === player(a)
  const first = studyPlayer(ra, perPhase)
  try {
    const second = studyPlayer(rb, perPhase)
    try {
      const observations = { adjacent: 0, distant: 0, unseen: 0 }
      const challenge =
        a.endsWith("-pin") ||
        newRivals.some((key) => key === a) ||
        extended.some((key) => key === a) ||
        crossChallengers.some((key) => key === a) ||
        a === "relay-open"
      const phaseTwo: { center: { a: number; b: number } | null } = {
        center: null,
      }
      function side(owner?: string): StrategyRuntime {
        if (owner === player(a)) return first
        if (owner === player(b)) return second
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
          selectActivations: (input) => {
            const owner = input.mySoldiers[0]?.ownerPlayerId
            if (
              challenge &&
              owner === player(a) &&
              input.phaseNumber === 2 &&
              input.roundNumber === 1
            ) {
              phaseTwo.center = {
                a: centerCount(input.mySoldiers),
                b: centerCount(input.enemySoldiers),
              }
            }
            return side(owner).selectActivations(input)
          },
          runSoldierBrain: (input) => {
            if (!challenge && input.self.ownerPlayerId === player(a)) {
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
        ...(challenge ? phaseTwo : {}),
        ...(measureRecovery
          ? { recovery: recovery(start, events, player(b)) }
          : {}),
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
