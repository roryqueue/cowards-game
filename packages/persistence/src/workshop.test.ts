import { describe, expect, it, vi } from "vitest"
import {
  getInitialInitiativePlayerId,
  runMatch,
  violation,
  type RuntimeResult,
  type StrategyRuntime,
} from "@cowards/engine"
import { adaptRuntimeForCurrentKernel } from "@cowards/engine/test/current-kernel-runtime"
import {
  buildStrategyRevisionV117,
  buildStrategyRevision,
  transpileStrategySource,
  validateStrategySource,
} from "@cowards/runtime-js"
import {
  buildPythonStrategyRevision,
  buildPythonStrategyRevisionV117,
  createPythonRuntimeFromRevision,
} from "@cowards/runtime-python"
import {
  buildRustStrategyRevisionV117,
  buildZigStrategyRevisionV117,
} from "@cowards/runtime-wasm-wasi"
import {
  BOTTOM_STARTING_POSITIONS,
  INITIAL_BOUNDS,
  TOP_STARTING_POSITIONS,
  CANONICAL_ARENA_CATALOG_V1_37,
  isPracticeSeriesId,
  practiceSeriesScope,
  practiceSeriesSlot,
  STRATEGY_PROVIDER_VALIDATION_CONTRACT_V1_17,
  hashStrategyProviderValidationV117,
  STRATEGY_RUNTIME_ABI_VERSION,
  type SoldierBrainResult,
  type StrategyInput,
  type StrategyInputV117,
  type StrategyInputV119,
  type StrategyResult,
  type StrategyRevision,
} from "@cowards/spec"
import {
  assertWorkshopRevisionCanBeTested,
  buildWorkshopRevision,
  createLocalWorkshopPractice,
  createWorkshopTestMatchSet,
  getWorkshopTestSummary,
  insertWorkshopRevision,
  LIST_WORKSHOP_REVISIONS_SQL,
  localWorkshopScenario,
  listWorkshopOpponents,
  listWorkshopPresets,
  listWorkshopSamples,
  listWorkshopContractExamples,
  listWorkshopTemplates,
  publicWorkshopRevisionMetadata,
  rustWasiTacticalStarterSource,
  pythonTacticalStarterSource,
  zigWasiTacticalStarterSource,
  getWorkshopStaticSnapshot,
  WORKSHOP_STRATEGY_ID,
  WORKSHOP_PLAYER_ID,
  WORKSHOP_MATCH_SET_PREFIX,
  WORKSHOP_OPPONENTS,
  workshopTemplateSource,
  workshopRuntimeSemantics,
  CURRENT_WORKSHOP_CONTRACT_GENERATED,
} from "./workshop.js"
import { WORKSHOP_CONTRACT_V1_19_CANDIDATE } from "./workshop-contract-v1-19-candidate.js"
import type { Pool } from "pg"
import {
  createFixtureMatchSetEvidenceResolver,
  type MatchSetExecutionEvidenceResolver,
} from "./matchset-service.js"
import {
  buildAdvancedStrategyRevision,
  listAdvancedStrategies,
  type AdvancedStrategySummary,
} from "./advanced-strategies.js"
import {
  buildStarterStrategyRevision,
  listStarterStrategies,
  type StarterStrategySummary,
} from "./starter-strategies.js"
import { MATCH_SET_STATUSES } from "./schema.js"
import {
  ACTIVE_V1_17_SEMANTIC_AUTHORITY_SELECTION,
  ACTIVE_V1_17_SEMANTIC_AUTHORITY_SELECTION_ROOT,
  REVIEWED_V1_19_SEMANTIC_AUTHORITY_SELECTION,
  REVIEWED_V1_19_SEMANTIC_AUTHORITY_SELECTION_ROOT,
  SEMANTIC_AUTHORITY_SELECTOR_PATHS,
  hashSemanticAuthoritySelectorManifest,
} from "./semantic-authority-selection-head.js"
import {
  TEST_CURRENT_IS_V119,
  TEST_CURRENT_SEMANTIC_AUTHORITY_HEAD,
  TEST_NONCURRENT_SEMANTIC_AUTHORITY_HEAD,
} from "./test-current-semantic-authority.js"
import {
  WORKSHOP_CONTRACT_SELECTION_REGISTRY,
  resolveWorkshopContractSelectionForSemanticAuthority,
} from "./current-workshop-contract-generated.js"
import {
  LIST_MATCH_STATUSES_FOR_SET_SQL,
  mapMatchSetMatchSummaryRow,
} from "./matchset-status.js"

type StarterSmokeAdapter = {
  execute(request: {
    source: string
    methodName: "selectActivations" | "soldierBrain"
    input: unknown
  }): RuntimeResult<unknown>
}

const createStarterSmokeRuntime = (
  revision: StrategyRevision,
  adapter: StarterSmokeAdapter,
): StrategyRuntime => ({
  selectActivations(input) {
    return adapter.execute({
      source: revision.source,
      methodName: "selectActivations",
      input,
    }) as RuntimeResult<StrategyResult>
  },
  runSoldierBrain(input) {
    return adapter.execute({
      source: revision.source,
      methodName: "soldierBrain",
      input,
    }) as RuntimeResult<SoldierBrainResult>
  },
})

const createStarterSmokeAdapter = (): StarterSmokeAdapter => {
  const cache = new Map<string, Record<string, unknown>>()

  return {
    execute(request) {
      const cached = cache.get(request.source)
      const strategy =
        cached ??
        (() => {
          const transpiled = transpileStrategySource(request.source)
          if (!transpiled.ok) {
            throw new Error(transpiled.message)
          }
          const exports = {} as Record<string, unknown>
          const load = new Function(
            "exports",
            `${transpiled.code}; return exports.default`,
          )
          const loaded = load(exports) as Record<string, unknown>
          cache.set(request.source, loaded)
          return loaded
        })()
      const method = strategy[request.methodName]
      if (typeof method !== "function") {
        return {
          ok: false,
          violation: {
            type: "INVALID_OUTPUT",
            message: `Missing ${request.methodName}`,
          },
        }
      }
      return { ok: true, value: method(request.input) }
    },
  }
}

const sha = (character: string): `sha256:${string}` =>
  `sha256:${character.repeat(64)}`
const gitObject = (character: string): string => character.repeat(40)
const selectorManifest = SEMANTIC_AUTHORITY_SELECTOR_PATHS.map(
  (memberPath, index) => ({
    path: memberPath,
    sha256: sha(String(index + 1)),
  }),
)
const selectorManifestRoot =
  hashSemanticAuthoritySelectorManifest(selectorManifest)

const semanticHeadRow = (
  state: "bootstrap" | "pending" | "mismatch",
): Record<string, unknown> | undefined => {
  if (state === "bootstrap") {
    return TEST_CURRENT_SEMANTIC_AUTHORITY_HEAD
  }
  if (state === "pending") {
    return {
      state: "pending-precommit",
      revision: 1,
      active_selection: ACTIVE_V1_17_SEMANTIC_AUTHORITY_SELECTION,
      active_selection_root: ACTIVE_V1_17_SEMANTIC_AUTHORITY_SELECTION_ROOT,
      pending_intent: {
        direction: "forward",
        activationId: "activation:workshop:test",
        expectedOldRoot: ACTIVE_V1_17_SEMANTIC_AUTHORITY_SELECTION_ROOT,
        targetSelection: REVIEWED_V1_19_SEMANTIC_AUTHORITY_SELECTION,
        targetRoot: REVIEWED_V1_19_SEMANTIC_AUTHORITY_SELECTION_ROOT,
        parentHead: gitObject("a"),
        selectorManifest,
        selectorManifestRoot,
        proofPreimageRoot: sha("b"),
      },
      finalization: null,
      compensation: null,
    }
  }
  return TEST_NONCURRENT_SEMANTIC_AUTHORITY_HEAD
}

const semanticHeadPool = (
  state: "absent" | "bootstrap" | "pending" | "mismatch",
) => {
  const calls: string[] = []
  const query = async (text: string) => {
    calls.push(text)
    if (!text.includes("from semantic_authority_selection_head")) {
      throw new Error("Workshop mutated persistence after authority rejection")
    }
    const row = state === "absent" ? undefined : semanticHeadRow(state)
    return { rows: row === undefined ? [] : [row], rowCount: row ? 1 : 0 }
  }
  const client = { query, release: () => undefined }
  return {
    calls,
    pool: { query, connect: async () => client } as unknown as Pool,
  }
}

describe("Workshop service contracts", () => {
  it("fails closed on empty production authority before seeding Workshop rows", async () => {
    const fixture = semanticHeadPool("bootstrap")

    await expect(
      createWorkshopTestMatchSet(fixture.pool, {
        revisionId: "strategy-revision:workshop:test",
        opponentId: "opponent:cautious",
        presetId: "smoke-v1",
        matchSetId: "match-set:workshop:test",
      }),
    ).rejects.toThrow(/containment.*unavailable|production.*empty/iu)
    expect(fixture.calls).toHaveLength(1)
  })

  it("resolves Workshop revision and opponent as independent entrants", async () => {
    let captured: readonly {
      entrantKey: string
      strategyRevisionId: string
    }[] = []
    const resolver: MatchSetExecutionEvidenceResolver = {
      trustDomain: "fixture",
      async resolve(input) {
        captured = input.entrants
        throw new Error("captured fixture resolution")
      },
    }
    const fixture = semanticHeadPool("bootstrap")
    await expect(
      createWorkshopTestMatchSet(fixture.pool, {
        revisionId: "strategy-revision:workshop:test",
        opponentId: "opponent:cautious",
        presetId: "smoke-v1",
        evidenceResolver: resolver,
      }),
    ).rejects.toThrow("captured fixture resolution")
    expect(fixture.calls).toHaveLength(1)
    expect(captured).toEqual([
      {
        entrantKey: "strategy-revision:workshop:test",
        strategyRevisionId: "strategy-revision:workshop:test",
      },
      {
        entrantKey: WORKSHOP_OPPONENTS[0].revisionId,
        strategyRevisionId: WORKSHOP_OPPONENTS[0].revisionId,
      },
    ])
  })

  it("ships valid built-in template and opponent sources", () => {
    expect(validateStrategySource(workshopTemplateSource).valid).toBe(true)

    for (const opponent of WORKSHOP_OPPONENTS) {
      expect(opponent.revisionId).toMatch(/^strategy-revision:/)
    }
  })

  it("keeps every unversioned Workshop and SDK example on the exact generated current contract", () => {
    const defaults = listWorkshopContractExamples()

    expect(defaults.selection).toEqual(
      CURRENT_WORKSHOP_CONTRACT_GENERATED.selection,
    )
    expect(defaults.selection).toMatchObject({
      status: "current",
      workshopContractVersion:
        CURRENT_WORKSHOP_CONTRACT_GENERATED.selection.workshopContractVersion,
      runtimeAbiVersion:
        CURRENT_WORKSHOP_CONTRACT_GENERATED.selection.runtimeAbiVersion,
      activationOwner: "Phase-260-Plan-14",
    })
    expect(
      defaults.examples.map(({ language, source }) => [language, source]),
    ).toEqual(
      TEST_CURRENT_IS_V119
        ? WORKSHOP_CONTRACT_V1_19_CANDIDATE.examples.map(
            ({ language, source }) => [language, source],
          )
        : [
            ["typescript", workshopTemplateSource],
            ["python", pythonTacticalStarterSource],
            ["rust", rustWasiTacticalStarterSource],
            ["zig", zigWasiTacticalStarterSource],
          ],
    )
    expect(defaults.examples.every(({ validation }) => validation.valid)).toBe(
      true,
    )
    expect(
      defaults.examples.some(({ source }) =>
        WORKSHOP_CONTRACT_V1_19_CANDIDATE.examples.some(
          (candidate) => candidate.source === source,
        ),
      ),
    ).toBe(TEST_CURRENT_IS_V119)
  })

  it("stores two immutable pins and resolves static current from the compact selector", () => {
    expect(Object.keys(WORKSHOP_CONTRACT_SELECTION_REGISTRY)).toEqual([
      "runtime-v1.17",
      "runtime-v1.19",
    ])
    expect(Object.isFrozen(WORKSHOP_CONTRACT_SELECTION_REGISTRY)).toBe(true)
    expect(
      resolveWorkshopContractSelectionForSemanticAuthority({
        semanticAuthorityKey: "runtime-v1.17",
      }),
    ).toMatchObject({
      status: "current",
      workshopContractVersion: "workshop-contract-v1.17",
      runtimeAbiVersion: "strategy-runtime-abi-v1.17",
      workshopContractRoot:
        ACTIVE_V1_17_SEMANTIC_AUTHORITY_SELECTION.workshopContractRoot,
    })
    expect(
      resolveWorkshopContractSelectionForSemanticAuthority({
        semanticAuthorityKey: "runtime-v1.19",
      }),
    ).toMatchObject({
      status: "current",
      workshopContractVersion: "workshop-contract-v1.19",
      runtimeAbiVersion: "strategy-runtime-abi-v1.19",
      workshopContractRoot:
        REVIEWED_V1_19_SEMANTIC_AUTHORITY_SELECTION.workshopContractRoot,
    })
    expect(() =>
      resolveWorkshopContractSelectionForSemanticAuthority({
        semanticAuthorityKey: "runtime-v1.18",
      }),
    ).toThrow(/semantic authority/iu)
    expect(() =>
      resolveWorkshopContractSelectionForSemanticAuthority({
        semanticAuthorityKey: "runtime-v1.17",
        runtimeAbiVersion: "strategy-runtime-abi-v1.19",
      }),
    ).toThrow(/semantic authority/iu)
  })

  it.each(["absent", "pending", "mismatch"] as const)(
    "fails closed before Workshop MatchSet persistence for a %s head",
    async (state) => {
      const fixture = semanticHeadPool(state)
      await expect(
        createWorkshopTestMatchSet(fixture.pool, {
          revisionId: "strategy-revision:workshop:test",
          opponentId: "opponent:cautious",
          presetId: "smoke-v1",
          evidenceResolver: createFixtureMatchSetEvidenceResolver(),
        }),
      ).rejects.toThrow(/authority|unavailable|mismatch/iu)
      expect(fixture.calls).toHaveLength(1)
    },
  )

  it("fails closed before Workshop revision persistence when the head is absent", async () => {
    const fixture = semanticHeadPool("absent")
    const revision = buildWorkshopRevision({ source: workshopTemplateSource })
    await expect(
      insertWorkshopRevision(fixture.pool, revision),
    ).rejects.toThrow(/authority|unavailable/iu)
    expect(fixture.calls).toHaveLength(1)
  })

  it("returns v1.19 examples only through an exact explicit candidate selector", () => {
    const candidate = listWorkshopContractExamples({
      workshopContractVersion: "workshop-contract-v1.19",
      runtimeAbiVersion: "strategy-runtime-abi-v1.19",
    })

    expect(candidate.selection).toMatchObject({
      status: TEST_CURRENT_IS_V119 ? "current" : "inactive-candidate",
      workshopContractVersion: "workshop-contract-v1.19",
      runtimeAbiVersion: "strategy-runtime-abi-v1.19",
      activationOwner: "Phase-260-Plan-14",
    })
    expect(candidate.examples.map(({ source }) => source)).toEqual(
      WORKSHOP_CONTRACT_V1_19_CANDIDATE.examples.map(({ source }) => source),
    )
    expect(candidate.examples.every(({ validation }) => validation.valid)).toBe(
      true,
    )
  })

  it.each([
    {
      workshopContractVersion: "workshop-contract-v1.19",
      runtimeAbiVersion: "strategy-runtime-abi-v1.17",
    },
    {
      workshopContractVersion: "workshop-contract-v1.17",
      runtimeAbiVersion: "strategy-runtime-abi-v1.19",
    },
    { workshopContractVersion: "workshop-contract-v1.19" },
    {
      workshopContractVersion: "workshop-contract-v1.19",
      runtimeAbiVersion: "strategy-runtime-abi-v1.19",
      active: true,
    },
  ])("rejects premature or mixed Workshop contract selection", (selector) => {
    expect(() => listWorkshopContractExamples(selector)).toThrow(
      /exact Workshop contract selector/u,
    )
  })

  it("summarizes presets without exposing Strategy source", () => {
    expect(listWorkshopPresets()).toEqual([
      expect.objectContaining({
        id: "smoke-v1",
        label: "Smoke",
        matchCount: 1,
      }),
      expect.objectContaining({
        id: "standard-v1",
        label: "Standard",
        matchCount: 8,
      }),
      expect.objectContaining({
        id: "stress-v1",
        label: "Stress",
        matchCount: 24,
      }),
    ])
  })

  it("summarizes opponents without source text", () => {
    expect(listWorkshopOpponents()).toEqual([
      {
        id: "opponent:cautious",
        label: "Cautious",
        revisionId: expect.stringMatching(/^strategy-revision:/),
      },
      {
        id: "opponent:reckless",
        label: "Reckless",
        revisionId: expect.stringMatching(/^strategy-revision:/),
      },
    ])
  })

  it("returns only valid starter templates", () => {
    expect(listWorkshopTemplates().map((template) => template.label)).toEqual([
      "Cautious",
      "Reckless",
      "Sentinel",
      "Python tactical starter",
      "Rust WASI tactical starter",
      "Zig WASI tactical starter",
    ])
    expect(
      listWorkshopTemplates().every((template) => template.validation.valid),
    ).toBe(true)
    expect(
      listWorkshopTemplates().find(
        (template) => template.sourceFormat === "python",
      ),
    ).toEqual(
      expect.objectContaining({
        experimental: false,
        countedPlayEligible: false,
      }),
    )
    expect(
      listWorkshopTemplates().some(
        (template) => template.countedPlayEligible === true,
      ),
    ).toBe(false)
  })

  it("ships the full v1.4 Starter Strategy Library as distinct playable doctrines", () => {
    const starters = listStarterStrategies()

    expect(starters.map((starter) => starter.name)).toEqual([
      "Centerline Bully",
      "Corner Lurker",
      "Backstab Hunter",
      "Wall Press",
      "Ring Runner",
      "Mirror Breaker",
      "Center Turtle",
      "Aggro Chaser",
      "Escape Artist",
      "Trap Setter",
    ])
    expect(starters).toHaveLength(10)
    expect(starters.every((starter) => starter.validation.valid)).toBe(true)
    expect(starters.every((starter) => starter.version === "v1.4")).toBe(true)
    expect(starters.filter((starter) => starter.usesMemory)).toHaveLength(5)
    expect(new Set(starters.map((starter) => starter.sourceHash)).size).toBe(10)
  })

  it("runs every v1.4 Starter Strategy through an interleaved smoke gauntlet", () => {
    const starters = listStarterStrategies()
    const pairs = [
      [starters[0]!, starters[5]!],
      [starters[1]!, starters[6]!],
      [starters[2]!, starters[7]!],
      [starters[3]!, starters[8]!],
      [starters[4]!, starters[9]!],
    ] as const satisfies readonly (readonly [
      StarterStrategySummary,
      StarterStrategySummary,
    ])[]
    const playedStarterIds = new Set<string>()
    const eventTypes = new Set<string>()
    const adapter = createStarterSmokeAdapter()

    for (const [bottom, top] of pairs) {
      playedStarterIds.add(bottom.id)
      playedStarterIds.add(top.id)
      const bottomRuntime = createStarterSmokeRuntime(
        buildStarterStrategyRevision(bottom),
        adapter,
      )
      const topRuntime = createStarterSmokeRuntime(
        buildStarterStrategyRevision(top),
        adapter,
      )
      const runtime: StrategyRuntime = {
        selectActivations(input) {
          const playerId = input.mySoldiers[0]?.ownerPlayerId
          if (playerId === "player:bottom") {
            return bottomRuntime.selectActivations(input)
          }
          if (playerId === "player:top") {
            return topRuntime.selectActivations(input)
          }
          return violation("INVALID_OUTPUT", "Cannot resolve starter runtime")
        },
        runSoldierBrain(input) {
          return input.self.ownerPlayerId === "player:bottom"
            ? bottomRuntime.runSoldierBrain(input)
            : topRuntime.runSoldierBrain(input)
        },
      }

      const result = runMatch({
        matchId: `match:starter-gauntlet:${bottom.id}:${top.id}`,
        seed: `seed:starter-gauntlet:${bottom.id}:${top.id}`,
        arenaVariant: {
          id: "arena:starter-gauntlet:v1.4",
          name: "Starter Gauntlet",
          initialBounds: INITIAL_BOUNDS,
          terrainStones: [],
        },
        bottomPlayerId: "player:bottom",
        topPlayerId: "player:top",
        bottomStrategyRevisionId: `revision:${bottom.id}`,
        topStrategyRevisionId: `revision:${top.id}`,
        runtime: adaptRuntimeForCurrentKernel(runtime),
        maxPhases: 100,
      })

      expect(result.state.outcome?.type).not.toBe("FAILED")
      expect(result.events.map((event) => event.type)).toContain(
        "CYCLE_STARTED",
      )
      expect(result.events.map((event) => event.type)).toContain(
        "ACTION_EMITTED",
      )
      for (const event of result.events) {
        eventTypes.add(event.type)
      }
    }

    expect(playedStarterIds.size).toBe(starters.length)
    expect(eventTypes.has("MOVE_ADVANCED")).toBe(true)
    expect(eventTypes.has("CONTRACTION_RESOLVED")).toBe(true)
  }, 240_000)

  it("keeps the serious Starter Library separate from generic samples", () => {
    const snapshot = getWorkshopStaticSnapshot()

    expect(snapshot.starters).toHaveLength(10)
    expect(snapshot.advancedStrategies).toHaveLength(10)
    expect(snapshot.samples.map((sample) => sample.id)).not.toContain(
      "starter:centerline-bully",
    )
  })

  it("ships a distinct v1.5 Advanced Strategy Library with archetype coverage", () => {
    const advanced = listAdvancedStrategies()
    const requiredArchetypes = [
      "pressure / contact",
      "anti-backstab positioning",
      "wall control",
      "center control",
      "contraction survival",
      "evasive mobility",
      "trap/control",
      "mirror-breaking/adaptive play",
      "late-cycle stabilization",
      "memory-based opponent response",
    ]

    expect(advanced).toHaveLength(10)
    expect(advanced.every((strategy) => strategy.version === "v1.5")).toBe(true)
    expect(advanced.every((strategy) => strategy.validation.valid)).toBe(true)
    expect(
      advanced.filter((strategy) => strategy.usesMemory).length,
    ).toBeGreaterThanOrEqual(5)
    expect(new Set(advanced.map((strategy) => strategy.sourceHash)).size).toBe(
      advanced.length,
    )
    expect(advanced.map((strategy) => strategy.primaryArchetype)).toEqual(
      requiredArchetypes,
    )
  })

  it("builds Advanced seed revisions with public-safe lineage metadata", () => {
    const advanced = listAdvancedStrategies()[0] as AdvancedStrategySummary
    const revision = buildAdvancedStrategyRevision(advanced)

    expect(revision.metadata.advancedLineage).toEqual({
      advancedId: advanced.id,
      advancedName: advanced.name,
      advancedVersion: "v1.5",
      archetype: advanced.primaryArchetype,
      sourceHash: advanced.sourceHash,
    })
    expect(revision.sourceHash).toBe(advanced.sourceHash)
    expect(revision.metadata).not.toHaveProperty("source")
  })

  it("runs every v1.5 Advanced Strategy against a v1.4 Starter smoke opponent", () => {
    const advancedStrategies = listAdvancedStrategies()
    const starters = listStarterStrategies()
    const adapter = createStarterSmokeAdapter()
    const eventTypes = new Set<string>()

    advancedStrategies.forEach((advanced, index) => {
      const starter = starters[index % starters.length]!
      const bottomRuntime = createStarterSmokeRuntime(
        buildAdvancedStrategyRevision(advanced),
        adapter,
      )
      const topRuntime = createStarterSmokeRuntime(
        buildStarterStrategyRevision(starter),
        adapter,
      )
      const runtime: StrategyRuntime = {
        selectActivations(input) {
          const playerId = input.mySoldiers[0]?.ownerPlayerId
          if (playerId === "player:advanced") {
            return bottomRuntime.selectActivations(input)
          }
          if (playerId === "player:starter") {
            return topRuntime.selectActivations(input)
          }
          return violation("INVALID_OUTPUT", "Cannot resolve gauntlet runtime")
        },
        runSoldierBrain(input) {
          return input.self.ownerPlayerId === "player:advanced"
            ? bottomRuntime.runSoldierBrain(input)
            : topRuntime.runSoldierBrain(input)
        },
      }

      const result = runMatch({
        matchId: `match:advanced-gauntlet:${advanced.id}:${starter.id}`,
        seed: `seed:advanced-gauntlet:${advanced.id}:${starter.id}`,
        arenaVariant: {
          id: "arena:advanced-gauntlet:v1.5",
          name: "Advanced Gauntlet",
          initialBounds: INITIAL_BOUNDS,
          terrainStones: [],
        },
        bottomPlayerId: "player:advanced",
        topPlayerId: "player:starter",
        bottomStrategyRevisionId: `revision:${advanced.id}`,
        topStrategyRevisionId: `revision:${starter.id}`,
        runtime: adaptRuntimeForCurrentKernel(runtime),
        maxPhases: 100,
      })

      expect(result.state.outcome?.type).not.toBe("FAILED")
      expect(result.events.map((event) => event.type)).toContain(
        "CYCLE_STARTED",
      )
      expect(result.events.map((event) => event.type)).toContain(
        "ACTION_EMITTED",
      )
      for (const event of result.events) {
        eventTypes.add(event.type)
      }
    })

    expect(eventTypes.has("MOVE_ADVANCED")).toBe(true)
    expect(eventTypes.has("CONTRACTION_RESOLVED")).toBe(true)
  }, 240_000)

  it("returns sample Strategy metadata for every catalog entry", () => {
    for (const sample of listWorkshopSamples()) {
      expect(sample.id).toMatch(/^sample:/)
      expect(sample.label.length).toBeGreaterThan(0)
      expect(sample.description.length).toBeGreaterThan(0)
      expect(sample.description.length).toBeLessThanOrEqual(96)
      expect(sample.categories.length).toBeGreaterThan(0)
      expect(sample.source.length).toBeGreaterThan(0)
      expect(["starter", "failure-mode"]).toContain(sample.sampleKind)
    }
  })

  it("ships valid starter samples for common doctrine mechanics", () => {
    const starters = listWorkshopSamples().filter(
      (sample) => sample.sampleKind === "starter",
    )

    expect(starters.map((sample) => sample.id)).toEqual([
      "sample:basic-advance-turn",
      "sample:push-setup",
      "sample:backstab-setup",
      "sample:stoning-blocking",
      "sample:python-screen-and-stone",
      "sample:python-push-pressure",
      "sample:python-backstab-lane",
      "sample:rust-wasi-stone",
      "sample:zig-wasi-stone",
    ])
    expect(starters.map((sample) => sample.label)).toEqual([
      "Basic advance and turn",
      "Push setup",
      "Backstab setup",
      "Stone and blocking",
      "Python screen and stone",
      "Python push pressure",
      "Python backstab lane",
      "Rust WASI stone",
      "Zig WASI stone",
    ])
    expect(starters.map((sample) => sample.categories[0])).toEqual([
      "Movement",
      "Push",
      "Backstab",
      "Stone",
      "Python",
      "Python",
      "Python",
      "Rust",
      "Zig",
    ])
    expect(starters.every((sample) => sample.validation.valid)).toBe(true)
    expect(
      starters.every((sample) => sample.validation.errors.length === 0),
    ).toBe(true)
    expect(
      starters.every(
        (sample) =>
          sample.expectedValidationCode === undefined &&
          sample.expectedRuntimeViolationType === undefined,
      ),
    ).toBe(true)
    expect(
      starters
        .filter((sample) => sample.sourceFormat === "python")
        .map((sample) => sample.id),
    ).toEqual([
      "sample:python-screen-and-stone",
      "sample:python-push-pressure",
      "sample:python-backstab-lane",
    ])
    expect(
      starters
        .filter((sample) => sample.sourceFormat === "rust")
        .map((sample) => sample.id),
    ).toEqual(["sample:rust-wasi-stone"])
  })

  it("validates bundled Python starter identities while the retired public runtime fails closed", () => {
    const pythonSamples = listWorkshopSamples().filter(
      (sample) => sample.sourceFormat === "python",
    )

    for (const sample of pythonSamples) {
      const legacyShapeRevision = buildPythonStrategyRevision({
        source: sample.source,
        strategyId: WORKSHOP_STRATEGY_ID,
      })
      const revision = buildPythonStrategyRevisionV117({
        source: sample.source,
        strategyId: WORKSHOP_STRATEGY_ID,
      })
      const artifact = revision.metadata.sourceArtifact
      expect(sample.validation.valid, sample.id).toBe(true)
      expect(revision.validation.valid, sample.id).toBe(true)
      expect(revision.runtime.abiVersion, sample.id).toBe(
        "strategy-runtime-abi-v1.17",
      )
      expect(artifact, sample.id).toMatchObject({
        abiVersion: "strategy-runtime-abi-v1.17",
        format: "python-source-bundle",
        sourceHash: revision.sourceHash,
        sourceBytes: revision.sourceBytes,
        validationStatus: "valid",
        sourceIdentity: {
          identityVersion: "strategy-source-identity-v2",
          normalizationPolicy: "source-line-endings-lf-v1.17",
        },
      })
      const activationInputV117: StrategyInputV117 = {
        phaseNumber: 1,
        roundNumber: 1,
        activationCount: 1,
        board: {
          bounds: INITIAL_BOUNDS,
          soldiers: [],
          terrainStones: [],
        },
        mySoldiers: [
          {
            id: "soldier:sample",
            ownerPlayerId: "player:workshop-local",
            status: "ACTIVE",
            position: { x: 0, y: 0 },
            facing: "UP",
            lastSuccessfulMoveDirection: null,
          },
        ],
        enemySoldiers: [],
        strategyMemory: {},
      }
      const activationInput = (
        String(STRATEGY_RUNTIME_ABI_VERSION) === "strategy-runtime-abi-v1.19"
          ? ({
              ...activationInputV117,
              startingSide: "bottom",
              initialInitiativePlayerId: "player:workshop-local",
              hasInitialInitiative: true,
              roundInitiativePlayerId: "player:workshop-local",
              hasRoundInitiative: true,
            } satisfies StrategyInputV119)
          : activationInputV117
      ) as StrategyInput

      expect(STRATEGY_RUNTIME_ABI_VERSION).toBe(
        CURRENT_WORKSHOP_CONTRACT_GENERATED.selection.runtimeAbiVersion,
      )
      const selectedResult =
        createPythonRuntimeFromRevision(legacyShapeRevision).selectActivations(
          activationInput,
        )
      expect(selectedResult).toMatchObject({
        ok: false,
        systemFailure: { code: "MALFORMED_IPC", retryable: true },
      })
      expect(selectedResult).not.toHaveProperty("value")
    }
  }, 15_000)

  it("ships intentional failure-mode samples with explicit expectations", () => {
    const failureModes = listWorkshopSamples().filter(
      (sample) => sample.sampleKind === "failure-mode",
    )

    expect(failureModes.map((sample) => sample.id)).toEqual([
      "sample:failure-forbidden-clock",
      "sample:failure-runtime-timeout",
      "sample:failure-invalid-output",
      "sample:failure-thrown-exception",
      "sample:failure-do-nothing",
    ])

    for (const sample of failureModes) {
      if (sample.expectedValidationCode) {
        expect(sample.validation.valid).toBe(false)
        expect(sample.validation.errors.map((error) => error.code)).toContain(
          sample.expectedValidationCode,
        )
      }

      if (sample.expectedRuntimeViolationType) {
        expect(sample.validation.valid).toBe(true)
      }
    }

    expect(
      failureModes.find((sample) => sample.id === "sample:failure-do-nothing")
        ?.validation.valid,
    ).toBe(true)
    expect(
      failureModes.find(
        (sample) => sample.id === "sample:failure-runtime-timeout",
      )?.expectedRuntimeViolationType,
    ).toBe("TIMEOUT")
  })

  it("documents runtime failure samples and advertised violation types", () => {
    const runtimeFailureSamples = listWorkshopSamples().filter(
      (sample) => sample.expectedRuntimeViolationType,
    )

    expect(runtimeFailureSamples.map((sample) => sample.id)).toEqual([
      "sample:failure-runtime-timeout",
      "sample:failure-invalid-output",
      "sample:failure-thrown-exception",
    ])

    for (const sample of runtimeFailureSamples) {
      expect(validateStrategySource(sample.source).valid).toBe(true)
      expect(sample.expectedRuntimeViolationType).toMatch(
        /^(TIMEOUT|INVALID_OUTPUT|THROWN_EXCEPTION)$/,
      )
    }
  })

  it("keeps revision history limited to local Workshop revisions", () => {
    expect(LIST_WORKSHOP_REVISIONS_SQL).toContain("strategy_id = $1")
    expect(LIST_WORKSHOP_REVISIONS_SQL).toContain("created_at desc")
    expect(LIST_WORKSHOP_REVISIONS_SQL).toContain(
      "bottom_strategy_revision_id = sr.id",
    )
    expect(LIST_WORKSHOP_REVISIONS_SQL).toContain(
      "top_strategy_revision_id = sr.id",
    )
    expect(LIST_WORKSHOP_REVISIONS_SQL).toContain("s.owner_user_id = $2")
  })

  it("defines safe Workshop test summary vocabulary", () => {
    expect(WORKSHOP_MATCH_SET_PREFIX).toBe("match-set:workshop:")
    expect(listWorkshopPresets()[0]).toMatchObject({
      id: "smoke-v1",
      matchCount: 1,
    })
    expect(MATCH_SET_STATUSES).toEqual([
      "pending",
      "running",
      "complete",
      "failed_system",
      "blocked",
      "degraded",
    ])
  })

  it("maps Match rows with outcome and replay availability", () => {
    expect(LIST_MATCH_STATUSES_FOR_SET_SQL).toContain("left join chronicles")
    expect(LIST_MATCH_STATUSES_FOR_SET_SQL).toContain("winner_player_id")
    expect(
      mapMatchSetMatchSummaryRow({
        match_id: "match:complete",
        status: "complete",
        bottom_player_id: "player:bottom",
        top_player_id: "player:top",
        outcome: { type: "WIN", winnerPlayerId: "player:bottom" },
        winner_player_id: "player:bottom",
        chronicle_match_id: "match:complete",
      }),
    ).toEqual({
      matchId: "match:complete",
      status: "complete",
      bottomPlayerId: "player:bottom",
      topPlayerId: "player:top",
      outcome: { type: "WIN", winnerPlayerId: "player:bottom" },
      winnerPlayerId: "player:bottom",
      hasReplay: true,
    })
    expect(
      mapMatchSetMatchSummaryRow({
        match_id: "match:missing-chronicle",
        status: "complete",
        bottom_player_id: "player:bottom",
        top_player_id: "player:top",
        outcome: { type: "DRAW" },
        winner_player_id: null,
        chronicle_match_id: null,
      }),
    ).toMatchObject({ hasReplay: false })
    expect(
      mapMatchSetMatchSummaryRow({
        match_id: "match:failed",
        status: "failed_system",
        bottom_player_id: "player:bottom",
        top_player_id: "player:top",
        outcome: null,
        winner_player_id: null,
        chronicle_match_id: "match:failed",
      }),
    ).toEqual({
      matchId: "match:failed",
      status: "failed_system",
      bottomPlayerId: "player:bottom",
      topPlayerId: "player:top",
      hasReplay: false,
    })
  })

  it("only allows valid local Workshop revisions into Workshop tests", () => {
    const localRevision = buildWorkshopRevision({
      source: workshopTemplateSource,
    })

    expect(
      assertWorkshopRevisionCanBeTested(localRevision, localRevision.id),
    ).toBe(localRevision)
    expect(() =>
      assertWorkshopRevisionCanBeTested(null, "strategy-revision:missing"),
    ).toThrow("Workshop revision not found")
    expect(() =>
      assertWorkshopRevisionCanBeTested(
        { ...localRevision, strategyId: "strategy:opponent" },
        localRevision.id,
      ),
    ).toThrow("local Workshop revision")
    expect(() =>
      assertWorkshopRevisionCanBeTested(
        {
          ...localRevision,
          strategyId: WORKSHOP_STRATEGY_ID,
          validation: { ...localRevision.validation, valid: false },
        },
        localRevision.id,
      ),
    ).toThrow("valid Strategy revision")
  })

  it.each(["smoke-v1", "standard-v1"] as const)(
    "starts bottom with canonical geometry and replay initiative on %s",
    (preset) => {
      const { arena, seed } = localWorkshopScenario(preset)
      expect(seed).toBe("seed:smoke:001:practice")
      expect(getInitialInitiativePlayerId(seed, "bottom", "top")).toBe("bottom")
      const canonical = CANONICAL_ARENA_CATALOG_V1_37.arenas.find(
        ({ id }) =>
          id ===
          (preset === "smoke-v1"
            ? "arena:smoke:v1"
            : "arena:standard-cross:v1"),
      )!
      expect(arena).toMatchObject({
        id: canonical.id,
        initialBounds: canonical.initialBounds,
        terrainStones: canonical.terrainStones,
      })
      for (const { x, y } of [
        ...BOTTOM_STARTING_POSITIONS,
        ...TOP_STARTING_POSITIONS,
        ...arena.terrainStones,
      ]) {
        expect(x).toBeGreaterThanOrEqual(arena.initialBounds.minX)
        expect(x).toBeLessThanOrEqual(arena.initialBounds.maxX)
        expect(y).toBeGreaterThanOrEqual(arena.initialBounds.minY)
        expect(y).toBeLessThanOrEqual(arena.initialBounds.maxY)
      }
    },
  )

  it("rejects unknown or out-of-scope rematches before touching storage", async () => {
    const { pool, calls } = semanticHeadPool("absent")
    const input = {
      revisionId: "strategy-revision:workshop:test",
      opponentId: "opponent:cautious",
      presetId: "smoke-v1",
      practiceSeries: true,
      rematchOpponent: "centerline-bully",
    } as const
    try {
      vi.stubEnv("COWARDS_LOCAL_WORKSHOP", "1")
      vi.stubEnv("DATABASE_URL", "postgresql://127.0.0.1/cowards_workshop_test")
      for (const change of [
        { practiceSeries: false },
        { practiceSeries: undefined },
        { rematchOpponent: "" },
        { rematchOpponent: "opponent:reckless" },
        { rematchOpponent: "ring-runner" },
        { rematchOpponent: "cautious:other" },
        { presetId: "stress-v1" as const },
      ]) {
        await expect(
          createLocalWorkshopPractice(pool, { ...input, ...change }),
        ).rejects.toMatchObject({ name: "WorkshopInputError" })
      }
      expect(calls).toHaveLength(0)
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it("locks the same positions for series and rematches and rejects overlapping runs", async () => {
    // Match the player's source to a starter. The two entrants still require
    // distinct revision identities and independent locks.
    const revision = buildStrategyRevision({
      strategyId: WORKSHOP_STRATEGY_ID,
      source: listStarterStrategies().find(
        (s) => s.id === "starter:centerline-bully",
      )!.source,
      metadata: { tags: ["local-practice"] },
    })
    const localId = `strategy-revision:workshop:typescript:${revision.sourceHash}`
    const locks = new Set<unknown>()
    const opponents = new Map<unknown, unknown>()
    const queued: unknown[][] = []
    const sprite = { id: "fox", name: "Fox" }
    let activeSeries = false
    let activeSolo = false
    let total = 0
    let guard = false
    const query = async (sql: string, values: unknown[] = []) => {
      if (sql.includes("from semantic_authority_selection_head"))
        return {
          rows: [
            {
              ...TEST_CURRENT_SEMANTIC_AUTHORITY_HEAD,
              active_selection: REVIEWED_V1_19_SEMANTIC_AUTHORITY_SELECTION,
              active_selection_root:
                REVIEWED_V1_19_SEMANTIC_AUTHORITY_SELECTION_ROOT,
            },
          ],
          rowCount: 1,
        }
      if (sql.includes("pg_advisory_xact_lock")) guard = true
      if (sql === "commit" || sql === "rollback") guard = false
      if (sql.includes("from local_workshop_matches")) {
        expect(guard).toBe(true)
        expect(sql).toContain("rules_version='cowards-rules-v4.0.0'")
        expect(sql).toContain("practice:series-v1:%")
        expect(sql).toContain("practice:rematch-v1:%")
        expect(values[0]).toBe(WORKSHOP_STRATEGY_ID)
        expect(typeof values[1]).toBe("boolean")
        const owned = Number(values[1] ? activeSeries : activeSolo)
        return { rows: [{ owned, total }], rowCount: 1 }
      }
      if (sql.includes("local_sprite_choice"))
        return {
          rows: [{ id: localId, sprite: values[3] === "fox" ? sprite : null }],
        }
      if (sql.includes("from strategy_revisions")) {
        return {
          rows: [
            {
              ...revision,
              id: localId,
              strategy_id: WORKSHOP_STRATEGY_ID,
              source_hash: revision.sourceHash,
              source_bytes: revision.sourceBytes,
              engine_compatibility: revision.engineCompatibility,
              compiled_artifact: null,
            },
          ],
        }
      }
      if (sql.includes("insert into strategy_revisions"))
        opponents.set(values[1], values[0])
      if (sql.includes("update strategy_revisions")) locks.add(values[0])
      if (sql.includes("insert into local_workshop_matches")) {
        expect(locks.has(values[6])).toBe(true)
        expect(locks.has(values[7])).toBe(true)
        queued.push(values)
      }
      return { rowCount: 0, rows: [] }
    }
    const pool = {
      connect: async () => ({ query, release: () => undefined }),
    } as unknown as Pool
    const input = {
      revisionId: localId,
      opponentId: "opponent:reckless",
      presetId: "smoke-v1",
      practiceSeries: true,
      spriteId: "fox",
    } as const
    try {
      vi.stubEnv("COWARDS_LOCAL_WORKSHOP", "1")
      vi.stubEnv("DATABASE_URL", "postgresql://127.0.0.1/cowards_workshop_test")
      await expect(
        createLocalWorkshopPractice(pool, { ...input, spriteId: "unknown" }),
      ).rejects.toThrow("sprite")
      expect(queued).toHaveLength(0)
      const series = await createLocalWorkshopPractice(pool, input)
      expect(isPracticeSeriesId(series.matchSetId)).toBe(true)
      expect(series.matchCount).toBe(20)
      expect(queued).toHaveLength(20)
      expect(locks.size).toBe(6)
      expect(opponents.size).toBe(5)
      const { arena } = localWorkshopScenario()
      for (const [index, row] of queued.entries()) {
        const {
          slug,
          seed,
          bottomPlayerId,
          topPlayerId,
          initialInitiativePlayerId,
        } = practiceSeriesSlot(index)
        const opponent = opponents.get(`strategy:${slug}`)
        expect(opponent).toEqual(expect.stringMatching(/^strategy-revision:/u))
        const matchId = `match:${series.matchSetId}:${index}`
        expect(row).toEqual([
          matchId,
          series.matchSetId,
          seed,
          arena,
          bottomPlayerId,
          topPlayerId,
          bottomPlayerId === WORKSHOP_PLAYER_ID ? localId : opponent,
          topPlayerId === WORKSHOP_PLAYER_ID ? localId : opponent,
          index,
          sprite,
        ])
        expect(series.matchIds[index]).toBe(matchId)
        expect(series.matches[index]).toEqual({
          matchId,
          status: "pending",
          bottomPlayerId,
          topPlayerId,
          hasReplay: false,
        })
        expect(
          getInitialInitiativePlayerId(seed, bottomPlayerId, topPlayerId),
        ).toBe(initialInitiativePlayerId)
      }
      activeSeries = true
      await expect(createLocalWorkshopPractice(pool, input)).rejects.toThrow(
        "already in progress",
      )
      await expect(
        createLocalWorkshopPractice(pool, {
          ...input,
          rematchOpponent: "reckless",
        }),
      ).rejects.toThrow("already in progress")
      expect(queued).toHaveLength(20)
      expect(guard).toBe(false)
      activeSeries = false
      const repeat = await createLocalWorkshopPractice(pool, input)
      expect(repeat.matchSetId).not.toBe(series.matchSetId)
      expect(queued.slice(20).map((row) => row.slice(2))).toEqual(
        queued.slice(0, 20).map((row) => row.slice(2)),
      )
      for (let offset = 0; offset < 20; offset += 4) {
        const { slug } = practiceSeriesSlot(offset)
        const rematch = await createLocalWorkshopPractice(pool, {
          ...input,
          rematchOpponent: slug,
        })
        expect(practiceSeriesScope(rematch.matchSetId)).toEqual({
          rematchOpponent: slug,
          offset,
          size: 4,
        })
        expect(rematch.matchCount).toBe(4)
        expect(rematch.matches).toHaveLength(4)
        for (const [index, row] of queued.slice(-4).entries()) {
          const matchId = `match:${rematch.matchSetId}:${index}`
          expect(row).toEqual([
            matchId,
            rematch.matchSetId,
            ...queued[offset + index]!.slice(2, 8),
            index,
            sprite,
          ])
          expect(rematch.matchIds[index]).toBe(matchId)
          expect(rematch.matches[index]).toEqual({
            ...series.matches[offset + index],
            matchId,
          })
        }
      }
      activeSeries = true
      const single = await createLocalWorkshopPractice(pool, {
        ...input,
        practiceSeries: false,
      })
      expect(single.matchCount).toBe(1)
      expect(single.opponentRevisionId).toBe(queued.at(-1)![7])
      expect(single.opponentRevisionId).not.toBe(queued[0]![7])
      expect(series).not.toHaveProperty("opponentRevisionId")
      expect(single.matches[0]?.topPlayerId).toBe("player:opponent:reckless")
      expect(single.matchIds).toEqual([`match:${single.matchSetId}:0`])
      const count = queued.length
      activeSolo = true
      await expect(
        createLocalWorkshopPractice(pool, { ...input, practiceSeries: false }),
      ).rejects.toThrow("solo Match is already in progress")
      activeSeries = false
      total = 101
      await expect(createLocalWorkshopPractice(pool, input)).rejects.toThrow(
        "queue is full",
      )
      expect(queued).toHaveLength(count)
      total = 100
      await createLocalWorkshopPractice(pool, input)
      expect(queued).toHaveLength(count + 20)
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it("binds local TypeScript practice to the validated artifact without changing counted admission", () => {
    const revision = buildStrategyRevision({ source: workshopTemplateSource })
    const artifact = revision.metadata.sourceArtifact!
    const identity = {
      providerId: "strategy-language-provider-js-ts",
      contractVersion: STRATEGY_PROVIDER_VALIDATION_CONTRACT_V1_17,
      sourceHash: revision.sourceHash,
      sourceBytes: revision.sourceBytes,
      artifactHash: artifact.hash,
      artifactBytes: artifact.bytes,
    } as const
    const proof = hashStrategyProviderValidationV117(identity)
    const input = {
      ...revision,
      sourceFormat: "typescript" as const,
      metadata: {
        ...revision.metadata,
        providerValidation: { ...identity, proof },
      },
      runtimeServiceValidated: true,
    }
    try {
      vi.stubEnv("COWARDS_LOCAL_WORKSHOP", "1")
      vi.stubEnv("DATABASE_URL", "postgresql://127.0.0.1/cowards_workshop_test")
      const practice = buildWorkshopRevision(input)
      const first = buildWorkshopRevision(input, "user:one")
      const second = buildWorkshopRevision(input, "user:two")
      expect(first.id).not.toEqual(second.id)
      expect(first.id).not.toContain(first.sourceHash)
      expect(first.strategyId).toBe("strategy:workshop:user:one")
      expect(first.metadata.createdBy).toBe("user:one")
      expect(() =>
        assertWorkshopRevisionCanBeTested(first, first.id, "user:two"),
      ).toThrow()
      expect(
        assertWorkshopRevisionCanBeTested(first, first.id, "user:one"),
      ).toBe(first)
      expect(workshopRuntimeSemantics(practice).countedPlayEligible).toBe(false)
      expect(practice.metadata.tags).not.toContain("counted")
      for (const mismatch of [
        { source: input.source + " " },
        { runtimeServiceValidated: false },
        {
          metadata: {
            ...input.metadata,
            providerValidation: { ...identity, proof: "forged" },
          },
        },
        {
          metadata: {
            ...input.metadata,
            sourceArtifact: { ...artifact, bytesBase64: "YmFk" },
          },
        },
      ]) {
        expect(() => buildWorkshopRevision({ ...input, ...mismatch })).toThrow(
          "runtime-service provider validation",
        )
      }
      vi.stubEnv("COWARDS_LOCAL_WORKSHOP", "0")
      expect(() => buildWorkshopRevision(input)).toThrow(
        "runtime-service provider validation",
      )
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it("admits only exact selected runtime-service revisions with collision-safe identity", () => {
    const candidates = [
      {
        sourceFormat: "typescript" as const,
        revision: buildStrategyRevisionV117({ source: workshopTemplateSource }),
      },
      {
        sourceFormat: "python" as const,
        revision: buildPythonStrategyRevisionV117({
          source: pythonTacticalStarterSource,
        }),
      },
      {
        sourceFormat: "rust" as const,
        revision: buildRustStrategyRevisionV117({
          source: rustWasiTacticalStarterSource,
        }),
      },
      {
        sourceFormat: "zig" as const,
        revision: buildZigStrategyRevisionV117({
          source: zigWasiTacticalStarterSource,
        }),
      },
    ]
    const admit = (candidate: (typeof candidates)[number]) =>
      buildWorkshopRevision({
        source: candidate.revision.source,
        sourceFormat: candidate.sourceFormat,
        runtime: candidate.revision.runtime,
        validation: candidate.revision.validation,
        engineCompatibility: candidate.revision.engineCompatibility,
        metadata: candidate.revision.metadata,
        runtimeServiceValidated: true,
      })

    if (String(STRATEGY_RUNTIME_ABI_VERSION) !== "strategy-runtime-abi-v1.17") {
      for (const candidate of candidates) {
        expect(() => admit(candidate)).toThrow(
          "runtime-service provider validation",
        )
      }
      return
    }

    const admitted = candidates.map(admit)
    for (const [index, revision] of admitted.entries()) {
      expect(admit(candidates[index]!)).toEqual(revision)
      expect(revision.id).toMatch(
        /^strategy-revision:workshop:(typescript|python|rust|zig):sha256:[0-9a-f]{64}$/u,
      )
      expect(workshopRuntimeSemantics(revision)).toMatchObject({
        countedPlayEligible: false,
        countedPlayLabel: "Not counted",
      })
      const publicMetadata = publicWorkshopRevisionMetadata(revision.metadata)
      expect(JSON.stringify(publicMetadata)).not.toContain("bytesBase64")
      expect(JSON.stringify(publicMetadata)).not.toContain("sourceIdentity")
    }

    const proofDrift = globalThis.structuredClone(candidates[0]!)
    proofDrift.revision.metadata.providerValidation.proof = `sha256:${"0".repeat(64)}`
    expect(() => admit(proofDrift)).toThrow(
      "runtime-service provider validation",
    )

    const historicalProof = globalThis.structuredClone(candidates[0]!)
    historicalProof.revision.metadata.providerValidation.contractVersion =
      "strategy-language-provider-contract-v1.33"
    historicalProof.revision.metadata.providerValidation.proof = `hmac-sha256:${"0".repeat(64)}`
    expect(() => admit(historicalProof)).toThrow(
      "runtime-service provider validation",
    )

    const identityDrift = globalThis.structuredClone(candidates[0]!)
    const identityArtifact = identityDrift.revision.metadata.sourceArtifact
    if (identityArtifact?.sourceIdentity === undefined) {
      throw new Error("TypeScript v1.17 fixture is missing source identity.")
    }
    identityArtifact.sourceIdentity.lineEndings = {
      kind: "crlf",
      lf: 0,
      crlf: 1,
      cr: 0,
    }
    expect(() => admit(identityDrift)).toThrow(
      "runtime-service provider validation",
    )

    const distinctToolchain = globalThis.structuredClone(candidates[0]!)
    const distinctArtifact = distinctToolchain.revision.metadata.sourceArtifact
    if (distinctArtifact === undefined) {
      throw new Error("TypeScript v1.17 fixture is missing its artifact.")
    }
    distinctArtifact.toolchain.commandSummary = `${distinctArtifact.toolchain.commandSummary} exact-distinct-toolchain`
    const distinctAdmission = admit(distinctToolchain)
    expect(distinctAdmission.sourceHash).toBe(admitted[0]!.sourceHash)
    expect(distinctAdmission.id).not.toBe(admitted[0]!.id)
  }, 30_000)

  it("persists Workshop source identity as an all-or-none v2 record", async () => {
    const revision = buildWorkshopRevision({ source: workshopTemplateSource })
    const calls: { text: string; values?: readonly unknown[] | undefined }[] =
      []
    const query = async (text: string, values?: readonly unknown[]) => {
      calls.push({ text, values })
      if (text.includes("from semantic_authority_selection_head")) {
        return { rows: [semanticHeadRow("bootstrap")], rowCount: 1 }
      }
      return { rows: [], rowCount: 0 }
    }
    const client = { query, release: () => undefined }
    const pool = {
      query,
      connect: async () => client,
    } as unknown as Pool

    await insertWorkshopRevision(pool, revision)

    const insert = calls.find(
      ({ text, values }) =>
        text.includes("insert into strategy_revisions") &&
        values?.[0] === revision.id,
    )
    expect(insert?.values?.slice(10, 18)).toEqual([
      "strategy-source-identity-v2",
      expect.stringMatching(/^[0-9a-f]{64}$/u),
      revision.sourceBytes,
      expect.stringMatching(/^[0-9a-f]{64}$/u),
      revision.sourceBytes,
      "source-line-endings-lf-v1.17",
      expect.objectContaining({ kind: expect.any(String) }),
      false,
    ])
  })

  it("does not expose non-Workshop MatchSets through Workshop status lookup", async () => {
    const pool = {
      query: async () => {
        throw new Error("non-Workshop MatchSet should not be queried")
      },
    } as never

    await expect(
      getWorkshopTestSummary(pool, "match-set:ranked:secret"),
    ).resolves.toBeNull()
  })
})
