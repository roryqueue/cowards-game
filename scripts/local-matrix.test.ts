import { spawn, type ChildProcess } from "node:child_process"
import { randomBytes } from "node:crypto"
import { once } from "node:events"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { listPracticeTemplates } from "@cowards/persistence/workshop"
import { createReplay, projectPublicChronicle } from "@cowards/replay"
import {
  BOTTOM_STARTING_POSITIONS,
  TOP_STARTING_POSITIONS,
  CANONICAL_ARENA_CATALOG_V1_37,
  StrategyRevisionSchema,
  ChronicleSchema,
  duelSlot,
  type StrategyRevision,
} from "@cowards/spec"
const token = randomBytes(32).toString("hex")
let service: ChildProcess
let endpoint: string
async function post(path: string, body: unknown, authenticated = true) {
  const response = await globalThis.fetch(endpoint + path, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(authenticated ? { "x-cowards-private-artifact-token": token } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(150000),
  })
  expect(response.status, path).toBe(200)
  return (await response.json()) as Record<string, unknown>
}
const validatePracticeSource = (input: Record<string, unknown>) =>
  post("/validate-strategy", input)
async function executePractice(input: ReturnType<typeof request>) {
  const result = await post("/local/execute-match", input)
  expect(result.ok).toBe(true)
  return ChronicleSchema.parse(result.chronicle)
}

const languages = ["rust", "zig", "python", "typescript"] as const
type Language = (typeof languages)[number]
const revisions = new Map<Language, StrategyRevision>()
const arenas = CANONICAL_ARENA_CATALOG_V1_37.arenas.filter(
  (a) => a.schedulable && a.status === "active",
)
const pairs = languages.flatMap((a, i) =>
  languages.slice(i).map((b) => ({ a, b })),
)

function request(
  a: Language,
  b: Language,
  arena: (typeof arenas)[number],
  index: number,
  roster = revisions,
  cover = "",
) {
  const slot = duelSlot(index)
  const prefix =
    (roster === revisions ? "revision:" : "revision:structured-v1:") + cover
  const seatA = { ...roster.get(a)!, id: prefix + "first:" + a }
  const seatB = { ...roster.get(b)!, id: prefix + "second:" + b }
  const [bottom, top] =
    slot.bottomPlayerId === "player:duel:a" ? [seatA, seatB] : [seatB, seatA]
  return {
    contractVersion: "local-workshop-v4",
    requestId: "matrix:local",
    match: {
      matchId:
        "match:match-set:workshop:practice:duel-v1:00000000-aaaa-bbbb-cccc-000000000001:" +
        index,
      seed: slot.seed,
      arenaVariant: {
        id: arena.id,
        name: arena.name,
        initialBounds: arena.initialBounds,
        terrainStones: arena.terrainStones,
      },
      bottomPlayerId: slot.bottomPlayerId,
      topPlayerId: slot.topPlayerId,
      bottomStrategyRevisionId: bottom.id,
      topStrategyRevisionId: top.id,
    },
    strategies: { bottom, top },
  }
}

function checkBoards(
  input: ReturnType<typeof request>,
  arena: (typeof arenas)[number],
  visible: ReturnType<typeof projectPublicChronicle>,
) {
  const board = visible.snapshots[0]!.board
  expect(board.bounds).toEqual(arena.initialBounds)
  expect(board.terrainStones).toHaveLength(arena.terrainStones.length)
  expect(board.terrainStones).toEqual(
    expect.arrayContaining([...arena.terrainStones]),
  )
  for (const [player, starts] of [
    [input.match.bottomPlayerId, BOTTOM_STARTING_POSITIONS],
    [input.match.topPlayerId, TOP_STARTING_POSITIONS],
  ] as const) {
    const soldiers = board.soldiers.filter(
      (s) => s.ownerPlayerId === player && s.status === "ACTIVE",
    )
    expect(soldiers).toHaveLength(starts.length)
    expect(soldiers.map((s) => s.position)).toEqual(
      expect.arrayContaining([...starts]),
    )
  }
  for (const { board } of visible.snapshots) {
    const { minX, maxX, minY, maxY } = board.bounds
    for (const p of [
      ...board.soldiers.map((s) => s.position),
      ...board.terrainStones,
    ]) {
      if (!p) continue
      expect(p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY).toBe(
        true,
      )
    }
  }
}

describe.runIf(process.env.COWARDS_RUN_PRACTICE_MATRIX === "1")(
  "Docker Workshop matrix",
  () => {
    afterAll(() => {
      service?.kill()
    })
    beforeAll(async () => {
      service = spawn(
        process.execPath,
        [
          "--import",
          "tsx",
          "--input-type=module",
          "--eval",
          `
        import {createPracticeServer} from "./apps/runtime-service/src/local.ts"
        const server=createPracticeServer()
        server.listen(0,"127.0.0.1",()=>process.send(server.address().port))
        process.on("disconnect",()=>process.exit())
      `,
        ],
        {
          stdio: ["ignore", "ignore", "inherit", "ipc"],
          env: {
            PATH: process.env.PATH,
            HOME: process.env.HOME,
            COWARDS_LOCAL_WORKSHOP: "1",
            COWARDS_RUNTIME_SERVICE_PRIVATE_ARTIFACT_TOKEN: token,
          },
        },
      )
      const [port] = await Promise.race([
        once(service, "message"),
        once(service, "exit").then(() => {
          throw new Error("Practice service stopped")
        }),
      ])
      endpoint = "http://127.0.0.1:" + port

      expect(arenas).toHaveLength(2)
      expect(pairs).toHaveLength(10)
      const templates = listPracticeTemplates()
      for (const sourceFormat of languages) {
        const source = templates.find(
          (t) => t.sourceFormat === sourceFormat,
        )!.source
        const result = await validatePracticeSource({
          sourceFormat,
          source,
          includePrivateArtifact: true,
        })
        expect(result.ok, sourceFormat).toBe(true)
        const checked = StrategyRevisionSchema.parse({
          ...result,
          id: "revision:" + sourceFormat,
          source,
        })
        expect(checked.metadata.tags).toContain("local-practice")
        expect(checked.metadata.tags).not.toContain("counted")
        revisions.set(sourceFormat, checked)
        expect(
          JSON.stringify(
            await validatePracticeSource({ sourceFormat, source }),
          ),
        ).not.toContain("bytesBase64")
      }
    }, 220000)
    it("runs frozen revisions under v4 across every mixed pairing", async () => {
      for (const [n, { a, b }] of pairs.filter((p) => p.a !== p.b).entries()) {
        const arena = arenas[n % arenas.length]!
        const input = request(a, b, arena, n % 4)
        const old = {
          spec: "cowards-rules-v1.4",
          engine: "engine-kernel-v1.37-candidate-1",
        }
        const top = input.strategies.top
        top.engineCompatibility = old
        top.validation = { ...top.validation, engineCompatibility: old }
        const original = JSON.stringify(input.strategies)
        const run = await executePractice(input)
        expect(run.reproducibility.versions.spec).toBe("cowards-rules-v4.0.0")
        expect(createReplay(run).ok).toBe(true)
        expect(run.events.some((e) => e.type === "RUNTIME_VIOLATION")).toBe(
          false,
        )
        checkBoards(input, arena, projectPublicChronicle(run))
        expect(JSON.stringify(input.strategies)).toBe(original)
      }
    }, 900000)
    it("runs identical Structured orders through all four guest protocols", async () => {
      const scouts = new Map<Language, StrategyRevision>()
      for (const sourceFormat of languages) {
        const template = listPracticeTemplates().find(
          (t) => t.sourceFormat === sourceFormat,
        )!.structuredSource!
        // Equivalent JSON numbers and a different key order in each guest.
        const source = template
          .replace(
            "targetX: 5, targetY: 5, signal: 1",
            "signal: -0, targetY: 5.0, targetX: 5e0",
          )
          .replace(
            '"targetX": 5, "targetY": 5, "signal": 1',
            '"signal": -0.0, "targetY": 5e0, "targetX": 5',
          )
          .replace(
            '"targetX":5,"targetY":5,"signal":1',
            '"targetY":5e0,"signal":-0,"targetX":5.0',
          )
          .replace(
            String.raw`\"targetX\":5,\"targetY\":5,\"signal\":1`,
            String.raw`\"signal\":-0.0,\"targetX\":5e0,\"targetY\":5`,
          )
        expect(source).not.toBe(template)
        const result = await validatePracticeSource({
          sourceFormat,
          source,
          includePrivateArtifact: true,
          orderContract: "structured-v1",
        })
        scouts.set(
          sourceFormat,
          StrategyRevisionSchema.parse({
            ...result,
            source,
            id: "revision:structured-v1:" + sourceFormat,
          }),
        )
      }
      const input = request("typescript", "python", arenas[0]!, 0, scouts)
      const first = await executePractice(input)
      expect(await executePractice(input)).toEqual(first)
      const second = await executePractice(
        request("rust", "zig", arenas[0]!, 0, scouts),
      )
      for (const chronicle of [first, second]) {
        expect(createReplay(chronicle).ok).toBe(true)
        expect(
          chronicle.events.some((e) => e.type === "RUNTIME_VIOLATION"),
        ).toBe(false)
        expect(JSON.stringify(projectPublicChronicle(chronicle))).not.toMatch(
          /targetX|targetY|signal|strategyMemory|soldierMemory|objectivePayload|sourceArtifact|soldier_brain/i,
        )
        const observations = chronicle.events.filter(
          (e) => e.type === "AWARENESS_GRID_OBSERVED",
        )
        expect(observations.length).toBeGreaterThan(2)
        // Each Scout Commander orders just one Soldier. The first two slots
        // are the team leads. Mandatory selections fill later slots unadvised.
        const observed = new Set<boolean>()
        for (const e of observations) {
          const value = chronicle.private!.byPlayerId[
            e.context.actingPlayerId!
          ]![e.privateRef!] as {
            objectiveRef: { hasObjective: boolean }
            objectivePayload?: unknown
          }
          const lead = e.context.activationIndex! < 2
          observed.add(lead)
          expect(value.objectiveRef.hasObjective).toBe(lead)
          if (lead) {
            expect(JSON.stringify(value.objectivePayload)).toBe(
              '{"targetX":5,"targetY":5,"signal":0}',
            )
          } else {
            expect(value).not.toHaveProperty("objectivePayload")
          }
        }
        expect(observed).toEqual(new Set([true, false]))
      }
      const trace = (c: typeof first) =>
        c.events
          .filter((e) => e.type === "ACTION_EMITTED")
          .map((e) => e.payload)
      expect(trace(second)).toEqual(trace(first))
      for (const roster of [scouts, revisions]) {
        for (const [a, b] of [
          ["typescript", "python"],
          ["rust", "zig"],
        ] as const) {
          const input = request(a, b, arenas[1]!, 0, roster, "full-cover-v1:")
          const run = await executePractice(input)
          expect(createReplay(run).ok).toBe(true)
          expect(
            run.events.filter((e) => e.type === "RUNTIME_VIOLATION"),
          ).toEqual([])
          for (const side of [
            input.match.bottomPlayerId,
            input.match.topPlayerId,
          ]) {
            expect(JSON.stringify(run.private!.byPlayerId[side])).toContain(
              "UNKNOWN",
            )
          }
          expect(JSON.stringify(projectPublicChronicle(run))).not.toMatch(
            /UNKNOWN|awarenessGrid|objectivePayload|soldierMemory|strategyMemory/i,
          )
          if (roster === scouts && a === "typescript")
            expect(await executePractice(input)).toEqual(run)
        }
      }
    }, 600000)
    it("executes relative revisions across languages, seats, initiatives and all six settings", async () => {
      const scouts = new Map<Language, StrategyRevision>()
      for (const sourceFormat of languages) {
        const source = listPracticeTemplates().find(
          (t) => t.sourceFormat === sourceFormat,
        )!.structuredSource!
        const result = await validatePracticeSource({
          sourceFormat,
          source,
          callbacks: "author-v1",
          coordinateMode: "relative-v1",
          orderContract: "structured-v1",
          visibility: "stone-cover-v1",
          includePrivateArtifact: true,
        })
        scouts.set(
          sourceFormat,
          StrategyRevisionSchema.parse({
            ...result,
            source,
            id: "revision:" + sourceFormat,
          }),
        )
      }
      for (const arena of arenas)
        for (const index of [0, 1, 2, 3]) {
          for (const [a, b] of [
            ["typescript", "python"],
            ["rust", "zig"],
          ] as const) {
            const test = request(a, b, arena, index, scouts, "stone-cover-v1:")
            const relative = (id: string) =>
              id.replace("revision:", "revision:author-v1:relative-v1:")
            test.match.bottomStrategyRevisionId = test.strategies.bottom.id =
              relative(test.strategies.bottom.id)
            test.match.topStrategyRevisionId = test.strategies.top.id =
              relative(test.strategies.top.id)
            const run = await executePractice(test)
            expect(createReplay(run).ok).toBe(true)
            expect(
              run.events.filter((e) => e.type === "RUNTIME_VIOLATION"),
            ).toEqual([])
            const visible = projectPublicChronicle(run)
            checkBoards(test, arena, visible)
            expect(JSON.stringify(visible)).not.toMatch(
              /activationMemory|lastAction|waited|selectionFacts/,
            )
            for (const side of [
              test.match.topPlayerId,
              test.match.bottomPlayerId,
            ]) {
              const rows = JSON.stringify(run.private!.byPlayerId[side])
              expect(rows).toContain('"cyclesRemaining":12')
              expect(rows).toContain('"activationMemory":null')
              expect(rows).toContain('"lastAction":null')
            }
            expect(JSON.stringify(visible)).not.toMatch(
              /UNKNOWN|awarenessGrid|objectivePayload|soldierMemory|strategyMemory|sourceArtifact/i,
            )
            expect(
              JSON.stringify(run.private!.byPlayerId[test.match.topPlayerId]),
            ).toContain('"targetX":6,"targetY":6,"signal":1')
            if (index === 0 && arena === arenas[0] && a === "typescript")
              expect(await executePractice(test)).toEqual(run)
          }
        }
      for (const roster of [revisions, scouts])
        for (const cover of ["", "stone-cover-v1:", "full-cover-v1:"]) {
          const test = request(
            "typescript",
            "python",
            arenas[1]!,
            1,
            roster,
            cover,
          )
          test.match.topStrategyRevisionId = test.strategies.top.id =
            test.strategies.top.id.replace(
              "revision:",
              "revision:author-v1:relative-v1:",
            )
          const run = await executePractice(test)
          expect(createReplay(run).ok).toBe(true)
          expect(
            run.events.filter((e) => e.type === "RUNTIME_VIOLATION"),
          ).toEqual([])
        }
    }, 900000)
    it("plays the editable Stone cover Scouts on both sides of both arenas", async () => {
      const scouts = new Map<Language, StrategyRevision>()
      for (const sourceFormat of languages) {
        const source = listPracticeTemplates().find(
          (t) => t.sourceFormat === sourceFormat,
        )!.structuredSource!
        const result = await validatePracticeSource({
          sourceFormat,
          source,
          includePrivateArtifact: true,
          orderContract: "structured-v1",
          visibility: "stone-cover-v1",
        })
        expect(result.ok, sourceFormat).toBe(true)
        scouts.set(
          sourceFormat,
          StrategyRevisionSchema.parse({
            ...result,
            source,
            id: "revision:structured-v1:stone-cover-v1:" + sourceFormat,
          }),
        )
      }
      for (const arena of arenas) {
        for (const [a, b] of [
          ["typescript", "python"],
          ["rust", "zig"],
        ] as const) {
          for (const index of [0, 2]) {
            const input = request(a, b, arena, index, scouts, "stone-cover-v1:")
            const run = await executePractice(input)
            expect(createReplay(run).ok).toBe(true)
            expect(
              run.events.filter((e) => e.type === "RUNTIME_VIOLATION"),
            ).toEqual([])
            const visible = projectPublicChronicle(run)
            checkBoards(input, arena, visible)
            expect(JSON.stringify(visible)).not.toMatch(
              /UNKNOWN|awarenessGrid|targetX|targetY|objectivePayload|soldierMemory|strategyMemory|sourceArtifact/i,
            )
            for (const player of [
              input.match.bottomPlayerId,
              input.match.topPlayerId,
            ]) {
              expect(JSON.stringify(run.private!.byPlayerId[player])).toContain(
                '"signal":1',
              )
            }
            if (a === "typescript" && index === 0) {
              expect(await executePractice(input)).toEqual(run)
            }
          }
        }
      }
    }, 600000)
    for (const { a, b } of pairs) {
      for (const arena of arenas) {
        it.each([0, 1, 2, 3])(
          `${a} / ${b} • ${arena.name} • position %i`,
          async (index) => {
            const input = request(a, b, arena, index)
            const chronicle = await executePractice(input)
            expect(createReplay(chronicle).ok).toBe(true)
            const visible = projectPublicChronicle(chronicle)
            expect(JSON.stringify(visible)).not.toMatch(
              /strategyMemory|soldierMemory|sourceArtifact|compiledArtifact|objectivePayload|select_activations\(/i,
            )
            expect(
              visible.events.filter(
                (event) => event.type === "RUNTIME_VIOLATION",
              ),
            ).toEqual([])
            checkBoards(input, arena, visible)
            if (a === b && index === 0 && arena === arenas[0])
              expect(await executePractice(input)).toEqual(chronicle)
          },
          220000,
        )
      }
    }
  },
)
