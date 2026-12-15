import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { execFileSync } from "node:child_process"
import {
  BOTTOM_STARTING_POSITIONS,
  TOP_STARTING_POSITIONS,
  CANDIDATE_RUNTIME_V119_SEMANTIC_TUPLE_RECORD,
  COMPATIBILITY_VERSIONS,
  defaultRuntimeMetadata,
} from "@cowards/spec"
import { trainedStrategy } from "../../packages/persistence/src/soldier-training.ts"
import { structuredExamples } from "../../packages/persistence/src/workshop-practice-templates.ts"
import {
  digest,
  identity,
  modes,
  schedule,
} from "../balance/counterplay/schedule.mjs"

export const hash = (value) => digest(JSON.stringify(value))
export const seats = ["alpha", "beta"]
export const limit = 45 * 60_000
export const opponent = trainedStrategy("cautious")
export const settings = modes.E
export const legacyBrief = "2.4.1"
export const brief = "2.5.0"
export const soldiers = [
  BOTTOM_STARTING_POSITIONS,
  TOP_STARTING_POSITIONS,
].flatMap((positions, i) =>
  positions.map((position, j) => ({
    id: (i ? "top" : "bottom") + "-soldier-" + (j + 1),
    position,
    facing: i ? "DOWN" : "UP",
    status: "ACTIVE",
  })),
)
export const matrix = (stage) =>
  schedule(
    stage === "final" ? ["alpha-beta"] : ["alpha-cautious", "beta-cautious"],
    ["E"],
  ).map((row) => ({
    ...row,
    stage,
    key: stage + "-" + row.group.replace("-cautious", ""),
  }))
export function plan(stage, entries) {
  const hashes = { cautious: digest(opponent) }
  for (const seat of seats) hashes[seat] = entries[seat].sha
  assert.equal(
    new Set(Object.values(hashes)).size,
    3,
    "Duplicate entrant or practice opponent",
  )
  assert.notEqual(
    entries.alpha.alias.toLowerCase(),
    entries.beta.alias.toLowerCase(),
    "Duplicate alias",
  )
  return matrix(stage).map((row) => ({
    ...row,
    match: identity(row, { [settings.orders]: hashes }),
  }))
}
export function images() {
  return execFileSync(
    "docker",
    [
      "image",
      "inspect",
      "--format",
      "{{.Id}}",
      "cowards-practice-compiler:v1.39.2",
      "cowards-practice-runtime:v1.39.2",
    ],
    { env: { PATH: process.env.PATH }, encoding: "utf8", timeout: 10000 },
  )
    .trim()
    .split("\n")
}
export function packet(version = brief) {
  assert([legacyBrief, brief].includes(version))
  const types = readFileSync("packages/spec/src/types.ts", "utf8")
  const part = (a, b) => types.slice(types.indexOf(a), types.indexOf(b))
  const declarations =
    part("export type JsonPrimitive", "export interface Soldier {") +
    part("export type AwarenessCellContents", "export type StrategyInput =") +
    part(
      "export interface ActivationOrder",
      "export type SoldierBrainInput =",
    ) +
    part(
      "export interface SoldierBrainResult",
      "export const RUNTIME_VIOLATION_TYPES",
    )
  const original = readFileSync("docs/exhibition-brief.md", "utf8")
  const instructions =
    version === legacyBrief
      ? original
      : readFileSync("docs/exhibition-author.md", "utf8") +
        "\n" +
        original.slice(original.indexOf("## Play"))
  return {
    "brief.md": instructions,
    "interface.d.ts": declarations.replaceAll(
      "objective?: JsonValue",
      "objective?: {targetX:number; targetY:number; signal:number}",
    ),
    "example.ts": structuredExamples.typescript,
  }
}
export function protocol(version = brief) {
  return {
    brief: version,
    packetHash: hash(packet(version)),
    settings,
    opponent: digest(opponent),
    soldiers,
    versions: COMPATIBILITY_VERSIONS,
    tuple: CANDIDATE_RUNTIME_V119_SEMANTIC_TUPLE_RECORD.tuple,
    runtime: defaultRuntimeMetadata("typescript"),
    node: process.version,
    lock: digest(readFileSync("pnpm-lock.yaml")),
    limit,
    scoring: {
      W: 1,
      D: 0.5,
      L: 0,
      arenaWeights: [0.5, 0.5],
      group: 4,
      exclude: "missing, failure or violation",
    },
    repeats: ["initial-alpha-smoke-0", "final-alpha-beta-standard-cross-3"],
  }
}
export function fixture(seat, stage) {
  const source =
    seat === "alpha"
      ? structuredExamples.typescript
      : trainedStrategy("reckless")
  const [from, to] =
    seat === "alpha"
      ? ["signal: 1", "signal: 2"]
      : ['"pressure": 6', '"pressure": -5']
  assert.equal(source.split(from).length, 2)
  return {
    source: stage === "initial" ? source : source.replace(from, to),
    meta: {
      alias: seat === "alpha" ? "Scout" : "Reckless",
      track: "fixture",
      model: "n/a",
      settings: "scripted",
      tools: "local text substitution",
      usage: "0 prompts / 0 tokens",
      intervention:
        stage === "initial" ? "Workshop example" : from + " → " + to,
    },
  }
}
