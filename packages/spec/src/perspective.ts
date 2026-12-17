import type { LastAction } from "./schemas.js"
import type {
  Action,
  AwarenessCell,
  BoardBounds,
  Direction,
  FullBoardSnapshot,
  Position,
  SoldierSnapshot,
  StrategyInputV119,
  SoldierBrainInputV119,
} from "./types.js"

export type Perspective = "spectator" | "bottom" | "top"
const opposite = {
  UP: "DOWN",
  DOWN: "UP",
  LEFT: "RIGHT",
  RIGHT: "LEFT",
} as const

// A half-turn is its own inverse. The origin belongs to the opening arena,
// even for WALL cells and positions outside the contracted board.
export function halfTurn(opening: BoardBounds) {
  const xSum = opening.minX + opening.maxX,
    ySum = opening.minY + opening.maxY
  const point = ({ x, y }: Position) => ({ x: xSum - x, y: ySum - y })
  const bounds = (b: BoardBounds) => ({
    minX: xSum - b.maxX,
    maxX: xSum - b.minX,
    minY: ySum - b.maxY,
    maxY: ySum - b.minY,
  })
  const direction = (d: Direction) => opposite[d]
  const soldier = (s: SoldierSnapshot): SoldierSnapshot => ({
    ...s,
    position: s.position && point(s.position),
    facing: s.facing && direction(s.facing),
    lastSuccessfulMoveDirection:
      s.lastSuccessfulMoveDirection && direction(s.lastSuccessfulMoveDirection),
  })
  const board = (b: FullBoardSnapshot): FullBoardSnapshot => ({
    bounds: bounds(b.bounds),
    terrainStones: b.terrainStones.map(point),
    soldiers: b.soldiers.map(soldier),
  })
  const cells = (grid: readonly AwarenessCell[]): AwarenessCell[] =>
    grid
      .map((c) => ({
        ...c,
        dx: (0 - c.dx) as AwarenessCell["dx"],
        dy: (0 - c.dy) as AwarenessCell["dy"],
        absoluteX: xSum - c.absoluteX,
        absoluteY: ySum - c.absoluteY,
        ...(c.facing ? { facing: direction(c.facing) } : {}),
      }))
      .reverse()
  const action = (a: Action): Action =>
    a.type === "TURN_TO_STONE" ? a : { ...a, direction: direction(a.direction) }
  const target = (o: { targetX: number; targetY: number; signal: number }) => ({
    targetX: xSum - o.targetX,
    targetY: ySum - o.targetY,
    signal: o.signal,
  })
  const commander = (input: StrategyInputV119): StrategyInputV119 => ({
    ...input,
    startingSide: "bottom",
    board: board(input.board),
    mySoldiers: input.mySoldiers.map(soldier),
    enemySoldiers: input.enemySoldiers.map(soldier),
  })
  // Objectives and memories stay opaque here. Only a validated structured
  // order can enter target(), never a JSON object with similar fields.
  const feedback = (last: LastAction) =>
    last && {
      ...last,
      action: last.action.type === "WAIT" ? last.action : action(last.action),
    }
  const brain = (input: SoldierBrainInputV119): SoldierBrainInputV119 => ({
    ...input,
    startingSide: "bottom",
    ...("boardBounds" in input && {
      boardBounds: bounds(input.boardBounds as BoardBounds),
    }),
    ...("lastAction" in input && {
      lastAction: feedback(input.lastAction as LastAction),
    }),
    self: soldier(input.self),
    awarenessGrid: { cells: cells(input.awarenessGrid.cells) },
  })
  return {
    point,
    bounds,
    direction,
    soldier,
    board,
    cells,
    action,
    target,
    feedback,
    commander,
    brain,
  }
}
