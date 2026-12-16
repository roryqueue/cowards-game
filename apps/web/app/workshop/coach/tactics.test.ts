import { expect, it } from "vitest"
import { trainedStrategy } from "../../../../../packages/persistence/src/soldier-training.js"
import { brief, tactics } from "./tactics.js"
import type { Note } from "./team.js"

it("changes one weight only in exact trained examples", () => {
  for (const style of ["cautious", "reckless"] as const) {
    const source = trainedStrategy(style),
      examples = [{ source, id: "template:" + style, label: style }]
    const options = tactics("typescript", source, examples)
    expect(options).toHaveLength(2)
    for (const edit of options) {
      expect(
        edit.source.replace(
          '"' + edit.key + '": ' + edit.to,
          '"' + edit.key + '": ' + edit.from,
        ),
      ).toBe(source)
      expect(tactics("typescript", edit.source, examples)).toEqual([])
    }
    expect(tactics("typescript", source + " ", examples)).toEqual([])
    expect(tactics("python", source, examples)).toEqual([])
  }
})
it("formats the preview from explicit fields and opts in to source only", () => {
  const note = {
    opening: {
      revision: "r",
      arena: "Smoke",
      opponent: "reckless",
      opponentRevision: "v",
    },
    moment: {
      sequence: 15,
      fact: "Blue 3 fell",
      soldierMemory: "secret",
      objectivePayload: "secret",
    },
    strategyMemory: "secret",
    instruction: "Escape earlier",
    measure: "Blue falls",
    cells: "secret",
    token: "secret",
    source: "secret",
  } as unknown as Note
  const preview = brief(note, "rust")
  expect(preview).toContain("Blue 3 fell")
  expect(preview).toContain("input.startingSide")
  expect(preview).toContain("null StrategyMemory per player")
  expect(preview).toContain("null SoldierMemory per Soldier")
  expect(preview).not.toContain("secret")
  expect(brief(note, "rust", "my own source")).toContain("my own source")
})
