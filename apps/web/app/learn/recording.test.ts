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
