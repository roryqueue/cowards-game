import type { FullBoardSnapshot } from "@cowards/spec"
import type { ReplayReadyDto, ReplayTimelineEntryDto } from "../../types.js"
import { describe, expect, it } from "vitest"
import {
  buildReplayBoardModel,
  getEventCalloutDescriptor,
  describeReplayMoment,
  firstReplayMoments,
  placeReplayCallout,
  replayMomentSoldier,
  ReplayBoardColors,
} from "./replay-board-model.js"

const board: FullBoardSnapshot = {
  bounds: { minX: 0, maxX: 11, minY: 0, maxY: 11 },
  terrainStones: [{ x: 4, y: 5 }],
  soldiers: [
    {
      id: "soldier:bottom:1",
      ownerPlayerId: "player:bottom",
      status: "ACTIVE",
      position: { x: 2, y: 11 },
      facing: "UP",
      lastSuccessfulMoveDirection: "UP",
    },
    {
      id: "soldier:bottom:2",
      ownerPlayerId: "player:bottom",
      status: "FALLEN",
      position: null,
      facing: null,
      lastSuccessfulMoveDirection: "LEFT",
    },
    {
      id: "soldier:top:1",
      ownerPlayerId: "player:top",
      status: "STONE",
      position: { x: 6, y: 3 },
      facing: "DOWN",
      lastSuccessfulMoveDirection: "DOWN",
    },
  ],
}

const movedBoard: FullBoardSnapshot = {
  ...board,
  bounds: { minX: 1, maxX: 10, minY: 1, maxY: 10 },
  soldiers: board.soldiers.map((soldier) =>
    soldier.id === "soldier:bottom:1"
      ? { ...soldier, position: { x: 2, y: 10 } }
      : soldier,
  ),
}

const turnedBoard: FullBoardSnapshot = {
  ...board,
  soldiers: board.soldiers.map((soldier) =>
    soldier.id === "soldier:bottom:1"
      ? { ...soldier, facing: "RIGHT" as const }
      : soldier,
  ),
}

const entry = (
  type: ReplayTimelineEntryDto["type"],
  sequence = 1,
): ReplayTimelineEntryDto => ({
  sequence,
  type,
  label: type,
  privacy: "public",
  context: {},
  payload: {},
})

const data = (states: ReplayReadyDto["states"]): ReplayReadyDto => ({
  status: "ready",
  mode: "public",
  metadata: {
    matchId: "match:board",
    chronicleId: "chronicle:board",
    hash: "hash",
    schemaVersion: "chronicle-v1.4",
    eventCount: 2,
    snapshotCount: 1,
    outcome: { type: "DRAW" },
    bottomPlayerId: "player:bottom",
    topPlayerId: "player:top",
    arenaVariantId: "arena:board",
  },
  projection: {
    schemaVersion: "chronicle-v1.4",
    viewer: { access: "public" },
    reproducibility: {
      matchId: "match:board",
      seed: "seed",
      arenaVariantId: "arena:board",
      arenaVariantVersion: "arena-variant-v1",
      strategyRevisionIds: ["revision:bottom", "revision:top"],
      versions: {
        spec: "spec-v1",
        engine: "engine-v1",
        runtimeJs: "runtime-js-v1",
        chronicle: "chronicle-v1.4",
        strategyRevision: "strategy-revision-v1",
        arenaVariant: "arena-variant-v1",
      },
    },
    events: [],
    snapshots: [],
  },
  timeline: [entry("MATCH_STARTED", 0), entry("CONTRACTION_RESOLVED", 1)],
  states,
  initialSequence: 0,
})

const staticData = data([
  { sequence: 0, board },
  { sequence: 1, board },
])

const movingData = data([
  { sequence: 0, board },
  { sequence: 1, board: movedBoard },
])

describe("replay board model", () => {
  it("describes active, stone, fallen, terrain, bounds, and contraction distinctly", () => {
    const model = buildReplayBoardModel(staticData, 1, "soldier:bottom:1")

    expect(model.bounds.contractionActive).toBe(true)
    expect(model.bounds.contractionStroke).toBe(ReplayBoardColors.terrain)
    expect(model.terrain[0]).toMatchObject({
      fill: ReplayBoardColors.terrain,
      shape: "terrain-square",
      texture: "hatched",
    })
    expect(
      model.soldiers.find((soldier) => soldier.status === "ACTIVE"),
    ).toMatchObject({
      fill: ReplayBoardColors.ownerBottom,
      shape: "active-circle",
      texture: "solid",
      selected: true,
    })
    expect(
      model.soldiers.find((soldier) => soldier.status === "STONE"),
    ).toMatchObject({
      fill: ReplayBoardColors.stone,
      ownerFill: ReplayBoardColors.ownerTop,
      shape: "stone-diamond",
      texture: "cracked",
    })
    expect(
      model.soldiers.find((soldier) => soldier.status === "FALLEN"),
    ).toMatchObject({
      position: null,
      shape: "fallen-x",
      texture: "absent",
    })
  })

  it("keeps owner badge numbers stable within each owner", () => {
    const model = buildReplayBoardModel(staticData, 0, null)

    expect(
      model.soldiers
        .filter((soldier) => soldier.owner === "player:bottom")
        .map((soldier) => soldier.badgeNumber),
    ).toEqual([1, 2])
    expect(
      model.soldiers
        .filter((soldier) => soldier.owner === "player:top")
        .map((soldier) => soldier.badgeNumber),
    ).toEqual([1])
  })

  it("maps major event callouts to the UI contract colors", () => {
    expect(getEventCalloutDescriptor(entry("BACKSTAB_RESOLVED"))).toMatchObject(
      { variant: "backstab", color: "#d1403f" },
    )
    expect(getEventCalloutDescriptor(entry("PUSH_RESOLVED"))).toMatchObject({
      variant: "push",
      color: "#b8872c",
    })
    expect(getEventCalloutDescriptor(entry("SOLDIER_FELL"))).toMatchObject({
      variant: "fall",
      color: "#6e5acb",
    })
    expect(getEventCalloutDescriptor(entry("RUNTIME_VIOLATION"))).toMatchObject(
      { variant: "runtime-violation", color: "#b42318" },
    )
  })

  it("keeps the original arena while shrinking playable contraction bounds", () => {
    const model = buildReplayBoardModel(movingData, 1, null)

    expect(model.arenaBounds).toMatchObject({
      minX: 0,
      maxX: 11,
      minY: 0,
      maxY: 11,
    })
    expect(model.bounds).toMatchObject({
      minX: 1,
      maxX: 10,
      minY: 1,
      maxY: 10,
      previousMinX: 0,
      previousMaxX: 11,
      previousMinY: 0,
      previousMaxY: 11,
      contractionActive: true,
    })
  })

  it("derives soldier movement from previous and current board states", () => {
    const model = buildReplayBoardModel(movingData, 1, "soldier:bottom:1")
    const mover = model.soldiers.find(
      (soldier) => soldier.id === "soldier:bottom:1",
    )

    expect(mover).toMatchObject({
      previousPosition: { x: 2, y: 11 },
      position: { x: 2, y: 10 },
      transition: "move",
    })
  })

  it("derives turn motion from previous and current facing", () => {
    const model = buildReplayBoardModel(
      data([
        { sequence: 0, board },
        { sequence: 1, board: turnedBoard },
      ]),
      1,
      "soldier:bottom:1",
    )
    const turned = model.soldiers.find(
      (soldier) => soldier.id === "soldier:bottom:1",
    )

    expect(turned).toMatchObject({
      previousFacing: "UP",
      facing: "RIGHT",
      motion: "turn",
    })
  })

  it("infers spatial callouts from event payload ids and board states", () => {
    const pushed = getEventCalloutDescriptor(
      {
        ...entry("PUSH_RESOLVED"),
        payload: {
          soldierId: "soldier:bottom:1",
          targetSoldierId: "soldier:top:1",
          pushedOffBoard: false,
        },
      },
      board,
      movedBoard,
    )

    expect(pushed).toMatchObject({
      variant: "push",
      from: { x: 6, y: 3 },
      to: { x: 6, y: 3 },
    })
  })
})

describe("callout placement", () => {
  it.each([19.25, 25, 48])(
    "keeps Backstab and Push labels close without covering either Soldier at %spx per cell",
    (cellSize) => {
      const area = {
        originX: 18,
        originY: 18,
        boardWidth: cellSize * 12,
        boardHeight: cellSize * 12,
        cellSize,
      }
      const center = (x: number, y: number) => ({
        x: area.originX + (x + 0.5) * cellSize,
        y: area.originY + (y + 0.5) * cellSize,
      })
      for (const { anchor, occupied, width } of [
        {
          // Attacker directly above its victim on the bottom edge.
          anchor: center(2, 10.5),
          occupied: [center(2, 10), center(2, 11), center(1, 11)],
          width: 78,
        },
        {
          // Side Push near the top edge, with a blocked row above it.
          anchor: center(5.5, 1),
          occupied: [
            center(7, 1),
            center(6, 1),
            center(5, 1),
            center(6, 0),
            center(6, 2),
          ],
          width: 54,
        },
      ]) {
        const height = 28
        const point = placeReplayCallout(
          anchor,
          { width, height },
          area,
          occupied,
        )!
        expect(point).not.toBeNull()
        expect(point.x - width / 2).toBeGreaterThanOrEqual(area.originX)
        expect(point.x + width / 2).toBeLessThanOrEqual(
          area.originX + area.boardWidth,
        )
        expect(point.y - height / 2).toBeGreaterThanOrEqual(area.originY)
        expect(point.y + height / 2).toBeLessThanOrEqual(
          area.originY + area.boardHeight,
        )
        expect(Math.hypot(point.x - anchor.x, point.y - anchor.y)).toBeLessThan(
          cellSize * 3,
        )
        for (const p of occupied) {
          expect(
            Math.abs(p.x - point.x) >= (width + cellSize) / 2 ||
              Math.abs(p.y - point.y) >= (height + cellSize) / 2,
          ).toBe(true)
        }
      }
    },
  )
  it("omits the label when the board is crowded or narrower than the text", () => {
    const area = {
      originX: 0,
      originY: 0,
      boardWidth: 60,
      boardHeight: 60,
      cellSize: 20,
    }
    const anchor = { x: 30, y: 30 }
    expect(
      placeReplayCallout(anchor, { width: 50, height: 28 }, area, [anchor]),
    ).toBeNull()
    expect(
      placeReplayCallout(anchor, { width: 78, height: 28 }, area, []),
    ).toBeNull()
  })
})

describe("contact review", () => {
  it("jumps by public timeline index, ignoring blocked and absent events", () => {
    const moments = firstReplayMoments({
      ...staticData,
      timeline: [
        entry("MATCH_STARTED", 0),
        entry("PUSH_BLOCKED", 12),
        entry("MOVE_ADVANCED", 17),
        entry("MOVE_ADVANCED", 23),
      ],
    })
    expect(moments.map(({ index }) => index)).toEqual([2, -1, -1])
    expect(describeReplayMoment(staticData, entry("PUSH_BLOCKED"))).toContain(
      "without an Advance",
    )
    expect(describeReplayMoment(movingData, entry("MOVE_ADVANCED"))).toContain(
      "during its own Activation",
    )
  })

  it("follows the pushed Soldier and distinguishes a fall from a blocked Push", () => {
    const push = {
      ...entry("PUSH_RESOLVED"),
      payload: {
        soldierId: "soldier:bottom:1",
        targetSoldierId: "soldier:top:1",
        pushedOffBoard: true,
      },
    }
    expect(replayMomentSoldier(push)).toBe("soldier:top:1")
    const previous = {
      ...board,
      soldiers: [
        { ...board.soldiers[0]!, position: { x: 2, y: 1 } },
        {
          ...board.soldiers[2]!,
          position: { x: 2, y: 0 },
          status: "ACTIVE" as const,
          facing: "LEFT" as const,
        },
      ],
    }
    const replay = data([
      { sequence: 0, board: previous },
      {
        sequence: 1,
        board: {
          ...previous,
          soldiers: [
            previous.soldiers[0]!,
            {
              ...previous.soldiers[1]!,
              position: null,
              status: "FALLEN" as const,
            },
          ],
        },
      },
    ])
    expect(describeReplayMoment(replay, push)).toContain("off the board")
    expect(describeReplayMoment(replay, push)).toContain(
      "Being pushed clears move history and earns no credit",
    )
  })

  it("explains the first recorded victim from the pre-scan board", () => {
    const victim = board.soldiers[0]!
    const attacker = {
      ...board.soldiers[2]!,
      status: "ACTIVE" as const,
      position: { x: 2, y: 10 },
    }
    const previous = {
      ...board,
      soldiers: [{ ...victim, facing: "DOWN" as const }, attacker],
    }
    const result = {
      ...board,
      soldiers: [
        { ...victim, status: "STONE" as const, facing: null },
        attacker,
      ],
    }
    const replay = data([
      { sequence: 0, board: previous },
      { sequence: 1, board: result },
    ])
    const event = {
      ...entry("BACKSTAB_RESOLVED"),
      payload: {
        boundary: "cycle-start",
        pairs: [{ attackerId: attacker.id, victimId: victim.id }],
      },
    }
    expect(replayMomentSoldier(event)).toBe(victim.id)
    expect(describeReplayMoment(replay, event, true)).toContain("faces down")
    expect(describeReplayMoment(replay, event)).toContain(
      "directly behind it at Cycle start",
    )
    expect(describeReplayMoment(replay, event)).toContain("became STONE")
  })
})
