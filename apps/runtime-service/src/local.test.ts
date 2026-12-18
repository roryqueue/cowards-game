import { geometry } from "@cowards/spec/local-settings"
import { once } from "node:events"
import { createHash } from "node:crypto"
import { Buffer } from "node:buffer"
import {
  validatePracticeSource,
  verifyPracticeRevision,
} from "./local-provider.js"
import { createReplay, projectPublicChronicle } from "@cowards/replay"
import { buildStrategyRevision } from "@cowards/runtime-js"
import { openPracticeContainer } from "@cowards/runtime-js/worker"
import {
  BOTTOM_STARTING_POSITIONS,
  soloPracticeCondition,
  PERSONAL_OPPONENT,
  CANONICAL_ARENA_CATALOG_V1_37,
  TOP_STARTING_POSITIONS,
  type Chronicle,
} from "@cowards/spec"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  admitPractice,
  checkOpening,
  checkStructuredOpening,
  createPracticeServer,
  executePractice,
  verifyPractice,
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
const seriesId =
  "match:match-set:workshop:practice:series-v1:10000000-aaaa-bbbb-cccc-000000000001"
const opponents = [
  "cautious",
  "reckless",
  "centerline-bully",
  "corner-lurker",
  "backstab-hunter",
]
function seriesRequest(index: number) {
  const opponent = "player:opponent:" + opponents[Math.floor(index / 4)]
  const ordinal = index % 4
  const localBottom = ordinal < 2
  const strategies = localBottom
    ? { bottom, top }
    : { bottom: top, top: bottom }
  return {
    ...request,
    match: {
      ...match,
      matchId: `${seriesId}:${index}`,
      seed: ordinal === 0 || ordinal === 3 ? match.seed : match.seed + "1",
      bottomPlayerId: localBottom ? match.bottomPlayerId : opponent,
      topPlayerId: localBottom ? opponent : match.bottomPlayerId,
      bottomStrategyRevisionId: strategies.bottom.id,
      topStrategyRevisionId: strategies.top.id,
    },
    strategies,
  }
}
function rematchRequest(index: number) {
  const scheduled = seriesRequest(index)
  const opponent = opponents[Math.floor(index / 4)]
  scheduled.match.matchId =
    seriesId.replace("series-v1", "rematch-v1:" + opponent) + ":" + (index % 4)
  return scheduled
}
const token = "a".repeat(32)
const credentials = { "x-cowards-private-artifact-token": token }
const docker = process.env.COWARDS_RUN_CONTAINER_SANDBOX === "1"

describe("loopback practice runtime", () => {
  beforeEach(() => {
    vi.stubEnv("COWARDS_LOCAL_WORKSHOP", "1")
    vi.stubEnv("COWARDS_LOCAL_MATCH_SLOTS", "")
    vi.stubEnv("COWARDS_RUNTIME_SERVICE_PRIVATE_ARTIFACT_TOKEN", token)
    vi.stubEnv("COWARDS_PROVIDER_VALIDATION_SECRET", undefined)
  })
  afterEach(() => vi.unstubAllEnvs())

  it.each([
    ["COWARDS_LOCAL_WORKSHOP", "0"],
    ["COWARDS_RUNTIME_SERVICE_PRIVATE_ARTIFACT_TOKEN", "short"],
    ["COWARDS_RUNTIME_SERVICE_PRIVATE_ARTIFACT_TOKEN", ""],
    ["NODE_ENV", "production"],
  ] as const)("refuses unsafe %s", (key, value) => {
    vi.stubEnv(key, value)
    expect(createPracticeServer).toThrow("configuration")
  })

  it("rejects mixed order contracts before opening containers", () => {
    const id = "revision:structured-v1:bottom"
    expect(() =>
      admitPractice({
        ...request,
        match: { ...match, bottomStrategyRevisionId: id },
        strategies: { bottom: { ...bottom, id }, top },
      }),
    ).toThrow("same order")
  })

  it.runIf(docker)(
    "accepts the optional geometry snippet, new callbacks and WAIT only on marked revisions",
    () => {
      const code =
        `export default {
    selectActivations(i){return {activationOrders:[],strategyMemory:i.activationSchedule[0].slot}},
    soldierBrain(i){
      const cellAt=cellsFor(i)
      const ok=i.activationMemory===null && i.lastAction===null && i.cyclesRemaining===12 && cellAt(0,0).contents==="FRIENDLY_ACTIVE" && distanceToEdge(i.self.position,i.boardBounds)===0 && distance(i.self.position,behind(i.self))===1
      return {action:{type:ok?"WAIT":"INVALID"},activationMemory:false,soldierMemory:null}
    }
  }\n` + geometry
      for (const callbacks of ["author-v1", "classic"] as const) {
        const result = validatePracticeSource(
          { sourceFormat: "typescript", source: code },
          (checked) =>
            checkOpening(
              checked,
              "structured-v1",
              "stone-cover-v1",
              "relative-v1",
              callbacks,
            ),
        )
        expect(result.ok).toBe(callbacks === "author-v1")
      }
    },
    30000,
  )
  it.runIf(docker)(
    "checks the first Soldier without an objective when the Commander omits the opening order",
    () => {
      const empty = source
        .replace(
          /activationOrders: input.mySoldiers.*\n/,
          "activationOrders: [],\n",
        )
        .replace(
          "soldierBrain() {",
          `soldierBrain(input) {
          if (input.self.id === "bottom-soldier-1" && input.objective === undefined)
            return {action:{type:"INVALID"},soldierMemory:{}}
        `,
        )
      const result = validatePracticeSource(
        { sourceFormat: "typescript", source: empty },
        (checked) => checkOpening(checked, "structured-v1", "stone-cover-v1"),
      )
      expect(result).toMatchObject({
        ok: false,
        validation: {
          errors: [{ message: expect.stringContaining("SoldierBrain failed") }],
        },
      })
    },
    30000,
  )

  it.runIf(docker)(
    "checks only the opening prefix and reports invalid retained fields",
    () => {
      const opening = (objective: string) =>
        validatePracticeSource(
          {
            sourceFormat: "typescript",
            source: source.replace(
              /activationOrders: input.mySoldiers.*\n/,
              `activationOrders: [{soldierId:input.mySoldiers[0].id, objective:${objective}},null],\n`,
            ),
          },
          checkStructuredOpening,
        )
      expect(opening("{targetY:11,signal:15,targetX:2}").ok).toBe(true)
      expect(opening("{targetX:11,targetY:0,signal:0}").ok).toBe(true)
      for (const bad of [
        "{targetX:12,targetY:0,signal:1}",
        "{targetX:5,targetY:-1,signal:1}",
        "{targetX:5,targetY:5,signal:-1}",
        "{targetX:5,targetY:5,signal:4,hidden:1}",
        "{targetX:5,targetY:5,signal:16}",
        "null",
      ]) {
        expect(opening(bad)).toMatchObject({
          ok: false,
          validation: {
            errors: [
              {
                message: expect.stringMatching(/activationOrders.0.objective/),
              },
            ],
          },
        })
      }
    },
    180000,
  )
  it.runIf(docker)(
    "ignores surplus fields until retained, then records a private-safe player violation",
    () => {
      // The quota grows after Round 1. A generic record parser can strip
      // __proto__, which would silently admit the second order.
      const python = `def select_activations(data):
    soldiers = [s for s in data["mySoldiers"] if s["status"] == "ACTIVE"]
    orders = [{"soldierId": s["id"]} for s in soldiers[:2]]
    if len(orders) == 2:
        orders[1]["objective"] = {"targetX":5,"targetY":5,"signal":0,"__proto__":"private-value"}
    return {"activationOrders": orders, "strategyMemory": None}

def soldier_brain(data):
    return {"action": {"type":"TURN_TO_STONE"}, "soldierMemory": None}`
      const result = validatePracticeSource(
        {
          sourceFormat: "python",
          source: python,
          includePrivateArtifact: true,
        },
        checkStructuredOpening,
      )
      expect(result.ok).toBe(true)
      const blue = {
        ...result,
        id: "revision:structured-v1:blue",
        source: python,
      }
      const orange = { ...top, id: "revision:structured-v1:orange" }
      const { chronicle } = executePractice(
        verifyPractice(
          admitPractice({
            ...request,
            match: {
              ...match,
              bottomStrategyRevisionId: blue.id,
              topStrategyRevisionId: orange.id,
            },
            strategies: { bottom: blue, top: orange },
          }),
        ),
      )
      const projection = projectPublicChronicle(chronicle)
      const first = projection.events.find(
        (e) => e.type === "RUNTIME_VIOLATION",
      )
      expect(first?.payload).toMatchObject({
        type: "INVALID_OUTPUT",
        playerId: match.bottomPlayerId,
      })
      expect(
        projection.events
          .slice(0, first!.sequence)
          .some(
            (e) =>
              e.type === "ACTION_EMITTED" &&
              e.context.actingPlayerId === match.bottomPlayerId,
          ),
      ).toBe(true)
      expect(JSON.stringify(projection)).not.toMatch(
        /private-value|targetX|objectivePayload|soldierMemory|strategyMemory/,
      )
    },
    90000,
  )
  it.runIf(docker)(
    "replays the same side-aware Strategy from null memory on both sides",
    () => {
      const program = `export default {
        selectActivations(input) {
          const opening = input.phaseNumber === 1 && input.roundNumber === 1
          if (input.strategyMemory !== (opening ? null : false)) throw new Error("memory")
          const first = input.mySoldiers.find(s => s.status === "ACTIVE")
          return {
            activationOrders: [{ soldierId: first.id, objective: input.startingSide }],
            strategyMemory: false
          }
        },
        soldierBrain(input) {
          if (input.objective !== undefined && input.objective !== input.startingSide) throw new Error("side")
          if (input.soldierMemory !== (input.cycleIndex === 0 ? null : 0)) throw new Error("memory")
          const direction = input.startingSide === "bottom" ? "UP" : "DOWN"
          const action = input.soldierMemory === null ? { type: "MOVE", direction } : { type: "TURN_TO_STONE" }
          return { action, soldierMemory: 0 }
        }
      }`
      const strategies = {
        bottom: buildStrategyRevision({ source: program, strategyId: "local" }),
        top: buildStrategyRevision({ source: program, strategyId: "cautious" }),
      }
      const checked = verifyPractice(
        admitPractice({
          ...request,
          strategies,
          match: {
            ...match,
            bottomStrategyRevisionId: strategies.bottom.id,
            topStrategyRevisionId: strategies.top.id,
          },
        }),
      )
      const run = () =>
        projectPublicChronicle(executePractice(checked).chronicle)
      const visible = run()
      expect(visible.events.some((e) => e.type === "RUNTIME_VIOLATION")).toBe(
        false,
      )
      for (const [owner, direction] of [
        [match.bottomPlayerId, "UP"],
        [match.topPlayerId, "DOWN"],
      ]) {
        expect(
          visible.events.find(
            (e) =>
              e.type === "ACTION_EMITTED" && e.context.actingPlayerId === owner,
          )?.payload,
        ).toMatchObject({ action: { type: "MOVE", direction } })
      }
      expect(JSON.stringify(visible)).not.toMatch(
        /startingSide|strategyMemory|soldierMemory|objectivePayload|selectActivations/,
      )
      expect(run()).toEqual(visible)
    },
    90000,
  )

  it("rejects unsupported local capacity", () => {
    vi.stubEnv("COWARDS_LOCAL_MATCH_SLOTS", "3")
    expect(createPracticeServer).toThrow("COWARDS_LOCAL_MATCH_SLOTS")
  })

  it.runIf(docker)(
    "keeps practice separate from counted execution and discloses artifact bytes only to the server",
    async () => {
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
        expect(
          (await post("/execute-match", request, credentials)).status,
        ).toBe(404)
        expect((await post("/local/execute-match", request)).status).toBe(403)
        expect(
          (await post("/local/execute-match", {}, credentials)).status,
        ).toBe(400)
        const path = "/validate-strategy"
        const data = { sourceFormat: "typescript", source }
        expect((await post(path, data)).status).toBe(403)
        expect(
          (await post(path, data, { origin: "https://example.org" })).status,
        ).toBe(403)
        expect(
          (await post(path, { ...data, sourceFormat: "unknown" }, credentials))
            .status,
        ).toBe(422)
        expect(
          (
            await post(
              path,
              { ...data, source: "export default {" },
              credentials,
            )
          ).status,
        ).toBe(422)
        expect(
          (
            await post(
              path,
              { ...data, source: "a".repeat(65537) },
              credentials,
            )
          ).status,
        ).toBe(422)
        const result = await (await post(path, data, credentials)).json()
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
    },
    60000,
  )

  it("rejects mismatched cover before a container can see the other revision's inputs", () => {
    for (const [a, b] of [
      ["full-cover-v1:", ""],
      ["stone-cover-v1:", "full-cover-v1:"],
    ]) {
      const left = { ...bottom, id: "rev:" + a + "blue" }
      const right = { ...top, id: "rev:" + b + "orange" }
      expect(() =>
        admitPractice({
          ...request,
          match: {
            ...match,
            bottomStrategyRevisionId: left.id,
            topStrategyRevisionId: right.id,
          },
          strategies: { bottom: left, top: right },
        }),
      ).toThrow(/visibility/)
    }
  })

  it("rejects altered execution parameters and stale artifacts before launching Docker", () => {
    expect(admitPractice(request).match.initialInitiativePlayerId).toBe(
      match.bottomPlayerId,
    )
    for (const change of [
      { matchId: "counted" },
      { seed: "another-seed" },
      {
        arenaVariant: {
          ...match.arenaVariant,
          atlasStarts: Array.from({ length: 16 }, () => ({ x: 0, y: 0 })),
        },
      },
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
    expect(() =>
      executePractice(verifyPractice(admitPractice(request))),
    ).toThrow(/Practice/)
  }, 20000)

  it.runIf(docker)(
    "reconstructs every solo opening with a preset and a personal mirror on both arenas",
    () => {
      const checked = validatePracticeSource({
        sourceFormat: "typescript",
        source,
        includePrivateArtifact: true,
      })
      if (!checked.ok) throw Error("Fixture failed validation")
      const author = {
        ...checked,
        source,
        id:
          "strategy-revision:workshop:typescript:relative-v1:" + "a".repeat(64),
      }
      for (const {
        id,
        name,
        terrainStones,
        initialBounds,
      } of CANONICAL_ARENA_CATALOG_V1_37.arenas.filter((a) =>
        ["arena:smoke:v1", "arena:standard-cross:v1"].includes(a.id),
      )) {
        const arenaVariant = { id, name, terrainStones, initialBounds }
        for (const opponent of [match.topPlayerId, PERSONAL_OPPONENT]) {
          const rival = opponent === PERSONAL_OPPONENT ? author : top
          for (const side of ["bottom", "top"] as const)
            for (const order of ["first", "second"] as const) {
              const { seed, ordinal } = soloPracticeCondition(side, order)
              const blue = side === "bottom"
              const seats = {
                bottomPlayerId: blue ? match.bottomPlayerId : opponent,
                topPlayerId: blue ? opponent : match.bottomPlayerId,
              }
              const strategies = blue
                ? { bottom: author, top: rival }
                : { bottom: rival, top: author }
              const admitted = admitPractice({
                ...request,
                strategies,
                match: {
                  ...match,
                  ...seats,
                  seed,
                  arenaVariant,
                  bottomStrategyRevisionId: strategies.bottom.id,
                  topStrategyRevisionId: strategies.top.id,
                },
              })
              expect(admitted.match.candidateMatch?.conditionOrdinal).toBe(
                ordinal,
              )
              const { chronicle, finalState } = executePractice(
                verifyPractice(admitted),
              )
              expect(createReplay(chronicle).ok).toBe(true)
              const visible = projectPublicChronicle(chronicle)
              const first = order === "first" ? match.bottomPlayerId : opponent
              expect(
                visible.events.find((e) => e.type === "ACTION_EMITTED")?.context
                  .actingPlayerId,
              ).toBe(first)
              expect(visible.reproducibility.strategyRevisionIds).toEqual([
                strategies.bottom.id,
                strategies.top.id,
              ])
              expect(visible.snapshots.at(-1)?.outcome).toEqual(
                finalState.outcome,
              )
              expect(finalState.outcome?.type).toBe("WIN")
              expect(JSON.stringify(visible)).not.toMatch(
                /owner-only|strategyMemory|soldierMemory|objectivePayload/,
              )
              expectGeometry(visible, seats, arenaVariant)
            }
        }
      }
    },
    240000,
  )
  it("admits identical revision IDs only for an exact personal mirror", () => {
    const id = "strategy-revision:workshop:typescript:" + "b".repeat(64)
    const revision = { ...bottom, id }
    const mirror = {
      ...request,
      match: {
        ...match,
        topPlayerId: PERSONAL_OPPONENT,
        bottomStrategyRevisionId: id,
        topStrategyRevisionId: id,
      },
      strategies: { bottom: revision, top: revision },
    }
    expect(admitPractice(mirror).match.topStrategyRevisionId).toBe(id)
    expect(() =>
      admitPractice({
        ...mirror,
        strategies: { bottom: revision, top: { ...top, id } },
      }),
    ).toThrow()
    expect(() =>
      admitPractice({
        ...mirror,
        match: { ...mirror.match, topPlayerId: match.topPlayerId },
      }),
    ).toThrow()
  })
  it("binds all 20 series positions to the scheduled opponent, side and initiative", () => {
    const identities = new Set<string>()
    for (let index = 0; index < 20; index++) {
      const scheduled = seriesRequest(index)
      const admitted = admitPractice(scheduled)
      const candidate = admitted.match.candidateMatch!
      const opponent = "player:opponent:" + opponents[Math.floor(index / 4)]
      expect(admitted.match).toMatchObject(scheduled.match)
      expect(candidate.conditionOrdinal).toBe(index % 4)
      expect(candidate.initialInitiativePlayerId).toBe(
        index % 2 === 0 ? match.bottomPlayerId : opponent,
      )
      expect(admitted.bottom.id).toBe(scheduled.strategies.bottom.id)
      expect(admitted.top.id).toBe(scheduled.strategies.top.id)
      identities.add(candidate.requestIdentity)
    }
    expect(identities.size).toBe(20)
  })

  it("admits the top solo seat with first initiative and rejects the wrong seed or opponent", () => {
    const swapped = {
      ...match,
      bottomPlayerId: match.topPlayerId,
      topPlayerId: match.bottomPlayerId,
      bottomStrategyRevisionId: top.id,
      topStrategyRevisionId: bottom.id,
      seed: "seed:smoke:001:practice1",
    }
    const args = {
      ...request,
      match: swapped,
      strategies: { bottom: top, top: bottom },
    }
    const { match: accepted } = admitPractice(args)
    expect(accepted.initialInitiativePlayerId).toBe(swapped.topPlayerId)
    expect(accepted.candidateMatch?.conditionOrdinal).toBe(2)
    expect(() =>
      admitPractice({ ...args, match: { ...swapped, seed: "invalid" } }),
    ).toThrow()
    expect(() =>
      admitPractice({
        ...args,
        match: { ...swapped, bottomPlayerId: swapped.topPlayerId },
      }),
    ).toThrow()
  })

  it("reuses the same four scheduled conditions for each practice opponent", () => {
    for (let index = 0; index < 20; index++) {
      const full = admitPractice(seriesRequest(index))
      const rematch = admitPractice(rematchRequest(index))
      expect(rematch.match.candidateMatch?.initialInitiativePlayerId).toBe(
        full.match.candidateMatch?.initialInitiativePlayerId,
      )
      expect(rematch.match.candidateMatch?.conditionOrdinal).toBe(index % 4)
      expect(rematch.match.seed).toBe(full.match.seed)
    }
    const scheduled = rematchRequest(19)
    for (const matchId of [
      scheduled.match.matchId.replace("backstab-hunter", "cautious"),
      scheduled.match.matchId.replace("backstab-hunter", "other"),
      scheduled.match.matchId.replace(/:3$/, ":19"),
      scheduled.match.matchId.replace(/:3$/, ":03"),
    ]) {
      expect(() =>
        admitPractice({ ...scheduled, match: { ...scheduled.match, matchId } }),
      ).toThrow()
    }
  })

  it("reserves matching modifiers for individual Matches and competitions", () => {
    for (const tag of [
      "structured-v1:",
      "stone-cover-v1:",
      "structured-v1:stone-cover-v1:",
    ]) {
      const blue = { ...bottom, id: "revision:" + tag + "blue" }
      const orange = { ...top, id: "revision:" + tag + "orange" }
      const modified = {
        ...request,
        strategies: { bottom: blue, top: orange },
        match: {
          ...match,
          bottomStrategyRevisionId: blue.id,
          topStrategyRevisionId: orange.id,
        },
      }
      expect(admitPractice(modified).bottom.id).toBe(blue.id)
      for (const scheduled of [seriesRequest(0), rematchRequest(0)]) {
        expect(() =>
          admitPractice({
            ...modified,
            match: { ...modified.match, matchId: scheduled.match.matchId },
          }),
        ).toThrow("JSON and Clear")
      }
    }
  })

  it("rejects mismatched series conditions and out-of-range slots before execution", () => {
    const scheduled = seriesRequest(2)
    for (const change of [
      { matchId: seriesId + ":20" },
      { matchId: seriesId + ":02" },
      { matchId: seriesId + ":-1" },
      { matchId: seriesId + ":6" },
      { seed: match.seed },
      { bottomPlayerId: "player:opponent:reckless" },
      { bottomPlayerId: match.bottomPlayerId, topPlayerId: match.topPlayerId },
      { initialInitiativePlayerId: match.bottomPlayerId },
      { candidateMatch: {} },
    ]) {
      expect(() =>
        admitPractice({
          ...scheduled,
          match: { ...scheduled.match, ...change },
        }),
      ).toThrow()
    }
  })

  it.each(["typescript", "python", "rust", "zig"])(
    "rejects oversized %s without starting the compiler and fails closed without Docker",
    (sourceFormat) => {
      vi.stubEnv("PATH", "/no-such-directory")
      expect(
        validatePracticeSource({ sourceFormat, source: "x".repeat(65537) }),
      ).toMatchObject({ ok: false })
      expect(() =>
        validatePracticeSource({ sourceFormat, source: "unused test source" }),
      ).toThrow("Practice compiler unavailable")
    },
  )

  it.runIf(docker).each([
    ["typescript", "export default {"],
    [
      "python",
      "import os\ndef select_activations(data): return {}\ndef soldier_brain(data): return {}",
    ],
    ["rust", 'fn main() { let _ = std::fs::read("foo"); }'],
    ["zig", 'const std = @import("std"); export fn _start() void {}'],
  ])(
    "rejects invalid %s source in the isolated compiler",
    (sourceFormat, source) => {
      const result = validatePracticeSource({ sourceFormat, source })
      expect(result).toMatchObject({ ok: false, validation: { valid: false } })
      expect(JSON.stringify(result)).not.toContain("bytesBase64")
    },
    45000,
  )

  it.runIf(docker)(
    "rejects self-consistent substituted bytes even on a warm provider hit",
    () => {
      const admitted = admitPractice(request)
      const first = verifyPractice(admitted)
      // Same source, different entrants. A cache hit must not need Docker,
      // trust client artifacts or hand out mutable cached objects.
      vi.stubEnv("PATH", "/no-such-directory")
      first.checked.bottom.metadata.tags = []
      const next = verifyPractice(admitted)
      expect(next.checked.bottom.metadata.tags).toContain("local-practice")
      expect(next.checked.bottom.id).toBe(bottom.id)
      expect(next.checked.top.id).toBe(top.id)
      const bytes = Buffer.from("this is not compiled Strategy code")
      const altered = {
        ...bottom,
        metadata: {
          ...bottom.metadata,
          sourceArtifact: {
            ...bottom.metadata.sourceArtifact!,
            bytesBase64: bytes.toString("base64"),
            bytes: bytes.length,
            hash: createHash("sha256").update(bytes).digest("hex"),
          },
        },
      }
      expect(() => verifyPracticeRevision(altered)).toThrow(
        "Practice provider mismatch",
      )
    },
    45000,
  )

  it.runIf(docker)(
    "rejects excessive StrategyMemory as a player violation without disclosing it",
    () => {
      const python = `def select_activations(data):
    return {"activationOrders": [], "strategyMemory": "private-value" * 3000}

def soldier_brain(data):
    return {"action": {"type":"TURN_TO_STONE"}, "soldierMemory": None}`
      const result = validatePracticeSource({
        sourceFormat: "python",
        source: python,
        includePrivateArtifact: true,
      })
      expect(result.ok).toBe(true)
      const pythonRequest = {
        ...request,
        strategies: {
          top,
          bottom: { ...result, id: bottom.id, source: python },
        },
      }
      const { chronicle } = executePractice(
        verifyPractice(admitPractice(pythonRequest)),
      )
      const projection = projectPublicChronicle(chronicle)
      expect(projection.events).toContainEqual(
        expect.objectContaining({
          type: "RUNTIME_VIOLATION",
          payload: expect.objectContaining({
            type: "OVERSIZED_OUTPUT",
            playerId: match.bottomPlayerId,
          }),
        }),
      )
      expect(JSON.stringify(projection)).not.toContain("private-value")
    },
    90000,
  )

  it.runIf(docker)(
    "limits hostile calls and starts a fresh process after timeout",
    () => {
      const sandbox = openPracticeContainer(bottom)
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

  it.runIf(docker).each([1, 2])(
    "validates edits while all %i Match slots are occupied",
    async (capacity) => {
      if (capacity === 2) vi.stubEnv("COWARDS_LOCAL_MATCH_SLOTS", "2")
      const server = createPracticeServer()
      server.listen(0, "127.0.0.1")
      await once(server, "listening")
      try {
        const address = server.address()
        if (!address || typeof address === "string")
          throw new Error("Missing port")
        const post = (path: string, body: unknown) =>
          fetch("http://127.0.0.1:" + address.port + path, {
            method: "POST",
            headers: { ...credentials, "content-type": "application/json" },
            body: JSON.stringify(body),
          })
        const pending = []
        for (let index = 0; index < capacity; index++) {
          const started = once(server, "request")
          pending.push(
            post("/local/execute-match", {
              ...seriesRequest(index),
              requestId: "job-" + index,
            }),
          )
          await started
        }
        const validation = await post("/validate-strategy", {
          sourceFormat: "typescript",
          source,
          includePrivateArtifact: true,
        })
        expect(validation.status).toBe(200)
        const busy = await post("/local/execute-match", request)
        expect(busy.status).toBe(503)
        expect(await busy.json()).toEqual({ ok: false, error: "practice_busy" })
        for (const [index, result] of (await Promise.all(pending)).entries()) {
          expect(result.status).toBe(200)
          const body = await result.json()
          expect(body.requestId).toBe("job-" + index)
          expect(body.chronicle.reproducibility.matchId).toBe(
            seriesRequest(index).match.matchId,
          )
        }
      } finally {
        server.close()
      }
    },
    40000,
  )

  it
    .runIf(docker)
    .each([request, ...[0, 1, 2, 3].map(seriesRequest), rematchRequest(18)])(
    "reconstructs a Docker Match with a complete canonical start for $match.matchId",
    (input) => {
      const result = executePractice(verifyPractice(admitPractice(input)))
      const chronicle: Chronicle = JSON.parse(JSON.stringify(result.chronicle))
      expect(createReplay(chronicle).ok).toBe(true)
      const visible = projectPublicChronicle(chronicle)
      expect(JSON.stringify(visible)).not.toMatch(
        /owner-only|sourceArtifact|selectActivations\(input\)/,
      )
      expect(
        visible.events.some((event) => event.type === "RUNTIME_VIOLATION"),
      ).toBe(false)
      expectGeometry(visible, input.match, input.match.arenaVariant)
    },
    30000,
  )
})

function expectGeometry(
  visible: ReturnType<typeof projectPublicChronicle>,
  seats: Pick<typeof match, "bottomPlayerId" | "topPlayerId">,
  arena: typeof match.arenaVariant,
) {
  const board = visible.snapshots[0]!.board
  expect(board.bounds).toEqual(arena.initialBounds)
  expect(board.terrainStones).toHaveLength(arena.terrainStones.length)
  expect(board.terrainStones).toEqual(
    expect.arrayContaining([...arena.terrainStones]),
  )
  for (const [player, starts, facing] of [
    [seats.bottomPlayerId, BOTTOM_STARTING_POSITIONS, "UP"],
    [seats.topPlayerId, TOP_STARTING_POSITIONS, "DOWN"],
  ] as const) {
    const soldiers = board.soldiers.filter(
      (s) =>
        s.ownerPlayerId === player &&
        s.status === "ACTIVE" &&
        s.facing === facing,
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
      expect(p.x).toBeGreaterThanOrEqual(minX)
      expect(p.x).toBeLessThanOrEqual(maxX)
      expect(p.y).toBeGreaterThanOrEqual(minY)
      expect(p.y).toBeLessThanOrEqual(maxY)
    }
  }
}
