import { expect, it } from "vitest"
import { firstRecording } from "./recording.js"
it("keeps the verified Smoke recording public, aligned and addressable", () => {
  const data = firstRecording({ sequence: 476 })
  if (data.status !== "ready") throw Error(data.message)
  expect(data.mode).toBe("public")
  expect(data.metadata.hash).toBe(
    "151ace84dc7235d9e32651f1fb4c6f407e51b0e1ed4c60edd24f572c11bb5104",
  )
  expect(data.states).toHaveLength(1058)
  expect(data.states.map((s) => s.sequence)).toEqual(
    data.timeline.map((s) => s.sequence),
  )
  expect(data.timeline[data.initialSequence]?.type).toBe("PUSH_RESOLVED")
  expect(data.states[475]?.board).not.toEqual(data.states[476]?.board)
  expect(data.states.at(-1)?.outcome).toEqual(data.metadata.outcome)
  expect(JSON.stringify(data)).not.toMatch(
    /strategySource|soldierMemory|strategyMemory|objectivePayload|awarenessGrid|ownerPrivate|rawRuntimeDetails/i,
  )
  expect(firstRecording({ sequence: 99999 })).toMatchObject({
    initialSequence: 0,
  })
})

it("the trained Smoke showcase has an edge Push, no walk-offs and a stable public timeline", () => {
  const data = firstRecording({ sequence: 938 }, "trained")
  if (data.status !== "ready") throw Error(data.message)
  expect(data.metadata.hash).toBe(
    "8e79232eb5c0f57a516e18c68cff28878b13f9f633e43782fdb350af882649e1",
  )
  expect(data.states.map((s) => s.sequence)).toEqual(
    data.timeline.map((e) => e.sequence),
  )
  expect(data.projection.viewer.access).toBe("public")
  expect(data.states.at(-1)?.outcome).toEqual(data.metadata.outcome)
  expect(data.timeline[data.initialSequence]).toMatchObject({
    type: "PUSH_RESOLVED",
    payload: {
      soldierId: "top-soldier-7",
      targetSoldierId: "bottom-soldier-5",
      pushedOffBoard: true,
    },
  })
  expect(JSON.stringify(data)).not.toMatch(
    /MOVED_OFF_BOARD|trainedStep|strategySource|soldierMemory|strategyMemory|objectivePayload|awarenessGrid|ownerPrivate|rawRuntimeDetails/i,
  )
})
