import { once } from "node:events"
import { createReplay, projectPublicChronicle } from "@cowards/replay"
import { buildStrategyRevision } from "@cowards/runtime-js"
import { openPracticeContainer } from "@cowards/runtime-js/worker"
import { CANONICAL_ARENA_CATALOG_V1_37, type Chronicle } from "@cowards/spec"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  admitPractice,
  createPracticeServer,
  executePractice,
} from "./local.js"

const source = `
export default {
  selectActivations(input) {
    return {
      activationOrders: input.mySoldiers.filter(s => s.status === "ACTIVE").slice(0, input.activationCount).map(s => ({ soldierId: s.id })),
      strategyMemory: { secret: "owner-only" },
    }
  },
  soldierBrain() {
    return { action: { type: "TURN_TO_STONE" }, soldierMemory: {} }
  },
}`
const bottom = buildStrategyRevision({ source, strategyId: "local" })
const top = buildStrategyRevision({ source, strategyId: "cautious" })
const arena = CANONICAL_ARENA_CATALOG_V1_37.arenas.find(
  (a) => a.id === "arena:smoke:v1",
)!
const match = {
  matchId:
    "match:match-set:workshop:practice:10000000-aaaa-bbbb-cccc-000000000001:0",
  seed: "seed:smoke:001:practice",
  arenaVariant: {
    id: arena.id,
    name: arena.name,
    initialBounds: arena.initialBounds,
    terrainStones: arena.terrainStones,
  },
  bottomPlayerId: "player:workshop-local",
  topPlayerId: "player:opponent:cautious",
  bottomStrategyRevisionId: bottom.id,
  topStrategyRevisionId: top.id,
}
const request = {
  contractVersion: "local-workshop-v1",
  requestId: "request:local",
  match,
  strategies: { bottom, top },
}
const token = "a".repeat(32)
const credentials = { "x-cowards-private-artifact-token": token }
const docker = process.env.COWARDS_RUN_CONTAINER_SANDBOX === "1"

describe("loopback practice runtime", () => {
  beforeEach(() => {
    vi.stubEnv("COWARDS_LOCAL_WORKSHOP", "1")
    vi.stubEnv("COWARDS_RUNTIME_SERVICE_PRIVATE_ARTIFACT_TOKEN", token)
    vi.stubEnv("COWARDS_PROVIDER_VALIDATION_SECRET", "b".repeat(32))
  })
  afterEach(() => vi.unstubAllEnvs())

  it.each([
    ["COWARDS_LOCAL_WORKSHOP", "0"],
    ["COWARDS_RUNTIME_SERVICE_PRIVATE_ARTIFACT_TOKEN", "short"],
    ["COWARDS_PROVIDER_VALIDATION_SECRET", ""],
    ["NODE_ENV", "production"],
  ] as const)("refuses unsafe %s", (key, value) => {
    vi.stubEnv(key, value)
    expect(createPracticeServer).toThrow("configuration")
  })

  it("keeps practice separate from counted execution and discloses artifact bytes only to the server", async () => {
    const server = createPracticeServer()
    server.listen(0, "127.0.0.1")
    await once(server, "listening")
    try {
      const address = server.address()
      if (!address || typeof address === "string")
        throw new Error("Missing port")
      const origin = "http://127.0.0.1:" + address.port
      const post = (
        path: string,
        body: unknown,
        headers: Record<string, string> = {},
      ) =>
        fetch(origin + path, {
          method: "POST",
          headers: { "content-type": "application/json", ...headers },
          body: JSON.stringify(body),
        })
      expect(await (await fetch(origin + "/health")).json()).toMatchObject({
        ok: true,
        counted: false,
      })
      expect((await post("/execute-match", request, credentials)).status).toBe(
        404,
      )
      expect((await post("/local/execute-match", request)).status).toBe(403)
      expect((await post("/local/execute-match", {}, credentials)).status).toBe(
        400,
      )
      const path = "/validate-strategy"
      const data = { sourceFormat: "typescript", source }
      expect(
        (await post(path, data, { origin: "https://example.org" })).status,
      ).toBe(403)
      expect(
        (await post(path, { ...data, sourceFormat: "python" })).status,
      ).toBe(422)
      expect(
        (await post(path, { ...data, source: "export default {" })).status,
      ).toBe(422)
      expect(
        (await post(path, { ...data, source: "a".repeat(65537) })).status,
      ).toBe(422)
      const result = await (await post(path, data)).json()
      expect(result).toMatchObject({
        ok: true,
        metadata: { tags: expect.arrayContaining(["local-practice"]) },
      })
      expect(JSON.stringify(result)).not.toContain("bytesBase64")
      const privateRequest = { ...data, includePrivateArtifact: true }
      expect((await post(path, privateRequest)).status).toBe(403)
      expect(
        await (await post(path, privateRequest, credentials)).json(),
      ).toMatchObject({
        ok: true,
        metadata: {
          sourceArtifact: {
            bytesBase64: bottom.metadata.sourceArtifact!.bytesBase64,
          },
        },
      })
    } finally {
      server.close()
    }
  })

  it("rejects altered execution parameters and stale artifacts before launching Docker", () => {
    expect(admitPractice(request).match.initialInitiativePlayerId).toBe(
      match.bottomPlayerId,
    )
    for (const change of [
      { matchId: "counted" },
      { seed: "another-seed" },
      { maxPhases: 1 },
      {
        arenaVariant: {
          ...match.arenaVariant,
          terrainStones: [{ x: 2, y: 11 }],
        },
      },
    ]) {
      expect(() =>
        admitPractice({ ...request, match: { ...match, ...change } }),
      ).toThrow()
    }
    for (const change of [
      { source: source + " " },
      { sourceHash: "bad" },
      { sourceBytes: 1 },
      {
        metadata: {
          ...bottom.metadata,
          sourceArtifact: {
            ...bottom.metadata.sourceArtifact,
            bytesBase64: "ZmFrZQ==",
          },
        },
      },
      {
        runtime: {
          ...bottom.runtime,
          limits: { ...bottom.runtime.limits, timeoutMs: 9999 },
        },
      },
    ]) {
      expect(() =>
        admitPractice({
          ...request,
          strategies: {
            ...request.strategies,
            bottom: { ...bottom, ...change },
          },
        }),
      ).toThrow()
    }
  })

  it("treats missing Docker as infrastructure failure without switching to a host adapter", () => {
    vi.stubEnv("PATH", "/no-such-directory")
    expect(() => executePractice(admitPractice(request))).toThrow(/Practice/)
  }, 20000)

  it.runIf(docker)(
    "limits hostile calls and starts a fresh process after timeout",
    () => {
      const sandbox = openPracticeContainer()
      try {
        const call = (body: string) =>
          sandbox.adapter.execute({
            source:
              "module.exports.default = { selectActivations() { " +
              body +
              " } }",
            methodName: "selectActivations",
            input: {},
            outputByteLimit: 512,
          })
        for (const [body, type] of [
          ["return process.env", "FORBIDDEN_CAPABILITY"],
          ["return Promise.resolve({})", "INVALID_OUTPUT"],
          ["return 'x'.repeat(600)", "OVERSIZED_OUTPUT"],
          ["for(;;){}", "TIMEOUT"],
        ] as const)
          expect(call(body)).toMatchObject({ ok: false, violation: { type } })
        expect(call("return {}")).toEqual({ ok: true, value: {} })
      } finally {
        sandbox.close()
      }
    },
    30000,
  )

  it.runIf(docker)(
    "runs real Strategies and produces a reconstructable Chronicle with a complete canonical start",
    () => {
      const result = executePractice(admitPractice(request))
      const chronicle: Chronicle = JSON.parse(JSON.stringify(result.chronicle))
      expect(createReplay(chronicle).ok).toBe(true)
      const visible = projectPublicChronicle(chronicle)
      expect(JSON.stringify(visible)).not.toMatch(
        /owner-only|sourceArtifact|selectActivations\(input\)/,
      )
      expect(
        visible.events.some((event) => event.type === "RUNTIME_VIOLATION"),
      ).toBe(false)
      const board = visible.snapshots[0]!.board
      expect(board.bounds).toEqual(arena.initialBounds)
      expect(board.terrainStones).toEqual(arena.terrainStones)
      for (const id of [match.bottomPlayerId, match.topPlayerId]) {
        expect(
          board.soldiers.filter(
            (s) =>
              s.ownerPlayerId === id && s.status === "ACTIVE" && s.position,
          ),
        ).toHaveLength(8)
      }
      for (const { board } of visible.snapshots) {
        const { minX, maxX, minY, maxY } = board.bounds
        for (const p of [
          ...board.soldiers.map((s) => s.position),
          ...board.terrainStones,
        ]) {
          if (!p) continue
          expect(p.x).toBeGreaterThanOrEqual(minX)
          expect(p.x).toBeLessThanOrEqual(maxX)
          expect(p.y).toBeGreaterThanOrEqual(minY)
          expect(p.y).toBeLessThanOrEqual(maxY)
        }
      }
    },
    30000,
  )
})
