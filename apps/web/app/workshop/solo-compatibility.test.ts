import { expect, it } from "vitest"
import { firstRecording } from "../learn/recording.js"
import { previousSolo, rematchNotice } from "./solo-compatibility.js"
import type { SoloRun } from "./types.js"

function recordedOpponent(version: "original" | "trained") {
  const replay = firstRecording(undefined, version)
  if (replay.status !== "ready") throw Error("Missing Smoke recording")
  return replay.projection.reproducibility.strategyRevisionIds[1]!
}
const original = recordedOpponent("original")
const trained = recordedOpponent("trained")
const opponents = [
  { id: "opponent:reckless" as const, label: "Reckless", revisionId: trained },
]

function run(key: string, opponent: string | null, settings = ""): SoloRun {
  return {
    arena: "Smoke",
    revisionId:
      "strategy-revision:workshop:typescript:" + settings + key.repeat(64),
    summary: {
      ...(opponent
        ? {
            opponentRevisionId: opponent.replace(
              "strategy-revision:",
              "strategy-revision:" + settings,
            ),
          }
        : {}),
      seed: "seed:smoke:001:practice",
      initialInitiative: "first",
      matchSetId: key,
      matchCount: 1,
      status: "complete",
      scoring: { complete: true, degraded: false, rankings: [] },
      matches: [
        {
          matchId: "match:" + key + ":0",
          bottomPlayerId: "player:workshop-local",
          topPlayerId: "player:opponent:reckless",
          status: "complete",
          hasReplay: true,
        },
      ],
    },
  }
}

it("looks past newer seed opponents and prefers a matching setup over a settings comparison", () => {
  const current = run("a", trained)
  const seed = run("b", original)
  const cross = run("c", trained, "structured-v1:stone-cover-v1:")
  const older = run("d", trained)
  expect(previousSolo(current, [seed, cross, older])).toBe(older)
  expect(previousSolo(current, [seed, cross])).toBe(cross)
  expect(
    previousSolo(seed, [current, cross, run("e", original)])?.revisionId,
  ).toContain("e".repeat(64))
  expect(rematchNotice(seed, opponents)).toContain(
    "different Reckless Strategy",
  )
  expect(rematchNotice(cross, opponents)).toBe("")
})

it("does not promise a comparison on name alone or infer a missing opponent", () => {
  const current = run("a", trained)
  const unknown = run("b", null)
  const other = run("c", trained)
  other.summary.matches[0]!.topPlayerId = "player:opponent:cautious"
  const failed = run("d", trained)
  failed.summary.status = "failed_system"
  const mismatched = run("e", trained, "structured-v1:")
  mismatched.summary.opponentRevisionId = trained
  expect(
    previousSolo(current, [
      run("b", original),
      run("b", original, "stone-cover-v1:"),
      unknown,
      other,
      failed,
      mismatched,
      run("f", "strategy-revision:bad"),
      run("a", trained),
      { ...run("c", trained), arena: "Standard Cross" },
    ]),
  ).toBeUndefined()
  expect(previousSolo(unknown, [current])).toBeUndefined()
  expect(rematchNotice(unknown, opponents)).toContain("unknown")
})

it("matches personal opponents only by exact revision, side and initiative", () => {
  const a = run("a", null),
    b = run("b", null)
  for (const entry of [a, b]) {
    entry.summary.matches[0]!.topPlayerId = "player:opponent:personal"
    entry.summary.opponentRevisionId = a.revisionId
    entry.summary.initialInitiative = "second"
    entry.summary.seed = "seed:smoke:001:practice1"
  }
  expect(previousSolo(b, [a])).toBe(a)
  expect(rematchNotice(a, opponents)).toBe("")
  for (const change of [
    { opponentRevisionId: b.revisionId },
    { initialInitiative: "first" as const },
    { seed: "seed:smoke:001:practice" },
    { opponentRevisionId: "bad" },
  ]) {
    expect(
      previousSolo(b, [{ ...a, summary: { ...a.summary, ...change } }]),
    ).toBeUndefined()
  }
})
