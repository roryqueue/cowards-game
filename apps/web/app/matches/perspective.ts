import { halfTurn, type Perspective } from "@cowards/spec/perspective"
import {
  revisionCoordinates,
  revisionOrders,
} from "@cowards/spec/local-settings"
import {
  LastActionSchema,
  SoldierClockSchema,
  CoveredSoldierBrainInputV1Schema,
  StructuredObjectiveV1Schema,
  type JsonValue,
  type Direction,
} from "@cowards/spec"
import type { ReplayReadyDto } from "./types.js"

export function programFrame(data: ReplayReadyDto, author: string) {
  const top = data.metadata.topPlayerId === author
  const id =
    data.projection.reproducibility.strategyRevisionIds[top ? 1 : 0] ?? ""
  const coordinateMode = revisionCoordinates(id)
  const perspective: Perspective =
    coordinateMode === "global-v1" ? "spectator" : top ? "top" : "bottom"
  return { coordinateMode, perspective }
}

function object(v: JsonValue | undefined): v is Record<string, JsonValue> {
  return !!v && typeof v === "object" && !Array.isArray(v)
}

// Only project validated replay data. Never reconstruct from these display
// copies or traverse arbitrary JSON belonging to the program.
export function replayView(
  data: ReplayReadyDto,
  view: Perspective,
): ReplayReadyDto {
  if (view !== "top" || !data.states.length) return data
  const turn = halfTurn(data.states[0]!.board.bounds)
  const cache = new Map<
    Parameters<typeof turn.board>[0],
    ReturnType<typeof turn.board>
  >()
  function board(b: Parameters<typeof turn.board>[0]) {
    let display = cache.get(b)
    if (!display) {
      display = turn.board(b)
      cache.set(b, display)
    }
    return display
  }
  function payload(p: JsonValue): JsonValue {
    if (!object(p)) return p
    const result = { ...p }
    if (typeof p.direction === "string")
      result.direction = turn.direction(p.direction as Direction)
    if (object(p.action) && typeof p.action.direction === "string")
      result.action = {
        ...p.action,
        direction: turn.direction(p.action.direction as Direction),
      }
    if (object(p.bounds))
      result.bounds = turn.bounds(p.bounds as Parameters<typeof turn.bounds>[0])
    for (const key of [
      "from",
      "fromPosition",
      "start",
      "to",
      "toPosition",
      "end",
      "position",
    ]) {
      const point = p[key]
      if (
        object(point) &&
        typeof point.x === "number" &&
        typeof point.y === "number"
      )
        result[key] = turn.point({ x: point.x, y: point.y })
    }
    return result
  }
  const section = data.projection.ownerPrivate
  const projection = {
    ...data.projection,
    events: data.projection.events.map((e) => ({
      ...e,
      payload: payload(e.payload),
    })),
    snapshots: data.projection.snapshots.map((s) => ({
      ...s,
      board: board(s.board),
    })),
  }
  if (section && object(section.data)) {
    const rows = { ...section.data }
    const structured =
      revisionOrders(
        projection.reproducibility.strategyRevisionIds[1] ?? "",
      ) === "structured-v1"
    for (const e of data.timeline) {
      if (
        e.type !== "AWARENESS_GRID_OBSERVED" ||
        e.context.actingPlayerId !== section.playerId
      )
        continue
      const ref = "private:event:" + e.sequence,
        row = rows[ref]
      if (!object(row)) continue
      const grid =
        CoveredSoldierBrainInputV1Schema.shape.awarenessGrid.safeParse(
          row.awarenessGrid,
        )
      const target =
        structured &&
        StructuredObjectiveV1Schema.safeParse(row.objectivePayload)
      const last = LastActionSchema.safeParse(row.lastAction)
      const clock = SoldierClockSchema.safeParse(row.clock)
      rows[ref] = {
        ...row,
        ...(last.success && { lastAction: turn.feedback(last.data) }),
        ...(clock.success && {
          clock: {
            ...clock.data,
            boardBounds: turn.bounds(clock.data.boardBounds),
          },
        }),
        ...(grid.success
          ? {
              awarenessGrid: {
                cells: turn.cells(grid.data.cells).map((c) => ({ ...c })),
              },
            }
          : {}),
        ...(target && target.success
          ? { objectivePayload: turn.target(target.data) }
          : {}),
      } as JsonValue
    }
    projection.ownerPrivate = { ...section, data: rows }
  }
  return {
    ...data,
    projection,
    timeline: data.timeline.map((e) => ({ ...e, payload: payload(e.payload) })),
    states: data.states.map((s) => ({ ...s, board: board(s.board) })),
  }
}
