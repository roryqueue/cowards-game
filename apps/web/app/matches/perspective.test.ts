import { describe, expect, it } from "vitest"
import { firstRecording } from "../learn/recording.js"
import { programFrame, replayView } from "./perspective.js"
import { queryReplay } from "../workshop/replay-query.js"
import { replayWindow } from "../workshop/replay-window.js"

describe("a camera projects one reconstructed Chronicle", () => {
  it("preserves a historical recording through contraction and a second half-turn", () => {
    const data = firstRecording(undefined, "trained")
    if (data.status !== "ready") throw Error("Missing recording")
    const canonical = JSON.stringify(data)
    const top = replayView(data, "top")
    expect(programFrame(data, data.metadata.topPlayerId)).toEqual({
      coordinateMode: "global-v1",
      perspective: "spectator",
    })
    expect(replayView(data, "bottom")).toBe(data)
    expect(
      top.states[0]!.board.soldiers.find((s) => s.id === "top-soldier-1"),
    ).toMatchObject({ position: { x: 9, y: 11 }, facing: "UP" })
    expect(top.states[1076]!.board.bounds.minX).toBeGreaterThan(
      top.states[1075]!.board.bounds.minX,
    )
    expect(replayView(top, "top")).toStrictEqual(data)
    expect(JSON.stringify(data)).toBe(canonical)
  })
  it("keeps resolved directions, Soldier IDs, sequences and before/after boards aligned", () => {
    const data = firstRecording()
    if (data.status !== "ready") throw Error("Missing recording")
    const base = {
      matchId: data.metadata.matchId,
      eventType: "MOVE_ADVANCED",
      limit: 24,
      offset: 0,
    } as const
    const bottom = queryReplay(data, { ...base, direction: "DOWN" })
    const top = queryReplay(data, {
      ...base,
      direction: "UP",
      perspective: "top",
    })
    expect(top.total).toBeGreaterThan(0)
    expect(top.events).toEqual(
      bottom.events.map((e) => ({ ...e, direction: "UP" })),
    )
    const hit = top.events[0]!
    const window = replayWindow(data, hit.sequence, "top")!
    const before = window.before!.soldiers.find((s) => s.id === hit.soldier)!
    const after = window.after.soldiers.find((s) => s.id === hit.soldier)!
    expect(after.position).toEqual({
      x: before.position!.x,
      y: before.position!.y - 1,
    })
    expect(after.facing).toBe("UP")
    expect(JSON.stringify(window)).not.toMatch(
      /awarenessGrid|objectivePayload|soldierMemory|strategyMemory/,
    )
  })
})
