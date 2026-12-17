import { expect, it } from "vitest"
import type { FullBoardSnapshot } from "@cowards/spec"
import { firstRecording } from "../../../learn/recording.js"
import { replayView } from "../../perspective.js"
import { replayBoardRealismError } from "../../replay-ready.js"
import { boardChange, cinematicStops } from "./cinematic.js"
import { canAnimate } from "./presentation.js"

function recording(version: "trained" | "original") {
  const data = firstRecording(undefined, version)
  if (data.status !== "ready") throw Error(data.message)
  return data
}

// Independent settled-frame oracle. Include all four edges, occupied terrain
// and identity at every visible square, even when two teammates swap places.
function image(board: FullBoardSnapshot) {
  const { minX, minY, maxX, maxY } = board.bounds
  return JSON.stringify([
    minX,
    minY,
    maxX,
    maxY,
    board.terrainStones.map((p) => [p.x, p.y]).sort(),
    board.soldiers
      .flatMap((s) =>
        s.position
          ? [
              [
                s.id,
                s.ownerPlayerId,
                s.status,
                s.position.x,
                s.position.y,
                s.facing,
              ],
            ]
          : [],
      )
      .sort(),
  ])
}

for (const version of ["original", "trained"] as const) {
  it(
    "retains every consecutive board change once in all three views of " +
      version,
    () => {
      const data = recording(version)
      const original = JSON.stringify(data)
      const stops = cinematicStops(data.states, data.timeline)
      expect(stops[0]?.ms).toBeGreaterThan(1000)
      expect(stops.at(-1)?.ms).toBeGreaterThan(1000)
      for (const view of ["spectator", "bottom", "top"] as const) {
        const { states, timeline } = replayView(data, view)
        expect(
          replayBoardRealismError(
            states,
            view === "top" ? "rotated" : data.metadata.arenaVariantId,
          ),
        ).toBeNull()
        const images = states.map((s) => image(s.board))
        const expected = states.flatMap(({ sequence }, i) =>
          i === 0 || i === states.length - 1 || images[i] !== images[i - 1]
            ? [sequence]
            : [],
        )
        expect(stops.map((s) => s.sequence)).toEqual(expected)
        expect(cinematicStops(states, timeline)).toEqual(stops)
      }
      expect(JSON.stringify(data)).toEqual(original)
      const push = version === "trained" ? 498 : 476
      const chain = stops.filter(
        (s) => s.sequence >= push && s.sequence <= push + 3,
      )
      expect(chain.map((s) => s.sequence)).toEqual([push, push + 1, push + 2])
      expect(chain.map((s) => s.ms)).toEqual([1100, 760, 1900])
      if (version === "trained") {
        expect(stops.map((s) => s.sequence)).toEqual(
          expect.arrayContaining([938, 1076, 1199]),
        )
        expect(stops.some((s) => s.sequence === 968)).toBe(false)
      }
    },
  )
}

it("ignores reordering, invisible pose and movement history, preserves identity and terrain", () => {
  const opening = recording("original").states[0]!.board
  const board: FullBoardSnapshot = {
    ...opening,
    terrainStones: [
      { x: 4, y: 3 },
      { x: 6, y: 5 },
    ],
  }
  const next = globalThis.structuredClone(board)
  next.soldiers.reverse()
  next.terrainStones.reverse()
  next.soldiers[0]!.lastSuccessfulMoveDirection = "DOWN"
  expect(boardChange(board, next)).toBeNull()
  next.terrainStones[0]!.x++
  expect(boardChange(board, next)).toBe("board")
  next.terrainStones[0]!.x--
  next.bounds.maxY--
  expect(boardChange(board, next)).toBe("board")
  next.bounds.maxY++
  const a = next.soldiers[0]!,
    b = next.soldiers[1]!
  const first = a.position
  a.position = b.position
  b.position = first
  expect(boardChange(board, next)).toBe("move")
  a.status = "FALLEN"
  a.position = null
  const later = globalThis.structuredClone(next)
  later.soldiers[0]!.facing = null
  expect(boardChange(next, later)).toBeNull()
  later.soldiers[1]!.facing = "RIGHT"
  expect(boardChange(next, later)).toBe("turn")
})

it("holds a terminal draw through repeated WAIT and blocks with sparse sequences", () => {
  const data = recording("original")
  const board = data.states[0]!.board
  const events = Array.from({ length: 50 }, (_, i) => ({
    type: [
      "ACTION_EMITTED",
      "MOVE_BLOCKED",
      "PUSH_BLOCKED",
      "TURN_RESOLVED",
      "BACKSTAB_RESOLVED",
    ][i % 5]!,
    payload: { action: { type: "WAIT" } },
    cycle: i,
    label: String(i),
  }))
  const states = events.map((_, i) => ({
    sequence: 2 * i,
    board: globalThis.structuredClone(board),
  }))
  states[47]!.board.soldiers[0]!.facing = "RIGHT"
  Object.assign(states[49]!, { outcome: { type: "DRAW" } })
  expect(cinematicStops(states, events).map((s) => s.sequence)).toEqual([
    0, 94, 96, 98,
  ])
  expect(canAnimate({ ...data, states }, 0, 47, "System", false, false)).toBe(
    true,
  )
  expect(canAnimate({ ...data, states }, 0, 49, "System", false, false)).toBe(
    false,
  )
  expect(canAnimate({ ...data, states }, 0, 47, "System", true, false)).toBe(
    false,
  )
  expect(
    cinematicStops(states.slice(0, 2), events).map((s) => s.sequence),
  ).toEqual([0, 2])
})
