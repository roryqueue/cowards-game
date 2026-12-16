/// <reference types="node" />

import { describe, expect, it } from "vitest"
import {
  ANALYTICS_PROFILE_SCHEMA_VERSION,
  ANALYTICS_RUN_SCHEMA_VERSION,
  ANALYTICS_SUMMARY_SCHEMA_VERSION,
  assertAnalyticsPublicSummaryLeakSafe,
  deriveAnalyticsEvidenceBand,
} from "./analytics.js"
import {
  assertPublicMatchSetResultLeakSafe,
  COMPETITION_PRESET_IDS,
  getCompetitionPreset,
} from "./competition.js"
import {
  assertCompetitionPolicyV136PublicLeakSafe,
  COMPETITION_POLICY_V1_36_AUTHORITY_OWNERS,
  COMPETITION_POLICY_V1_36_COUNTED_STATE_PUBLIC_PROJECTIONS,
  COMPETITION_POLICY_V1_36_COUNTED_STATE_SCOPE,
  COMPETITION_POLICY_V1_36_FORBIDDEN_CLAIMS,
  COMPETITION_POLICY_V1_36_ID,
  COMPETITION_POLICY_V1_36_POSTURE,
  COMPETITION_POLICY_V1_36_PRIVACY_EXCLUSIONS,
  COMPETITION_POLICY_V1_36_PUBLIC_PAYLOAD,
  COMPETITION_POLICY_V1_36_TRUST_SURFACES,
} from "./competition-policy-v1-36.js"
import {
  assertPublicServiceDtoLeakSafe,
  SERVICE_API_ROUTES,
  SERVICE_API_VERSION,
} from "./service.js"
import { assertPublicOutputLeakSafe } from "./public-output-privacy.js"
import {
  ActionSchema,
  AnalyticsGauntletRunSummarySchema,
  ChronicleSchema,
  PublicLadderPageServiceDtoSchema,
  PublicMatchSetSummaryServiceDtoSchema,
  PublicReplayMetadataServiceDtoSchema,
  PublicStrategyPageServiceDtoSchema,
  RuntimeExecutionServiceRequestSchema,
  RuntimeExecutionServiceResponseSchema,
  RuntimeViolationUserGuidanceSchema,
  RuntimeViolationTypeSchema,
  SoldierInactivityExplanationDtoSchema,
  SoldierInactivityExplanationCauseSchema,
  SoldierSchema,
  StrategyArtifactPublicSummarySchema,
  StrategyArtifactSchema,
  StrategyRevisionValidationReportSchema,
  StrategyRevisionValidationIssueSchema,
  StrategyRevisionSchema,
  WorkshopAnalyticsComparisonServiceDtoSchema,
  WorkshopTestSummaryServiceDtoSchema,
} from "./schemas.js"
import { fixtures } from "./fixtures/index.js"
import {
  defaultRuntimeMetadata,
  describeStrategyRuntimeProductSemantics,
  evaluateStrategyRuntimeCountedEligibility,
  getSupportedStrategyLanguageBySourceFormat,
  getSupportedStrategyLanguageRecord,
  getStrategyLanguageProviderRecord,
  assertNonJsRuntimeGuardrails,
  assertStrategyRuntimeSandboxReadinessContract,
  assertStrategyRuntimePackagePolicyContract,
  NON_JS_RUNTIME_PROMOTION_CRITERIA,
  NON_JS_RUNTIME_SUPPORT_POLICY,
  RUNTIME_BROKER_REGISTRY,
  RUNTIME_BROKER_REGISTRY_VERSION,
  STRATEGY_LANGUAGE_PROVIDER_CONTRACT_VERSION,
  STRATEGY_LANGUAGE_PROVIDER_REGISTRY,
  SUPPORTED_STRATEGY_LANGUAGES,
  STRATEGY_RUNTIME_ADAPTER_REGISTRY,
  STRATEGY_RUNTIME_ABI_VERSION,
  STRATEGY_RUNTIME_PACKAGE_POLICY_CLAIMS,
  STRATEGY_RUNTIME_SANDBOX_READINESS_CLAIMS,
  STRATEGY_RUNTIME_PRODUCT_VALIDATION_CODES,
  getStrategyRuntimePackagePolicyClaim,
  getStrategyRuntimeSandboxReadinessClaim,
  runtimeCompatibilityKey,
  validateStrategyLanguageProviderRuntimeCompatibility,
  validateRuntimeBrokerRegistryMatch,
  validateStrategyRuntimeMetadataPolicy,
} from "./runtime.js"
import {
  RUNTIME_EXECUTION_SERVICE_AUTHORITY_POLICY,
  RUNTIME_EXECUTION_SERVICE_BOUNDARY_CONTRACT,
  RUNTIME_EXECUTION_SERVICE_CURRENT_IMPLEMENTATION,
  RUNTIME_EXECUTION_SERVICE_FAILURE_PRIVACY_POLICY,
  RUNTIME_EXECUTION_SERVICE_TRANSPORT_BINDING,
  RUNTIME_EXECUTION_SERVICE_VERSION,
  RUNTIME_SEMANTIC_RECEIPT_ALGORITHM,
  RUNTIME_SEMANTIC_RECEIPT_KEY_ID,
  RUNTIME_SEMANTIC_RECEIPT_PROFILE,
  RUNTIME_SEMANTIC_RECEIPT_SCHEMA_VERSION,
} from "./runtime-execution-service.js"
import { HISTORICAL_RUNTIME_EXECUTION_SERVICE_V1_16 } from "./runtime-execution-service-v1-16-compat.js"
import { CURRENT_CANONICAL_COMPATIBILITY_TUPLE_RECORD } from "./integrity-authority.js"
import { COMPATIBILITY_VERSIONS } from "./versions.js"
import { STRATEGY_SOURCE_BYTES } from "./constants.js"
import { readFileSync } from "node:fs"
import {
  RUNTIME_VIOLATION_TYPES,
  SOLDIER_INACTIVITY_EXPLANATION_CAUSES,
} from "./types.js"
import type { AnalyticsGauntletRunSummary } from "./analytics.js"
import * as publicSpec from "./index.js"

const bindSelectedRuntimeMatchAuthority = <
  TMatch extends {
    matchId: string
    seed: string
    arenaVariant: { id: string }
    bottomPlayerId: string
    topPlayerId: string
    bottomStrategyRevisionId: string
    topStrategyRevisionId: string
  },
>(
  match: TMatch,
  bottomEntrantKey: string,
  topEntrantKey: string,
) =>
  String(STRATEGY_RUNTIME_ABI_VERSION) !== "strategy-runtime-abi-v1.19"
    ? match
    : {
        ...match,
        initialInitiativePlayerId: match.bottomPlayerId,
        candidateMatch: {
          semanticAuthorityKey: "runtime-v1.19" as const,
          matchId: match.matchId,
          seed: match.seed,
          arenaVariantId: match.arenaVariant.id,
          bottomStrategyRevisionId: match.bottomStrategyRevisionId,
          topStrategyRevisionId: match.topStrategyRevisionId,
          bottomPlayerId: match.bottomPlayerId,
          topPlayerId: match.topPlayerId,
          bottomEntrantKey,
          topEntrantKey,
          setPolicyVersion:
            "canonical-set-policy-v1.37-four-condition-v1" as const,
          scenarioId: `set-scenario:sha256:${"1".repeat(64)}` as const,
          conditionId: `set-condition:sha256:${"2".repeat(64)}` as const,
          conditionOrdinal: 0 as const,
          conditionSuffix: "a-bottom-a-first" as const,
          requestIdentity: `set-request:sha256:${"3".repeat(64)}` as const,
          arenaCatalogVersion: "canonical-arena-catalog-v1.37" as const,
          arenaSemanticGeometryHash: `sha256:${"4".repeat(64)}` as const,
          initialInitiativeEntrantKey: bottomEntrantKey,
          initialInitiativePlayerId: match.bottomPlayerId,
        },
      }

describe("Coward's Game spec contracts", () => {
  describe("versioned public semantic authority", () => {
    it("keeps unversioned observation schemas on the generated Phase-259 selection", () => {
      const currentIsV119 =
        String(
          publicSpec.CURRENT_SEMANTIC_AUTHORITY_GENERATED.selection
            .runtimeAbiVersion,
        ) === "strategy-runtime-abi-v1.19"
      expect(publicSpec.CURRENT_SEMANTIC_RUNTIME_ABI_VERSION).toBe(
        publicSpec.CURRENT_SEMANTIC_AUTHORITY_GENERATED.selection
          .runtimeAbiVersion,
      )
      expect(publicSpec.StrategyInputSchema).toBe(
        currentIsV119
          ? publicSpec.StrategyInputV119Schema
          : publicSpec.StrategyInputV117Schema,
      )
      expect(publicSpec.SoldierBrainInputSchema).toBe(
        currentIsV119
          ? publicSpec.SoldierBrainInputV119Schema
          : publicSpec.SoldierBrainInputV117Schema,
      )
    })

    it("exports the exact v1.19 observation, arena, and Set candidates from the package root", () => {
      const currentInput = fixtures.valid.standardStrategyInput
      const historicalInput = {
        ...currentInput,
      } as Record<string, unknown>
      delete historicalInput.startingSide
      delete historicalInput.initialInitiativePlayerId
      delete historicalInput.hasInitialInitiative
      delete historicalInput.roundInitiativePlayerId
      delete historicalInput.hasRoundInitiative
      const candidateInput = {
        ...historicalInput,
        startingSide: "bottom",
        initialInitiativePlayerId: "player:bottom",
        hasInitialInitiative: true,
        roundInitiativePlayerId: "player:top",
        hasRoundInitiative: false,
      }

      expect(publicSpec.StrategyInputV119Schema.parse(candidateInput)).toEqual(
        candidateInput,
      )
      expect(
        publicSpec.StrategyInputV119Schema.safeParse(historicalInput).success,
      ).toBe(false)
      expect(
        publicSpec.StrategyInputV119Schema.safeParse({
          ...candidateInput,
          initiativePlayerId: "player:bottom",
        }).success,
      ).toBe(false)
      expect(publicSpec.STRATEGY_OBSERVATION_ABI_V1_19).toMatchObject({
        runtimeAbiVersion: "strategy-runtime-abi-v1.19",
        lifecycle: { active: false },
      })
      expect(publicSpec.CANONICAL_ARENA_CATALOG_V1_37.catalogVersion).toBe(
        "canonical-arena-catalog-v1.37",
      )
      expect(publicSpec.SET_CONDITION_POLICY_V1_37.version).toBe(
        "canonical-set-policy-v1.37-four-condition-v1",
      )
    })

    it.each([undefined, null, "Blue", "Orange", "left", "BOTTOM", 0, false])(
      "rejects startingSide %j on both callbacks, including covered vision",
      (startingSide) => {
        expect(
          publicSpec.StrategyInputSchema.safeParse({
            ...fixtures.valid.standardStrategyInput,
            startingSide,
          }).success,
        ).toBe(false)
        for (const schema of [
          publicSpec.SoldierBrainInputSchema,
          publicSpec.CoveredSoldierBrainInputV1Schema,
        ]) {
          expect(
            schema.safeParse({
              ...fixtures.valid.standardSoldierBrainInput,
              startingSide,
            }).success,
          ).toBe(false)
        }
      },
    )

    it("projects the shared truthful fixtures through exact v1.17 and v1.19 schemas", () => {
      const historicalStrategyInput = {
        ...fixtures.valid.standardStrategyInput,
      } as Record<string, unknown>
      delete historicalStrategyInput.startingSide
      delete historicalStrategyInput.initialInitiativePlayerId
      delete historicalStrategyInput.hasInitialInitiative
      delete historicalStrategyInput.roundInitiativePlayerId
      delete historicalStrategyInput.hasRoundInitiative
      const historicalSoldierBrainInput = {
        ...fixtures.valid.standardSoldierBrainInput,
      } as Record<string, unknown>
      delete historicalSoldierBrainInput.startingSide
      delete historicalSoldierBrainInput.hasAdvancedThisActivation

      const historicalStrategy = publicSpec.StrategyInputV117Schema.parse(
        historicalStrategyInput,
      )
      const historicalSoldierBrain =
        publicSpec.SoldierBrainInputV117Schema.parse(
          historicalSoldierBrainInput,
        )

      expect(historicalStrategy).not.toHaveProperty("initialInitiativePlayerId")
      expect(historicalStrategy).not.toHaveProperty("hasInitialInitiative")
      expect(historicalStrategy).not.toHaveProperty("roundInitiativePlayerId")
      expect(historicalStrategy).not.toHaveProperty("hasRoundInitiative")
      expect(historicalSoldierBrain).not.toHaveProperty(
        "hasAdvancedThisActivation",
      )

      const candidateStrategy = publicSpec.StrategyInputV119Schema.parse({
        ...historicalStrategy,
        startingSide: "bottom",
        initialInitiativePlayerId: "bottom",
        hasInitialInitiative: true,
        roundInitiativePlayerId: "bottom",
        hasRoundInitiative: true,
      })
      const candidateSoldierBrain =
        publicSpec.SoldierBrainInputV119Schema.parse({
          ...historicalSoldierBrain,
          startingSide: "bottom",
          hasAdvancedThisActivation: false,
        })

      expect(candidateStrategy).toMatchObject({
        initialInitiativePlayerId: "bottom",
        hasInitialInitiative: true,
        roundInitiativePlayerId: "bottom",
        hasRoundInitiative: true,
      })
      expect(candidateSoldierBrain.hasAdvancedThisActivation).toBe(false)
      expect(
        publicSpec.StrategyInputSchema.parse(
          fixtures.valid.standardStrategyInput,
        ),
      ).toEqual(fixtures.valid.standardStrategyInput)
      expect(
        publicSpec.SoldierBrainInputSchema.parse(
          fixtures.valid.standardSoldierBrainInput,
        ),
      ).toEqual(fixtures.valid.standardSoldierBrainInput)
      expect(
        publicSpec.StrategyInputV119Schema.safeParse({
          ...candidateStrategy,
          hasRoundInitiative: undefined,
        }).success,
      ).toBe(false)
      expect(
        publicSpec.SoldierBrainInputV119Schema.safeParse({
          ...candidateSoldierBrain,
          hasAdvancedThisActivation: undefined,
        }).success,
      ).toBe(false)
    })

    it("rejects partial, mixed, and premature current selectors", () => {
      const current = publicSpec.CURRENT_SEMANTIC_AUTHORITY_GENERATED.selection
      const alternateKey =
        String(current.semanticAuthorityKey) === "runtime-v1.17"
          ? "runtime-v1.19"
          : "runtime-v1.17"
      const alternateRuntimeAbi =
        String(current.runtimeAbiVersion) === "strategy-runtime-abi-v1.17"
          ? "strategy-runtime-abi-v1.19"
          : "strategy-runtime-abi-v1.17"
      expect(
        publicSpec.resolveCurrentSemanticAuthoritySelection({
          semanticAuthorityKey: current.semanticAuthorityKey,
        }),
      ).toEqual(current)
      for (const selector of [
        { semanticAuthorityKey: alternateKey },
        { runtimeAbiVersion: current.runtimeAbiVersion },
        {
          semanticAuthorityKey: current.semanticAuthorityKey,
          runtimeAbiVersion: alternateRuntimeAbi,
        },
      ]) {
        expect(
          publicSpec.resolveCurrentSemanticAuthoritySelection(selector),
        ).toBeUndefined()
      }
    })
  })

  describe("competition-policy-v1.36", () => {
    it("POST-01/D-02 locks the exact public beta trial competition posture", () => {
      expect(COMPETITION_POLICY_V1_36_ID).toBe("competition-policy-v1.36")
      expect(COMPETITION_POLICY_V1_36_POSTURE.publicLabel).toBe(
        "public beta trial competition",
      )
    })

    it("POST-01/D-03/D-04 preserves resettable Season copy and the no durable rating promise", () => {
      expect(COMPETITION_POLICY_V1_36_POSTURE.standingsScope).toBe(
        "resettable Season-scoped standings",
      )
      expect(COMPETITION_POLICY_V1_36_POSTURE.durableRatingPromise).toBe(
        "no durable permanent rating promise",
      )
      expect(COMPETITION_POLICY_V1_36_POSTURE.completedSeasonLabel).toContain(
        "completed Seasons remain resettable public beta trial competition evidence",
      )
      expect(COMPETITION_POLICY_V1_36_POSTURE.completedSeasonLabel).toContain(
        "not durable rating truth",
      )
      expect(COMPETITION_POLICY_V1_36_POSTURE.archivedSeasonLabel).toContain(
        "archived Seasons remain resettable public beta trial competition evidence",
      )
      expect(COMPETITION_POLICY_V1_36_POSTURE.archivedSeasonLabel).toContain(
        "not durable rating truth",
      )
    })

    it("POST-03/D-11 defines counted-state public projection vocabulary only", () => {
      expect(
        COMPETITION_POLICY_V1_36_COUNTED_STATE_PUBLIC_PROJECTIONS.map(
          (projection) => projection.state,
        ),
      ).toEqual([
        "pending",
        "counted",
        "retrying",
        "degraded_system_failure",
        "non_counted",
        "non_competitive",
        "under_review",
        "disputed",
        "invalid",
        "invalidated",
      ])
      expect(
        COMPETITION_POLICY_V1_36_COUNTED_STATE_PUBLIC_PROJECTIONS.map(
          (projection) => projection.publicMeaning,
        ).join(" "),
      ).toMatch(
        /pending|counted|retrying|degraded system failure|non-counted|non-competitive|under review|disputed|invalid|invalidated/,
      )
      expect(COMPETITION_POLICY_V1_36_COUNTED_STATE_SCOPE).toContain(
        "public projection vocabulary only",
      )
      expect(COMPETITION_POLICY_V1_36_COUNTED_STATE_SCOPE).toContain(
        "Phase 252 owns final persistence enum mappings",
      )
    })

    it("POST-02/D-12 represents forbidden claim categories with concrete examples", () => {
      expect(
        COMPETITION_POLICY_V1_36_FORBIDDEN_CLAIMS.map(
          (claim) => claim.category,
        ),
      ).toEqual([
        "durable-rating",
        "production-sandbox",
        "package-ecosystem",
        "tinygo-production",
        "raw-diagnostic",
        "private-runtime",
        "mature-staffed-moderation",
        "rating-refund",
        "all-time-ranking",
      ])
      for (const claim of COMPETITION_POLICY_V1_36_FORBIDDEN_CLAIMS) {
        expect(claim.examples.length).toBeGreaterThanOrEqual(2)
        expect(claim.examples.every((example) => example.length > 0)).toBe(true)
      }
    })

    it("POST-03 keeps authoritative owners outside React rules and web/API Strategy execution", () => {
      expect(COMPETITION_POLICY_V1_36_TRUST_SURFACES).toEqual(
        expect.arrayContaining([
          "competition-index",
          "competition-detail",
          "entry",
          "season",
          "standings",
          "result",
          "replay",
          "player",
          "strategy",
          "governance",
          "docs",
          "fixtures",
          "snapshots",
          "proof-artifacts",
          "monitors",
        ]),
      )
      expect(COMPETITION_POLICY_V1_36_AUTHORITY_OWNERS).toMatchObject({
        specContract: expect.stringContaining("vocabulary"),
        goBackendOrchestration: expect.stringContaining("normal orchestration"),
        runtimeServiceProviderBoundary: expect.stringContaining(
          "hostile Strategy validation/build/execution",
        ),
        persistence: expect.stringContaining("canonical stored evidence"),
        webProjection: expect.stringContaining("public projections only"),
        staticMonitorProof: expect.stringContaining("static drift checks"),
      })
      expect(COMPETITION_POLICY_V1_36_AUTHORITY_OWNERS.webProjection).toContain(
        "no game rules",
      )
      expect(
        COMPETITION_POLICY_V1_36_AUTHORITY_OWNERS.goBackendOrchestration,
      ).toContain("no Strategy execution")
    })

    it("POST-03 public payload is leak-safe and rejects private competition markers", () => {
      expect(COMPETITION_POLICY_V1_36_PRIVACY_EXCLUSIONS).toEqual(
        expect.arrayContaining([
          "Strategy source",
          "StrategyMemory",
          "SoldierMemory",
          "objective payloads",
          "raw diagnostics",
          "artifact bytes",
          "host paths",
          "env values",
          "tokens",
          "DB details",
          "package paths",
          "private runtime internals",
          "dispute internals",
          "account-recovery payloads",
          "operator-only governance details",
        ]),
      )
      expect(() =>
        assertCompetitionPolicyV136PublicLeakSafe(
          COMPETITION_POLICY_V1_36_PUBLIC_PAYLOAD,
        ),
      ).not.toThrow()

      for (const privateMarker of [
        { strategySource: "private strategy code" },
        { StrategyMemory: { hidden: true } },
        { SoldierMemory: { hidden: true } },
        { objectivePayload: { hidden: true } },
        { rawDiagnostics: "Traceback" },
        { artifactBytesBase64: "abc123" },
        { hostPaths: ["/private/path"] },
        { envValues: { DATABASE_URL: "postgres://private" } },
        { tokens: ["Bearer private"] },
        { dbDetails: "private DSN" },
        { packagePaths: ["site-packages/private"] },
        { privateRuntimeInternals: { stderr: "private" } },
        { disputeInternals: { operatorNote: "private" } },
        { accountRecoveryPayloads: { secret: "private" } },
        { operatorOnlyGovernance: { hidden: true } },
      ]) {
        expect(() =>
          assertCompetitionPolicyV136PublicLeakSafe(privateMarker),
        ).toThrow(/private/)
      }
    })
  })

  it("exposes generation-ready v1.8 service route metadata and public DTO schemas", () => {
    expect(SERVICE_API_VERSION).toBe("service-api-v1.8")
    expect(SERVICE_API_ROUTES.getPublicStrategyPage).toMatchObject({
      id: "getPublicStrategyPage",
      operationId: "getPublicStrategyPage",
      method: "GET",
      path: "/public/strategies/{strategyId}",
      authScope: "public",
      privacyClass: "public",
    })

    for (const [routeId, route] of Object.entries(SERVICE_API_ROUTES)) {
      expect(route.id).toBe(routeId)
      expect(route.operationId).toBeTruthy()
      expect(route.method).toMatch(/^(GET|POST|DELETE)$/)
      expect(route.path).toMatch(/^\//)
      expect(route.authScope).toBeTruthy()
      expect(route.privacyClass).toBeTruthy()
      expect(route.request).toBeTruthy()
      expect(route.response).toBeTruthy()
      expect(route.error).toBeTruthy()
      expect(route.examples.length).toBeGreaterThan(0)
      expect(route.fixtureRefs.length).toBeGreaterThan(0)
    }

    const publicSchemas = [
      PublicMatchSetSummaryServiceDtoSchema,
      PublicLadderPageServiceDtoSchema,
      PublicReplayMetadataServiceDtoSchema,
      PublicStrategyPageServiceDtoSchema,
    ]
    for (const schema of publicSchemas) {
      expect(typeof schema.parse).toBe("function")
    }
    for (const route of Object.values(SERVICE_API_ROUTES)) {
      if (route.privacyClass === "public") {
        for (const example of route.examples) {
          assertPublicServiceDtoLeakSafe(example)
        }
      }
    }
  })

  it("parses Workshop read service DTOs without private fields", () => {
    const testSummary = WorkshopTestSummaryServiceDtoSchema.parse({
      apiVersion: SERVICE_API_VERSION,
      kind: "workshopTestSummary",
      matchSetId: "match-set:workshop:demo",
      summary: {
        matchSetId: "match-set:workshop:demo",
        status: "complete",
        matchCount: 1,
        matchIds: ["match:demo"],
        matches: [
          {
            matchId: "match:demo",
            status: "complete",
            bottomPlayerId: "player:bottom",
            topPlayerId: "player:top",
            outcome: { type: "DRAW" },
            hasReplay: true,
          },
        ],
        scoring: {
          complete: true,
          degraded: false,
          rankings: [],
        },
      },
    })
    const comparison = WorkshopAnalyticsComparisonServiceDtoSchema.parse({
      apiVersion: SERVICE_API_VERSION,
      kind: "workshopAnalyticsComparison",
      profileId: "analytics-profile:demo",
      comparison: {
        profileId: "analytics-profile:demo",
        baseRunId: "analytics-run:base",
        compareRunId: "analytics-run:compare",
        compatibilityEquivalent: true,
        delta: { wins: 1, losses: -1, draws: 0, points: 3 },
      },
    })

    expect(() => assertPublicServiceDtoLeakSafe(testSummary)).not.toThrow()
    expect(() => assertPublicServiceDtoLeakSafe(comparison)).not.toThrow()
    expect(() =>
      assertPublicServiceDtoLeakSafe({
        ...testSummary,
        summary: {
          ...testSummary.summary,
          ownerDebug: { hidden: true },
        },
      }),
    ).toThrow(/private field/)
  })

  it("public output leak guard catches normalized fields and private markers", () => {
    expect(() =>
      assertPublicOutputLeakSafe({ nested: { StackTrace: "private" } }),
    ).toThrow(/private field/)
    expect(() =>
      assertPublicOutputLeakSafe({ message: "failed with Bearer secret" }),
    ).toThrow(/private marker/)
  })

  it("compatibility versions have exactly the core six keys", () => {
    expect(Object.keys(COMPATIBILITY_VERSIONS)).toEqual([
      "spec",
      "engine",
      "runtimeJs",
      "chronicle",
      "strategyRevision",
      "arenaVariant",
    ])
  })

  it("standard initial Soldiers include 16 Soldiers total", () => {
    expect(fixtures.valid.standardInitialSoldiers).toHaveLength(16)
  })

  it("bottom Soldiers face UP and top Soldiers face DOWN", () => {
    const bottom = fixtures.valid.standardInitialSoldiers.filter(
      (soldier) => soldier.ownerPlayerId === "bottom",
    )
    const top = fixtures.valid.standardInitialSoldiers.filter(
      (soldier) => soldier.ownerPlayerId === "top",
    )

    expect(bottom.every((soldier) => soldier.facing === "UP")).toBe(true)
    expect(top.every((soldier) => soldier.facing === "DOWN")).toBe(true)
  })

  it("ActionSchema accepts MOVE, TURN, and TURN_TO_STONE", () => {
    expect(
      ActionSchema.safeParse({ type: "MOVE", direction: "UP" }).success,
    ).toBe(true)
    expect(
      ActionSchema.safeParse({ type: "TURN", direction: "LEFT" }).success,
    ).toBe(true)
    expect(ActionSchema.safeParse({ type: "TURN_TO_STONE" }).success).toBe(true)
  })

  it("RuntimeViolationTypeSchema accepts only player-caused public violations", () => {
    expect(
      RUNTIME_VIOLATION_TYPES.map((type) =>
        RuntimeViolationTypeSchema.parse(type),
      ),
    ).toEqual([
      "INVALID_OUTPUT",
      "TIMEOUT",
      "THROWN_EXCEPTION",
      "FORBIDDEN_CAPABILITY",
      "OVERSIZED_OUTPUT",
    ])

    for (const infrastructureLabel of [
      "MALFORMED_IPC",
      "SUBPROCESS_EXIT",
      "SUBPROCESS_SIGNAL",
      "SPAWN_FAILED",
      "SYSTEM_FAILURE",
    ]) {
      expect(
        RuntimeViolationTypeSchema.safeParse(infrastructureLabel).success,
      ).toBe(false)
    }
  })

  it("RuntimeViolationUserGuidanceSchema accepts concise public guidance", () => {
    const guidance = {
      label: "Strategy timed out",
      constraint: "Strategy methods must finish within the runtime timeout.",
      remediation: "Simplify the loop or reduce per-Cycle work.",
    }

    expect(RuntimeViolationUserGuidanceSchema.parse(guidance)).toEqual(guidance)
  })

  it("runtime product semantics quarantine every provider without exact evidence", () => {
    const jsRuntime = defaultRuntimeMetadata()
    const pythonRuntime = {
      abiVersion: STRATEGY_RUNTIME_ABI_VERSION,
      language: { id: "python", version: "3.9" },
      adapter: {
        id: "runtime-python-subprocess-experimental",
        version: "0.1.0-experimental",
      },
      package: { mode: "none", entrypoint: "default" },
      requiredCapabilities: [],
      limits: jsRuntime.limits,
    }

    expect(evaluateStrategyRuntimeCountedEligibility(jsRuntime)).toEqual({
      ok: false,
      code: "NON_COUNTED_RUNTIME",
      publicMessage:
        "Strategy runtime is experimental and not counted-play eligible.",
    })
    expect(evaluateStrategyRuntimeCountedEligibility(pythonRuntime)).toEqual({
      ok: false,
      code: "NON_COUNTED_RUNTIME",
      publicMessage:
        "Strategy runtime is experimental and not counted-play eligible.",
    })
    expect(
      describeStrategyRuntimeProductSemantics(pythonRuntime),
    ).toMatchObject({
      languageLabel: "Python",
      readinessLabel: "Provenance evidence only",
      countedPlayLabel: "Not counted",
      experimental: false,
    })
    expect(
      STRATEGY_RUNTIME_ADAPTER_REGISTRY.every(
        (adapter) =>
          adapter.id === "runtime-python-subprocess-experimental" ||
          adapter.isolationPromotionState === "evidence-only",
      ),
    ).toBe(true)
    expect(
      STRATEGY_RUNTIME_ADAPTER_REGISTRY.find(
        (adapter) => adapter.id === "runtime-python-subprocess-experimental",
      ),
    ).toMatchObject({
      enabledForNormalPlay: true,
      countedResultsAllowed: true,
      isolationPromotionState: "evidence-only",
    })
    expect(
      STRATEGY_RUNTIME_ADAPTER_REGISTRY.find(
        (adapter) => adapter.id === "runtime-js-container-subprocess",
      )?.isolationPromotionCriteria,
    ).toEqual(
      expect.arrayContaining([
        "required-container-probes",
        "resource-limits",
        "filesystem-denial",
        "network-denial",
        "image-provenance",
        "deployment-preflight",
        "failure-taxonomy",
        "redacted-diagnostics",
        "local-ergonomics",
      ]),
    )
    const containerRuntime = {
      ...jsRuntime,
      adapter: {
        id: "runtime-js-container-subprocess" as const,
        version: COMPATIBILITY_VERSIONS.runtimeJs,
      },
    }
    expect(evaluateStrategyRuntimeCountedEligibility(containerRuntime)).toEqual(
      {
        ok: false,
        code: "NON_COUNTED_RUNTIME",
        publicMessage:
          "Strategy runtime is experimental and not counted-play eligible.",
      },
    )
    expect(
      describeStrategyRuntimeProductSemantics(containerRuntime),
    ).toMatchObject({
      adapterLabel: "runtime-js container subprocess",
      readinessLabel: "Provenance evidence only",
      countedPlayLabel: "Not counted",
      countedPlayEligible: false,
    })
    expect(() => assertNonJsRuntimeGuardrails()).not.toThrow()
    expect(() => assertStrategyRuntimeSandboxReadinessContract()).not.toThrow()
    expect(() => assertStrategyRuntimePackagePolicyContract()).not.toThrow()
    expect(
      STRATEGY_RUNTIME_SANDBOX_READINESS_CLAIMS.every(
        (claim) => claim.productionSandboxCertification === false,
      ),
    ).toBe(true)
    expect(getStrategyRuntimeSandboxReadinessClaim("typescript")).toMatchObject(
      {
        evidenceClass: "source-artifact-provenance",
        artifactPosture: "source-language-artifact-provenance",
        publicLabel: "Provenance evidence only",
      },
    )
    expect(getStrategyRuntimeSandboxReadinessClaim("python")).toMatchObject({
      evidenceClass: "source-artifact-provenance",
      artifactPosture: "source-language-artifact-provenance",
      publicLabel: "Provenance evidence only",
    })
    expect(getStrategyRuntimeSandboxReadinessClaim("rust")).toMatchObject({
      evidenceClass: "immutable-wasm-wasi-preview1-artifact",
      artifactPosture: "immutable-wasm-wasi-preview1",
      publicLabel: "WASM/WASI artifact-backed evidence",
    })
    expect(getStrategyRuntimeSandboxReadinessClaim("zig")).toMatchObject({
      evidenceClass: "immutable-wasm-wasi-preview1-artifact",
      artifactPosture: "immutable-wasm-wasi-preview1",
      publicLabel: "WASM/WASI artifact-backed evidence",
    })
    expect(getStrategyRuntimeSandboxReadinessClaim("tinygo")).toMatchObject({
      evidenceClass: "spike-only-hidden",
      unavailableInProduction: true,
      publicLabel: "Hidden spike-only lane",
    })
    expect(
      STRATEGY_RUNTIME_PACKAGE_POLICY_CLAIMS.every(
        (claim) =>
          claim.productionPackageMode === "none" &&
          claim.hostImportsAllowed === false &&
          claim.richPackagesAllowed === false &&
          claim.nativeDependenciesAllowed === false,
      ),
    ).toBe(true)
    expect(getStrategyRuntimePackagePolicyClaim("typescript")).toMatchObject({
      productionPackageMode: "none",
      publicLabel: "No packages",
      hostImportsAllowed: false,
      richPackagesAllowed: false,
    })
    expect(getStrategyRuntimePackagePolicyClaim("python")).toMatchObject({
      productionPackageMode: "none",
      publicLabel: "No packages",
      hostImportsAllowed: false,
      richPackagesAllowed: false,
    })
    expect(getStrategyRuntimePackagePolicyClaim("rust")).toMatchObject({
      productionPackageMode: "none",
      nativeDependenciesAllowed: false,
    })
    expect(getStrategyRuntimePackagePolicyClaim("zig")).toMatchObject({
      productionPackageMode: "none",
      nativeDependenciesAllowed: false,
    })
    expect(getStrategyRuntimePackagePolicyClaim("tinygo")).toMatchObject({
      productionPackageMode: "none",
      richPackagesAllowed: false,
    })
    expect(NON_JS_RUNTIME_SUPPORT_POLICY).toMatchObject({
      status: "partial-production-supported",
      productionSupportedLanguageIds: [
        "javascript",
        "typescript",
        "python",
        "rust",
        "zig",
      ],
      experimentalLanguageIds: [],
      publicLanguagePickerAllowed: true,
    })
    expect(
      NON_JS_RUNTIME_PROMOTION_CRITERIA.map((criterion) => criterion.id),
    ).toEqual(
      expect.arrayContaining([
        "deterministic-language-semantics",
        "production-sandbox",
        "package-policy",
        "workshop-ux-docs",
        "compatibility-keys",
        "counted-eligibility",
        "replay-export-privacy",
        "rollback-policy",
        "deprecation-policy",
      ]),
    )
  })

  it("v1.32 supported language registry is the product semantics source", () => {
    expect(SUPPORTED_STRATEGY_LANGUAGES.map((language) => language.id)).toEqual(
      ["javascript", "typescript", "python", "rust", "zig"],
    )
    for (const language of SUPPORTED_STRATEGY_LANGUAGES) {
      expect(language.supportStatus).toBe("supported")
      expect(language.providerId).toMatch(/^strategy-language-provider-/)
      expect(language.publicLabel).toContain(language.label)
      expect(language.docsReference).toMatch(/^runtime\/languages#/)
      expect(language.examplesReference.length).toBeGreaterThan(0)
      expect(language.deterministicRestrictions.length).toBeGreaterThan(0)
      expect(language.privacyRules.join(" ")).toContain("Public evidence")
      expect(
        STRATEGY_RUNTIME_ADAPTER_REGISTRY.some(
          (adapter) =>
            adapter.id === language.defaultAdapterId &&
            adapter.runtimeTarget === language.runtimeTarget &&
            (adapter.supportedLanguageIds as readonly string[]).includes(
              language.id,
            ),
        ),
      ).toBe(true)
      expect(getSupportedStrategyLanguageRecord(language.id)?.providerId).toBe(
        language.providerId,
      )
      expect(
        getSupportedStrategyLanguageBySourceFormat(language.sourceFormat)?.id,
      ).toBe(language.id)
    }
    expect(
      SUPPORTED_STRATEGY_LANGUAGES.filter(
        (language) => language.countedEligibility === "eligible",
      ).map((language) => language.id),
    ).toEqual(["javascript", "typescript", "python", "rust", "zig"])
    expect(
      SUPPORTED_STRATEGY_LANGUAGES.filter(
        (language) =>
          (language as { countedEligibility: string }).countedEligibility ===
          "pending-evidence",
      ).map((language) => language.id),
    ).toEqual([])
    expect(getSupportedStrategyLanguageRecord("tinygo")).toBeNull()
    expect(getSupportedStrategyLanguageBySourceFormat("tinygo")).toBeNull()
  })

  it("selected strategy language providers declare ABI and boundary posture", () => {
    expect(STRATEGY_LANGUAGE_PROVIDER_CONTRACT_VERSION).toBe(
      "runtime-provider-validation-v1.17",
    )
    expect(STRATEGY_LANGUAGE_PROVIDER_REGISTRY).toHaveLength(4)
    for (const language of SUPPORTED_STRATEGY_LANGUAGES) {
      const provider = getStrategyLanguageProviderRecord(language.id)
      expect(provider?.id).toBe(language.providerId)
      expect(provider?.contractVersion).toBe(
        STRATEGY_LANGUAGE_PROVIDER_CONTRACT_VERSION,
      )
      expect(provider?.runtimeAbiVersion).toBe(STRATEGY_RUNTIME_ABI_VERSION)
      expect(provider?.executionOwner).toBe("runtime-service")
      expect(provider?.selectionPolicy).toBe("runtime-broker-registry")
      expect(provider?.failureTaxonomy).toMatchObject({
        strategyFailureKind: "runtimeViolation",
        systemFailureKind: "systemFailure",
        publicDiagnostics: "redacted",
      })
      expect(provider?.boundaryRules).toContain(
        "web-api-go-may-not-execute-strategy-code",
      )
      expect(provider?.migrationNotes.length).toBeGreaterThan(0)
    }
    const expectedWasmProviderPosture =
      String(STRATEGY_RUNTIME_ABI_VERSION) === "strategy-runtime-abi-v1.17"
        ? "wasi-preview1-stdin-canonical-request-stdout-raw-canonical-payload"
        : "wasi-preview1-stdin-stdout-json"
    expect(getStrategyLanguageProviderRecord("rust")?.abiPosture).toBe(
      expectedWasmProviderPosture,
    )
    expect(getStrategyLanguageProviderRecord("zig")?.abiPosture).toBe(
      expectedWasmProviderPosture,
    )
    expect(
      validateStrategyLanguageProviderRuntimeCompatibility(
        defaultRuntimeMetadata("typescript"),
      ),
    ).toEqual([])
    expect(
      validateStrategyLanguageProviderRuntimeCompatibility({
        ...defaultRuntimeMetadata("typescript"),
        adapter: {
          id: "runtime-python-subprocess-experimental",
          version: "0.1.0-experimental",
        },
      }).sort(),
    ).toEqual(
      ["provider-adapter-mismatch", "provider-runtime-target-mismatch"].sort(),
    )
  })

  it("v1.17 runtime broker registry uses exact metadata without granting counted eligibility", () => {
    const jsRuntime = defaultRuntimeMetadata()
    const pythonRuntime = {
      abiVersion: STRATEGY_RUNTIME_ABI_VERSION,
      language: { id: "python", version: "3.9" },
      adapter: {
        id: "runtime-python-subprocess-experimental",
        version: "0.1.0-experimental",
      },
      package: { mode: "none", entrypoint: "module" },
      requiredCapabilities: [],
      limits:
        STRATEGY_RUNTIME_ADAPTER_REGISTRY.find(
          (adapter) => adapter.id === "runtime-python-subprocess-experimental",
        )?.limits ?? jsRuntime.limits,
    }

    expect(RUNTIME_BROKER_REGISTRY_VERSION).toBe(
      "runtime-broker-registry-v1.17",
    )
    expect(RUNTIME_BROKER_REGISTRY).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          languageId: "typescript",
          runtimeTarget: "runtime-js",
          countedResultsAllowed: false,
        }),
        expect.objectContaining({
          languageId: "python",
          runtimeTarget: "runtime-python",
          adapterId: "runtime-python-subprocess-experimental",
          enabledForNormalPlay: true,
          countedResultsAllowed: false,
        }),
        expect.objectContaining({
          languageId: "rust",
          runtimeTarget: "runtime-wasm-wasi",
          adapterId: "runtime-wasm-wasi-wasmtime-preview1",
          enabledForNormalPlay: true,
          countedResultsAllowed: false,
        }),
      ]),
    )
    expect(validateRuntimeBrokerRegistryMatch(pythonRuntime)).toHaveLength(0)
    expect(
      validateRuntimeBrokerRegistryMatch({
        ...pythonRuntime,
        adapter: { ...pythonRuntime.adapter, version: "drifted" },
      }).map((issue) => issue.code),
    ).toContain("INCOMPATIBLE_ADAPTER")
  })

  it("WASM/WASI Rust metadata remains artifact-backed but evidence-quarantined", () => {
    const wasmLimits =
      STRATEGY_RUNTIME_ADAPTER_REGISTRY.find(
        (adapter) => adapter.id === "runtime-wasm-wasi-wasmtime-preview1",
      )?.limits ?? defaultRuntimeMetadata().limits
    const rustRuntime = {
      abiVersion: STRATEGY_RUNTIME_ABI_VERSION,
      language: { id: "rust", version: "1.95.0-wasm32-wasip1" },
      adapter: {
        id: "runtime-wasm-wasi-wasmtime-preview1",
        version: "0.1.0-alpha",
      },
      package: { mode: "none", entrypoint: "_start" },
      requiredCapabilities: [],
      limits: wasmLimits,
    }

    expect(validateRuntimeBrokerRegistryMatch(rustRuntime)).toHaveLength(0)
    expect(
      evaluateStrategyRuntimeCountedEligibility(rustRuntime),
    ).toMatchObject({
      ok: false,
    })
    expect(describeStrategyRuntimeProductSemantics(rustRuntime)).toMatchObject({
      languageLabel: "Rust",
      adapterLabel: "WASM/WASI Wasmtime Preview 1",
      countedPlayEligible: false,
      countedPlayLabel: "Not counted",
      examplesReference: "examples/rust-wasi-strategy",
    })
  })

  it("runtime policy validation exposes Phase 54 stable issue codes", () => {
    expect(STRATEGY_RUNTIME_PRODUCT_VALIDATION_CODES).toEqual([
      "UNSUPPORTED_LANGUAGE",
      "UNSUPPORTED_PACKAGE_METADATA",
      "INCOMPATIBLE_ADAPTER",
      "ABI_MISMATCH",
      "SOURCE_TOO_LARGE",
      "MEMORY_LIMIT_EXCEEDED",
      "TIMEOUT",
      "FORBIDDEN_CAPABILITY",
      "NON_COUNTED_RUNTIME",
    ])

    const declaredPackageRuntime = {
      ...defaultRuntimeMetadata(),
      package: {
        mode: "declared",
        entrypoint: "default",
        manifestHash: "manifest-hash",
      },
    }
    const issues = validateStrategyRuntimeMetadataPolicy(declaredPackageRuntime)

    expect(issues.map((issue) => issue.code)).toContain(
      "UNSUPPORTED_PACKAGE_METADATA",
    )
  })

  it("SoldierInactivityExplanationCauseSchema accepts every required cause", () => {
    expect(
      SOLDIER_INACTIVITY_EXPLANATION_CAUSES.map((cause) =>
        SoldierInactivityExplanationCauseSchema.parse(cause),
      ),
    ).toEqual([
      "not_selected",
      "invalid_action",
      "blocked_movement",
      "timeout",
      "thrown_exception",
      "stone",
      "fallen",
      "match_ended",
    ])
  })

  it("SoldierInactivityExplanationDtoSchema requires core explanation fields", () => {
    const explanation = {
      soldierId: "bottom-1",
      playerId: "bottom",
      sequence: 7,
      cause: "blocked_movement",
      label: "Move was blocked",
      remediation: "Choose a path that is not occupied or blocked.",
    }

    expect(SoldierInactivityExplanationDtoSchema.parse(explanation)).toEqual(
      explanation,
    )

    for (const field of [
      "soldierId",
      "sequence",
      "cause",
      "label",
      "remediation",
    ] as const) {
      const withoutField = { ...explanation }
      delete withoutField[field]

      expect(
        SoldierInactivityExplanationDtoSchema.safeParse(withoutField).success,
      ).toBe(false)
    }
  })

  it("SoldierInactivityExplanationDtoSchema rejects empty copy and non-JSON details", () => {
    const explanation = {
      soldierId: "bottom-1",
      sequence: 7,
      cause: "invalid_action",
      label: "Invalid action",
      remediation: "Return a valid Action for the active Soldier.",
      details: { reason: "IMMEDIATE_REVERSAL" },
    }

    expect(SoldierInactivityExplanationDtoSchema.parse(explanation)).toEqual(
      explanation,
    )
    expect(
      SoldierInactivityExplanationDtoSchema.safeParse({
        ...explanation,
        label: "",
      }).success,
    ).toBe(false)
    expect(
      SoldierInactivityExplanationDtoSchema.safeParse({
        ...explanation,
        remediation: "",
      }).success,
    ).toBe(false)
    expect(
      SoldierInactivityExplanationDtoSchema.safeParse({
        ...explanation,
        details: { callback: () => "not-json" },
      }).success,
    ).toBe(false)
  })

  it("StrategyRevisionValidationIssueSchema accepts optional guidance fields", () => {
    const issue = {
      code: "MISSING_DEFAULT_EXPORT",
      severity: "error",
      message: "Strategy source must contain export default",
      constraint: "Strategy API requires an export default Strategy object.",
      remediation:
        "Add export default with selectActivations and soldierBrain.",
      reference: "samples/minimal-strategy",
    }

    expect(StrategyRevisionValidationIssueSchema.parse(issue)).toEqual(issue)
  })

  it("StrategyRevisionValidationIssueSchema rejects empty guidance fields", () => {
    const baseIssue = {
      code: "MISSING_DEFAULT_EXPORT",
      severity: "error",
      message: "Strategy source must contain export default",
    }

    expect(
      StrategyRevisionValidationIssueSchema.safeParse({
        ...baseIssue,
        constraint: "",
        remediation: "Add export default.",
      }).success,
    ).toBe(false)
    expect(
      StrategyRevisionValidationIssueSchema.safeParse({
        ...baseIssue,
        constraint: "Strategy API requires export default.",
        remediation: "",
      }).success,
    ).toBe(false)
  })

  it("StrategyRevisionValidationIssueSchema keeps legacy issues valid", () => {
    const issue = {
      code: "MISSING_DEFAULT_EXPORT",
      severity: "error",
      message: "Strategy source must contain export default",
    }

    expect(StrategyRevisionValidationIssueSchema.parse(issue)).toEqual(issue)
  })

  it("ChronicleSchema rejects infrastructure labels in public runtime violation payloads", () => {
    const baseEvent = {
      type: "RUNTIME_VIOLATION",
      sequence: 0,
      context: { phaseNumber: 1 },
      privacy: "public",
      payload: { type: "SYSTEM_FAILURE", playerId: "bottom" },
    }

    expect(
      ChronicleSchema.safeParse({
        schemaVersion: "chronicle-v1",
        reproducibility: {
          matchId: "match-runtime-failure",
          seed: "seed-1",
          arenaVariantId: "arena-standard",
          arenaVariantVersion: "arena-v1",
          strategyRevisionIds: ["strategy-bottom-v1", "strategy-top-v1"],
          versions: COMPATIBILITY_VERSIONS,
        },
        events: [baseEvent],
        snapshots: [],
      }).success,
    ).toBe(false)
  })

  it("at least one invalid fixture fails schema validation", () => {
    expect(
      ActionSchema.safeParse(fixtures.invalid.invalidDirection).success,
    ).toBe(false)
    expect(
      SoldierSchema.safeParse(fixtures.invalid.illegalSoldierStatus).success,
    ).toBe(false)
  })

  it("ChronicleSchema accepts a minimal replay artifact with private owner data", () => {
    const board = {
      bounds: { minX: 0, maxX: 11, minY: 0, maxY: 11 },
      soldiers: [
        {
          id: "bottom-1",
          ownerPlayerId: "bottom",
          status: "ACTIVE",
          position: { x: 5, y: 10 },
          facing: "UP",
          lastSuccessfulMoveDirection: null,
        },
        {
          id: "top-1",
          ownerPlayerId: "top",
          status: "FALLEN",
          position: null,
          facing: null,
          lastSuccessfulMoveDirection: null,
        },
      ],
      terrainStones: [],
    }

    const chronicle = {
      schemaVersion: "chronicle-v1",
      reproducibility: {
        matchId: "match-1",
        seed: "seed-1",
        arenaVariantId: "arena-standard",
        arenaVariantVersion: "arena-v1",
        strategyRevisionIds: ["strategy-bottom-v1", "strategy-top-v1"],
        versions: COMPATIBILITY_VERSIONS,
      },
      events: [
        {
          type: "MATCH_STARTED",
          sequence: 0,
          context: { phaseNumber: 1 },
          privacy: "public",
          payload: { matchId: "match-1" },
        },
        {
          type: "ROUND_STARTED",
          sequence: 1,
          context: { phaseNumber: 1, roundNumber: 1 },
          privacy: "public",
          payload: { roundNumber: 1 },
        },
        {
          type: "ACTIVATION_STARTED",
          sequence: 2,
          context: {
            phaseNumber: 1,
            roundNumber: 1,
            activationId: "activation-1",
            activationIndex: 0,
            actingPlayerId: "bottom",
            soldierId: "bottom-1",
          },
          privacy: "public",
          payload: { soldierId: "bottom-1" },
        },
        {
          type: "AWARENESS_GRID_OBSERVED",
          sequence: 3,
          context: {
            phaseNumber: 1,
            roundNumber: 1,
            activationId: "activation-1",
            activationIndex: 0,
            cycleIndex: 0,
            actingPlayerId: "bottom",
            soldierId: "bottom-1",
          },
          privacy: "owner",
          payload: { soldierId: "bottom-1", cycleIndex: 0 },
          privateRef: "bottom.awareness.3",
        },
        {
          type: "MATCH_ENDED",
          sequence: 4,
          context: { phaseNumber: 1 },
          privacy: "public",
          payload: { type: "WIN", winnerPlayerId: "bottom" },
        },
      ],
      snapshots: [
        {
          kind: "MATCH_START",
          sequence: 0,
          context: { phaseNumber: 1 },
          board,
        },
        {
          kind: "TERMINAL",
          sequence: 4,
          context: { phaseNumber: 1 },
          board,
          outcome: { type: "WIN", winnerPlayerId: "bottom" },
        },
      ],
      private: {
        byPlayerId: {
          bottom: {
            awareness: {
              "bottom.awareness.3": {
                soldierId: "bottom-1",
                cycleIndex: 0,
                grid: "owner-only-grid",
              },
            },
          },
        },
      },
      integrity: {
        algorithm: "sha256",
        normalizedContentHash: "hash-fixture",
      },
    }

    expect(ChronicleSchema.parse(chronicle)).toEqual(chronicle)
  })

  it("StrategyRevisionSchema accepts a valid runtime-js revision artifact", () => {
    const source =
      "export default { selectActivations() {}, soldierBrain() {} }"
    const revision = {
      id: "strategy-revision:abc123",
      strategyId: "strategy-1",
      source,
      sourceHash: "abc123",
      sourceBytes: new TextEncoder().encode(source).length,
      runtime: defaultRuntimeMetadata(),
      engineCompatibility: {
        spec: COMPATIBILITY_VERSIONS.spec,
        engine: COMPATIBILITY_VERSIONS.engine,
      },
      validation: {
        valid: true,
        errors: [],
        warnings: [],
        sourceBytes: new TextEncoder().encode(source).length,
        forbiddenPatterns: [],
        sourceHash: "abc123",
        runtimeVersion: COMPATIBILITY_VERSIONS.runtimeJs,
        engineCompatibility: {
          spec: COMPATIBILITY_VERSIONS.spec,
          engine: COMPATIBILITY_VERSIONS.engine,
        },
      },
      metadata: {
        createdBy: "user:local",
        label: "Opening test",
        notes: "Workshop note",
        tags: ["fixture"],
      },
    }

    expect(StrategyRevisionSchema.parse(revision)).toEqual(revision)
  })

  it("StrategyRevisionSchema requires immutable compiled artifacts for WASM/WASI", () => {
    const source = "fn main() {}"
    const sourceHash = "sha256:rust-source"
    const runtime = {
      abiVersion: STRATEGY_RUNTIME_ABI_VERSION,
      language: { id: "rust", version: "1.95.0-wasm32-wasip1" },
      adapter: {
        id: "runtime-wasm-wasi-wasmtime-preview1",
        version: "0.1.0-alpha",
      },
      package: { mode: "none", entrypoint: "_start" },
      requiredCapabilities: [],
      limits:
        STRATEGY_RUNTIME_ADAPTER_REGISTRY.find(
          (adapter) => adapter.id === "runtime-wasm-wasi-wasmtime-preview1",
        )?.limits ?? defaultRuntimeMetadata().limits,
    }
    const revision = {
      id: "strategy-revision:rust-wasi",
      source,
      sourceHash,
      sourceBytes: new TextEncoder().encode(source).length,
      runtime,
      engineCompatibility: {
        spec: COMPATIBILITY_VERSIONS.spec,
        engine: COMPATIBILITY_VERSIONS.engine,
      },
      validation: {
        valid: true,
        errors: [],
        warnings: [],
        sourceBytes: new TextEncoder().encode(source).length,
        forbiddenPatterns: [],
        sourceHash,
        runtimeVersion: "0.1.0-alpha",
        engineCompatibility: {
          spec: COMPATIBILITY_VERSIONS.spec,
          engine: COMPATIBILITY_VERSIONS.engine,
        },
      },
      metadata: {},
    }

    expect(StrategyRevisionSchema.safeParse(revision).success).toBe(false)
    expect(
      StrategyRevisionSchema.parse({
        ...revision,
        metadata: {
          compiledArtifact: {
            format: "wasm",
            hash: "sha256:artifact",
            bytes: 128,
            bytesBase64: "AGFzbQ==",
            sourceHash,
            wasiProfile: "preview1",
            targetTriple: "wasm32-wasip1",
            abiEnvelope: "stdin-stdout-json",
            abiVersion: STRATEGY_RUNTIME_ABI_VERSION,
            validationStatus: "valid",
            createdAt: "1970-01-01T00:00:00.000Z",
            toolchain: {
              language: "rust",
              compiler: "rustc",
              compilerVersion: "rustc fixture",
              targetTriple: "wasm32-wasip1",
              commandSummary:
                "rustc --target wasm32-wasip1 -O strategy.rs -o strategy.wasm",
            },
            publicEvidence: {
              label: "Rust WASM/WASI counted provider artifact",
              nonCounted: false,
              sandboxClaim: "candidate-readiness-only",
            },
          },
        },
      }).metadata.compiledArtifact?.hash,
    ).toBe("sha256:artifact")
  })

  it("StrategyArtifactSchema accepts built-in forkable artifacts with generic and legacy lineage", () => {
    const source =
      "export default { selectActivations() {}, soldierBrain() {} }"
    const runtime = defaultRuntimeMetadata()
    const sourceHash = "sha256:starter-artifact"
    const compatibilityKey = JSON.stringify(
      runtimeCompatibilityKey({
        runtime,
        sourceHash,
        specVersion: COMPATIBILITY_VERSIONS.spec,
        engineVersion: COMPATIBILITY_VERSIONS.engine,
      }),
    )
    const artifact = {
      id: "strategy-artifact:starter:centerline-bully",
      kind: "starter",
      sourceVisibility: "built-in-forkable",
      forkEligibility: { forkable: true },
      source: {
        text: source,
        hash: sourceHash,
        bytes: new TextEncoder().encode(source).length,
        format: "python",
        entrypoint: "default",
      },
      runtime,
      engineCompatibility: {
        spec: COMPATIBILITY_VERSIONS.spec,
        engine: COMPATIBILITY_VERSIONS.engine,
      },
      validation: {
        valid: true,
        errors: [],
        warnings: [],
        sourceBytes: new TextEncoder().encode(source).length,
        forbiddenPatterns: [],
        sourceHash,
        runtimeVersion: COMPATIBILITY_VERSIONS.runtimeJs,
        engineCompatibility: {
          spec: COMPATIBILITY_VERSIONS.spec,
          engine: COMPATIBILITY_VERSIONS.engine,
        },
      },
      publicMetadata: {
        name: "Centerline Bully",
        description: "Starter Strategy",
        tags: ["Starter"],
        version: "v1.4",
      },
      lineage: {
        starterLineage: {
          starterId: "starter:centerline-bully",
          starterName: "Centerline Bully",
          starterVersion: "v1.4",
          sourceHash,
        },
      },
      immutableEligibility: {
        lockedAt: "2026-05-23T00:00:00.000Z",
        sourceHash,
        validationStatus: "valid",
        countedRuntimeEligible: true,
        runtimeCompatibility: compatibilityKey,
        engineCompatibility: {
          spec: COMPATIBILITY_VERSIONS.spec,
          engine: COMPATIBILITY_VERSIONS.engine,
        },
      },
      behaviorCompatibility: {
        compatibilityKey,
        behaviorSignificantFields: [
          "sourceHash",
          "runtime",
          "engineCompatibility",
        ],
      },
    }

    expect(StrategyArtifactSchema.parse(artifact)).toEqual(artifact)
  })

  it("StrategyArtifactSchema rejects forkable artifacts with broken source invariants", () => {
    const source =
      "export default { selectActivations() {}, soldierBrain() {} }"
    const sourceBytes = new TextEncoder().encode(source).length
    const sourceHash = "sha256:starter-artifact"
    const baseArtifact = {
      id: "strategy-artifact:starter:centerline-bully",
      kind: "starter",
      sourceVisibility: "built-in-forkable",
      forkEligibility: { forkable: true },
      source: {
        text: source,
        hash: sourceHash,
        bytes: sourceBytes,
        format: "typescript",
        entrypoint: "default",
      },
      runtime: defaultRuntimeMetadata(),
      engineCompatibility: {
        spec: COMPATIBILITY_VERSIONS.spec,
        engine: COMPATIBILITY_VERSIONS.engine,
      },
      validation: {
        valid: true,
        errors: [],
        warnings: [],
        sourceBytes,
        forbiddenPatterns: [],
        sourceHash,
        runtimeVersion: COMPATIBILITY_VERSIONS.runtimeJs,
        engineCompatibility: {
          spec: COMPATIBILITY_VERSIONS.spec,
          engine: COMPATIBILITY_VERSIONS.engine,
        },
      },
      publicMetadata: { name: "Centerline Bully" },
      lineage: {},
      behaviorCompatibility: {
        compatibilityKey: "key",
        behaviorSignificantFields: ["sourceHash"],
      },
    }

    expect(
      StrategyArtifactSchema.safeParse({
        ...baseArtifact,
        source: { ...baseArtifact.source, text: undefined },
      }).success,
    ).toBe(false)
    expect(
      StrategyArtifactSchema.safeParse({
        ...baseArtifact,
        source: { ...baseArtifact.source, bytes: sourceBytes + 1 },
      }).success,
    ).toBe(false)
    expect(
      StrategyArtifactSchema.safeParse({
        ...baseArtifact,
        validation: {
          ...baseArtifact.validation,
          sourceHash: "sha256:different",
        },
      }).success,
    ).toBe(false)
  })

  it("StrategyArtifactPublicSummarySchema is source-safe by construction", () => {
    const summary = {
      id: "strategy-artifact:template:cautious",
      kind: "template",
      sourceVisibility: "public-summary-only",
      forkEligibility: {
        forkable: false,
        reason: "summary-only",
      },
      sourceHash: "sha256:template",
      sourceBytes: 256,
      sourceFormat: "typescript",
      runtime: {
        ...defaultRuntimeMetadata(),
        limits: undefined,
      },
      engineCompatibility: {
        spec: COMPATIBILITY_VERSIONS.spec,
        engine: COMPATIBILITY_VERSIONS.engine,
      },
      validationStatus: "valid",
      publicMetadata: { label: "Cautious" },
      lineage: {},
    }
    const { limits: _limits, ...runtime } = defaultRuntimeMetadata()

    expect(
      StrategyArtifactPublicSummarySchema.parse({ ...summary, runtime }),
    ).not.toHaveProperty("source")
    expect(
      StrategyArtifactPublicSummarySchema.safeParse({
        ...summary,
        runtime,
        source: "private",
      }).success,
    ).toBe(false)
    expect(
      StrategyArtifactSchema.safeParse({
        id: "strategy-artifact:account:private",
        kind: "account-revision",
        sourceVisibility: "built-in-forkable",
        forkEligibility: { forkable: true },
        source: {
          text: "export default {}",
          hash: "sha256:private",
          bytes: 17,
          format: "typescript",
          entrypoint: "default",
        },
        runtime: defaultRuntimeMetadata(),
        engineCompatibility: {
          spec: COMPATIBILITY_VERSIONS.spec,
          engine: COMPATIBILITY_VERSIONS.engine,
        },
        validation: {
          valid: true,
          errors: [],
          warnings: [],
          sourceBytes: 17,
          forbiddenPatterns: [],
          sourceHash: "sha256:private",
          runtimeVersion: COMPATIBILITY_VERSIONS.runtimeJs,
          engineCompatibility: {
            spec: COMPATIBILITY_VERSIONS.spec,
            engine: COMPATIBILITY_VERSIONS.engine,
          },
        },
        publicMetadata: {},
        lineage: {},
        behaviorCompatibility: {
          compatibilityKey: "key",
          behaviorSignificantFields: ["sourceHash"],
        },
      }).success,
    ).toBe(false)
  })

  it("StrategyRevisionSchema rejects oversized source", () => {
    const source = "x".repeat(STRATEGY_SOURCE_BYTES + 1)

    expect(
      StrategyRevisionSchema.safeParse({
        id: "strategy-revision:oversized",
        source,
        sourceHash: "oversized",
        sourceBytes: STRATEGY_SOURCE_BYTES + 1,
        runtime: defaultRuntimeMetadata(),
        engineCompatibility: {
          spec: COMPATIBILITY_VERSIONS.spec,
          engine: COMPATIBILITY_VERSIONS.engine,
        },
        validation: {
          valid: true,
          errors: [],
          warnings: [],
          sourceBytes: STRATEGY_SOURCE_BYTES + 1,
          forbiddenPatterns: [],
          sourceHash: "oversized",
          runtimeVersion: COMPATIBILITY_VERSIONS.runtimeJs,
          engineCompatibility: {
            spec: COMPATIBILITY_VERSIONS.spec,
            engine: COMPATIBILITY_VERSIONS.engine,
          },
        },
        metadata: {},
      }).success,
    ).toBe(false)
  })

  it("StrategyRevisionValidationReportSchema accepts oversized-source reports", () => {
    const report = {
      valid: false,
      errors: [
        {
          code: "SOURCE_TOO_LARGE",
          severity: "error",
          message: "Strategy source exceeds 65536 bytes",
          constraint: "Strategy source must stay within the source byte limit.",
          remediation:
            "Remove unused helper code or comments before validating again.",
        },
      ],
      warnings: [],
      sourceBytes: STRATEGY_SOURCE_BYTES + 1,
      forbiddenPatterns: [],
      sourceHash: "oversized",
      runtimeVersion: COMPATIBILITY_VERSIONS.runtimeJs,
      engineCompatibility: {
        spec: COMPATIBILITY_VERSIONS.spec,
        engine: COMPATIBILITY_VERSIONS.engine,
      },
    }

    expect(StrategyRevisionValidationReportSchema.parse(report)).toEqual(report)
  })

  it("StrategyRevisionSchema rejects reports where valid: true has errors", () => {
    const source =
      "export default { selectActivations() {}, soldierBrain() {} }"

    expect(
      StrategyRevisionSchema.safeParse({
        id: "strategy-revision:invalid-report",
        source,
        sourceHash: "invalid-report",
        sourceBytes: new TextEncoder().encode(source).length,
        runtime: defaultRuntimeMetadata(),
        engineCompatibility: {
          spec: COMPATIBILITY_VERSIONS.spec,
          engine: COMPATIBILITY_VERSIONS.engine,
        },
        validation: {
          valid: true,
          errors: [
            {
              code: "MISSING_DEFAULT_EXPORT",
              severity: "error",
              message: "Missing export default",
            },
          ],
          warnings: [],
          sourceBytes: new TextEncoder().encode(source).length,
          forbiddenPatterns: [],
          sourceHash: "invalid-report",
          runtimeVersion: COMPATIBILITY_VERSIONS.runtimeJs,
          engineCompatibility: {
            spec: COMPATIBILITY_VERSIONS.spec,
            engine: COMPATIBILITY_VERSIONS.engine,
          },
        },
        metadata: {},
      }).success,
    ).toBe(false)
  })

  it("defines exhibition presets with public leak-safe result contracts", () => {
    expect(COMPETITION_PRESET_IDS).toEqual([
      "smoke-exhibition-v1",
      "standard-exhibition-v1",
    ])
    expect(getCompetitionPreset("smoke-exhibition-v1")).toMatchObject({
      entrantCount: { min: 2, max: 8 },
      mirroredPairwise: true,
      visibility: "public",
      scoringPolicy: {
        winPoints: 3,
        drawPoints: 1,
        lossPoints: 0,
        strategyFailurePenaltyPoints: -1,
      },
    })
    expect(() =>
      assertPublicMatchSetResultLeakSafe({
        matchSetId: "match-set:public",
        sourceHash: "public-hash",
      }),
    ).not.toThrow()
    expect(() =>
      assertPublicMatchSetResultLeakSafe({
        entrants: [{ source: "private strategy code" }],
      }),
    ).toThrow(/private field/)
  })

  it("defines owner-safe analytics summaries with stable evidence bands", () => {
    expect(
      deriveAnalyticsEvidenceBand({
        counted: true,
        completedCount: 8,
        replayBackedCount: 8,
        totalCount: 8,
        systemFailureCount: 0,
        degraded: false,
        strongEvidenceThreshold: 4,
      }),
    ).toBe("strong")
    expect(
      deriveAnalyticsEvidenceBand({
        counted: true,
        completedCount: 1,
        replayBackedCount: 1,
        totalCount: 1,
        systemFailureCount: 0,
        degraded: false,
        strongEvidenceThreshold: 4,
      }),
    ).toBe("thin")
    expect(
      deriveAnalyticsEvidenceBand({
        counted: true,
        completedCount: 8,
        replayBackedCount: 8,
        totalCount: 8,
        systemFailureCount: 1,
        degraded: false,
        strongEvidenceThreshold: 4,
      }),
    ).toBe("system_failed")

    const summary = {
      summarySchemaVersion: ANALYTICS_SUMMARY_SCHEMA_VERSION,
      profileId: "analytics-profile:demo",
      runId: "analytics-run:demo:2",
      ownerUserId: "user:local",
      lifecycleStatus: "complete",
      compatibility: {
        hash: "compat-hash",
        equivalent: true,
        mismatches: [],
        key: {
          profileSchemaVersion: ANALYTICS_PROFILE_SCHEMA_VERSION,
          candidateRevisionIds: ["revision:sentinel"],
          opponentRevisionIds: ["revision:opponent"],
          presetId: "standard-v1",
          seeds: ["seed:001"],
          mirrorSides: true,
          scoringPolicyVersion: "matchset-scoring-v1",
          ruleVersion: "rules-v1.6",
          chronicleVersion: "chronicle-v1.4",
          runtimeAdapter: "runtime-js",
          runtimeVersion: "runtime-js-v1",
          matrixOrder: ["revision:sentinel|revision:opponent|seed:001"],
        },
      },
      totals: {
        wins: 1,
        losses: 0,
        draws: 0,
        points: 3,
        matchups: 1,
        completedMatches: 1,
        failedMatches: 0,
      },
      matchupRecords: [
        {
          candidate: {
            revisionId: "revision:sentinel",
            label: "Sentinel",
            sourceHash: "hash-sentinel",
            tags: ["Local"],
          },
          opponent: {
            opponentId: "starter:centerline-bully",
            revisionId: "revision:opponent",
            label: "Centerline Bully",
            sourceHash: "hash-opponent",
            tags: ["Starter"],
            tier: "starter",
            archetypeTags: ["pressure"],
          },
          matchSetId: "match-set:analytics:demo",
          matchIds: ["match:demo"],
          wins: 1,
          losses: 0,
          draws: 0,
          points: 3,
          failureCount: 0,
          sideBias: "balanced",
          evidence: {
            band: "strong",
            counted: true,
            completedCount: 1,
            replayBackedCount: 1,
            totalCount: 1,
            failureCount: 0,
            systemFailureCount: 0,
            notes: ["Replay-backed deterministic summary."],
          },
          replayReferences: [
            {
              matchId: "match:demo",
              momentType: "DECISIVE_PUSH",
              sequence: 12,
              label: "Decisive push",
              side: "bottom",
              fallbackState: "available",
              href: "/matches/match%3Ademo/replay?moment=DECISIVE_PUSH&sequence=12",
            },
          ],
        },
      ],
      provenance: {
        matchSetIds: ["match-set:analytics:demo"],
        generatedAt: "2026-05-22T00:00:00.000Z",
        runSchemaVersion: ANALYTICS_RUN_SCHEMA_VERSION,
      },
      privacy: {
        ownerSafe: true,
        publicFieldsExcluded: [
          "strategy code",
          "private strategy state",
          "private soldier state",
          "activation payloads",
        ],
      },
    } satisfies AnalyticsGauntletRunSummary

    expect(AnalyticsGauntletRunSummarySchema.parse(summary)).toEqual(summary)
    expect(() => assertAnalyticsPublicSummaryLeakSafe(summary)).not.toThrow()
    expect(() =>
      assertAnalyticsPublicSummaryLeakSafe({
        matchupRecords: [{ ownerDebug: "private" }],
      }),
    ).toThrow(/private field/)
    expect(() =>
      assertAnalyticsPublicSummaryLeakSafe({
        matchupRecords: [{ Strategy_Memory: "private" }],
      }),
    ).toThrow(/private field/)
    expect(
      AnalyticsGauntletRunSummarySchema.safeParse({
        ...summary,
        metadata: { objective_payload: "private" },
      }).success,
    ).toBe(false)
  })

  it("RuntimeExecutionServiceRequestSchema accepts complete v1.16 Match execution inputs", () => {
    const registered = CURRENT_CANONICAL_COMPATIBILITY_TUPLE_RECORD
    const source =
      "export default { selectActivations() {}, soldierBrain() {} }"
    const sourceBytes = new TextEncoder().encode(source).length
    const revision = (id: string) => ({
      id,
      source,
      sourceHash: `hash:${id}`,
      sourceBytes,
      runtime: defaultRuntimeMetadata(),
      engineCompatibility: {
        spec: COMPATIBILITY_VERSIONS.spec,
        engine: COMPATIBILITY_VERSIONS.engine,
      },
      validation: {
        valid: true,
        errors: [],
        warnings: [],
        sourceBytes,
        forbiddenPatterns: [],
        sourceHash: `hash:${id}`,
        runtimeVersion: COMPATIBILITY_VERSIONS.runtimeJs,
        engineCompatibility: {
          spec: COMPATIBILITY_VERSIONS.spec,
          engine: COMPATIBILITY_VERSIONS.engine,
        },
      },
      metadata: {},
    })
    const evidenceEntrant = (side: "bottom" | "top") => ({
      entrantKey: `entrant:${side}`,
      strategyRevisionId: `strategy-revision:${side}`,
      laneIdentityHash: `sha256:${side === "bottom" ? "a" : "b"}`.padEnd(
        71,
        side === "bottom" ? "a" : "b",
      ),
      effectiveStatus: "exhibition_only" as const,
      schedulingDecisionId: `scheduling-decision:${side}`,
      schedulingDecisionHash: `sha256:${"f".repeat(64)}`,
      schedulingDecision: {
        status: "exhibition_only" as const,
        reasonCode: "CONFORMANCE_MISSING" as const,
        evaluatedAt: "2026-07-12T00:00:00.000Z",
        freshUntil: "2026-07-14T00:00:00.000Z",
        registryGeneration: "1",
      },
      containmentCertificateId: `containment:${side}`,
      containmentCertificateHash: `sha256:${"c".repeat(64)}`,
    })
    const request = {
      contractVersion: RUNTIME_EXECUTION_SERVICE_VERSION,
      kind: "executeMatch",
      requestId: "runtime-request:spec",
      match: bindSelectedRuntimeMatchAuthority(
        {
          matchId: "match:runtime-service-spec",
          seed: "seed:runtime-service-spec",
          arenaVariant: fixtures.valid.standardArenaVariant,
          bottomPlayerId: "player:bottom",
          topPlayerId: "player:top",
          bottomStrategyRevisionId: "strategy-revision:bottom",
          topStrategyRevisionId: "strategy-revision:top",
          maxPhases: 2,
        },
        "entrant:bottom",
        "entrant:top",
      ),
      strategies: {
        bottom: revision("strategy-revision:bottom"),
        top: revision("strategy-revision:top"),
      },
      limits: defaultRuntimeMetadata().limits,
      evidenceSnapshot: {
        compatibility: {
          tupleId: registered.tupleId,
          tuple: { ...registered.tuple },
        },
        authorityBundleHash: `sha256:${"e".repeat(64)}`,
        registryGeneration: "1",
        publication: {
          publicationId: "publication:runtime-service-spec",
          installReceiptId: "install-receipt:runtime-service-spec",
          payloadSha256: `sha256:${"e".repeat(64)}`,
          envelopeSha256: `sha256:${"d".repeat(64)}`,
          sourceManifestHash: `sha256:${"9".repeat(64)}`,
        },
        entrants: {
          bottom: evidenceEntrant("bottom"),
          top: evidenceEntrant("top"),
        },
      },
    }

    expect(RuntimeExecutionServiceRequestSchema.parse(request)).toEqual(request)
    const instantVectors = JSON.parse(
      readFileSync(
        new URL("./fixtures/canonical-instant-vectors.json", import.meta.url),
        "utf8",
      ),
    ) as Array<{ name: string; value: string; valid: boolean }>
    for (const vector of instantVectors) {
      expect(
        RuntimeExecutionServiceRequestSchema.safeParse({
          ...request,
          evidenceSnapshot: {
            ...request.evidenceSnapshot,
            entrants: {
              ...request.evidenceSnapshot.entrants,
              bottom: {
                ...request.evidenceSnapshot.entrants.bottom,
                schedulingDecision: {
                  ...request.evidenceSnapshot.entrants.bottom
                    .schedulingDecision,
                  evaluatedAt: vector.value,
                  freshUntil: vector.value,
                },
              },
            },
          },
        }).success,
        vector.name,
      ).toBe(vector.valid)
    }
    expect(
      RuntimeExecutionServiceRequestSchema.safeParse({
        ...request,
        evidenceSnapshot: {
          ...request.evidenceSnapshot,
          entrants: {
            ...request.evidenceSnapshot.entrants,
            bottom: {
              ...request.evidenceSnapshot.entrants.bottom,
              schedulingDecision: {
                ...request.evidenceSnapshot.entrants.bottom.schedulingDecision,
                evaluatedAt: "2026-07-12T00:00:00.001Z",
                freshUntil: "2026-07-12T00:00:00.000Z",
              },
            },
          },
        },
      }).success,
    ).toBe(false)
    expect(
      RuntimeExecutionServiceRequestSchema.safeParse({
        ...request,
        match: {
          ...request.match,
          topStrategyRevisionId: request.match.bottomStrategyRevisionId,
        },
        strategies: {
          ...request.strategies,
          top: request.strategies.bottom,
        },
      }).success,
    ).toBe(false)
    expect(
      RuntimeExecutionServiceRequestSchema.safeParse({
        ...request,
        strategies: {
          ...request.strategies,
          bottom: { ...request.strategies.bottom, sourceBytes: 1 },
        },
      }).success,
    ).toBe(false)
    expect(
      RuntimeExecutionServiceRequestSchema.safeParse({
        ...request,
        limits: {
          ...request.limits,
          timeoutMs: request.limits.timeoutMs + 1_000_000,
        },
      }).success,
    ).toBe(false)
  })

  it("RuntimeExecutionServiceRequestSchema atomically validates execution evidence identity", () => {
    const registered = CURRENT_CANONICAL_COMPATIBILITY_TUPLE_RECORD
    const source =
      "export default { selectActivations() {}, soldierBrain() {} }"
    const sourceBytes = new TextEncoder().encode(source).length
    const revision = (id: string) => ({
      id,
      source,
      sourceHash: `hash:${id}`,
      sourceBytes,
      runtime: defaultRuntimeMetadata(),
      engineCompatibility: {
        spec: COMPATIBILITY_VERSIONS.spec,
        engine: COMPATIBILITY_VERSIONS.engine,
      },
      validation: {
        valid: true,
        errors: [],
        warnings: [],
        sourceBytes,
        forbiddenPatterns: [],
        sourceHash: `hash:${id}`,
        runtimeVersion: COMPATIBILITY_VERSIONS.runtimeJs,
        engineCompatibility: {
          spec: COMPATIBILITY_VERSIONS.spec,
          engine: COMPATIBILITY_VERSIONS.engine,
        },
      },
      metadata: {},
    })
    const entrant = (side: "bottom" | "top", languageId: string) => ({
      entrantKey: `entrant:${side}`,
      strategyRevisionId: `strategy-revision:${side}`,
      laneIdentityHash:
        `sha256:${languageId === "typescript" ? "1" : "2"}`.padEnd(
          71,
          languageId === "typescript" ? "1" : "2",
        ),
      effectiveStatus: "exhibition_only" as const,
      schedulingDecisionId: `scheduling-decision:${side}`,
      schedulingDecisionHash: `sha256:${"6".repeat(64)}`,
      schedulingDecision: {
        status: "exhibition_only" as const,
        reasonCode: "CONFORMANCE_UNVERIFIABLE" as const,
        evaluatedAt: "2026-07-12T00:00:00.000Z",
        freshUntil: "2026-07-14T00:00:00.000Z",
        registryGeneration: "1",
      },
      containmentCertificateId: `certificate:containment:${side}`,
      containmentCertificateHash: `sha256:${"3".repeat(64)}`,
    })
    const request = {
      contractVersion: RUNTIME_EXECUTION_SERVICE_VERSION,
      kind: "executeMatch",
      requestId: "runtime-request:evidence-identity",
      match: bindSelectedRuntimeMatchAuthority(
        {
          matchId: "match:evidence-identity",
          seed: "seed:evidence-identity",
          arenaVariant: fixtures.valid.standardArenaVariant,
          bottomPlayerId: "player:bottom",
          topPlayerId: "player:top",
          bottomStrategyRevisionId: "strategy-revision:bottom",
          topStrategyRevisionId: "strategy-revision:top",
        },
        "entrant:bottom",
        "entrant:top",
      ),
      strategies: {
        bottom: revision("strategy-revision:bottom"),
        top: revision("strategy-revision:top"),
      },
      limits: defaultRuntimeMetadata().limits,
      evidenceSnapshot: {
        compatibility: {
          tupleId: registered.tupleId,
          tuple: { ...registered.tuple },
        },
        authorityBundleHash: `sha256:${"5".repeat(64)}`,
        registryGeneration: "1",
        publication: {
          publicationId: "publication:evidence-identity",
          installReceiptId: "install-receipt:evidence-identity",
          payloadSha256: `sha256:${"5".repeat(64)}`,
          envelopeSha256: `sha256:${"7".repeat(64)}`,
          sourceManifestHash: `sha256:${"8".repeat(64)}`,
        },
        entrants: {
          bottom: entrant("bottom", "typescript"),
          top: entrant("top", "python"),
        },
      },
    }

    expect(RuntimeExecutionServiceRequestSchema.parse(request)).toEqual(request)
    expect(
      RuntimeExecutionServiceRequestSchema.safeParse({
        ...request,
        evidenceSnapshot: {
          ...request.evidenceSnapshot,
          entrants: {
            ...request.evidenceSnapshot.entrants,
            bottom: {
              ...request.evidenceSnapshot.entrants.bottom,
              effectiveStatus: "counted",
              schedulingDecision: {
                ...request.evidenceSnapshot.entrants.bottom.schedulingDecision,
                status: "counted",
                reasonCode: "EVIDENCE_CURRENT",
              },
              conformanceCertificateId: "certificate:conformance:bottom",
              conformanceCertificateHash: `sha256:${"4".repeat(64)}`,
            },
            top: {
              ...request.evidenceSnapshot.entrants.top,
              effectiveStatus: "counted",
              schedulingDecision: {
                ...request.evidenceSnapshot.entrants.top.schedulingDecision,
                status: "counted",
                reasonCode: "EVIDENCE_CURRENT",
              },
              conformanceCertificateId: "certificate:conformance:top",
              conformanceCertificateHash: `sha256:${"4".repeat(64)}`,
            },
          },
        },
      }).success,
    ).toBe(true)

    const mutations = [
      {
        ...request,
        evidenceSnapshot: undefined,
      },
      {
        ...request,
        evidenceSnapshot: {
          ...request.evidenceSnapshot,
          publication: {
            ...request.evidenceSnapshot.publication,
            installReceiptId: undefined,
          },
        },
      },
      {
        ...request,
        evidenceSnapshot: {
          ...request.evidenceSnapshot,
          compatibility: {
            ...request.evidenceSnapshot.compatibility,
            tuple: {
              ...request.evidenceSnapshot.compatibility.tuple,
              engine: "engine-vlatest",
            },
          },
        },
      },
      {
        ...request,
        evidenceSnapshot: {
          ...request.evidenceSnapshot,
          entrants: {
            ...request.evidenceSnapshot.entrants,
            bottom: {
              ...request.evidenceSnapshot.entrants.bottom,
              strategyRevisionId: "strategy-revision:top",
            },
          },
        },
      },
      {
        ...request,
        evidenceSnapshot: {
          ...request.evidenceSnapshot,
          entrants: {
            ...request.evidenceSnapshot.entrants,
            top: {
              ...request.evidenceSnapshot.entrants.top,
              laneIdentityHash: "latest",
            },
          },
        },
      },
      {
        ...request,
        evidenceSnapshot: {
          ...request.evidenceSnapshot,
          entrants: {
            ...request.evidenceSnapshot.entrants,
            top: {
              ...request.evidenceSnapshot.entrants.top,
              containmentCertificateId: undefined,
            },
          },
        },
      },
      {
        ...request,
        evidenceSnapshot: {
          ...request.evidenceSnapshot,
          entrants: {
            ...request.evidenceSnapshot.entrants,
            top: {
              ...request.evidenceSnapshot.entrants.top,
              effectiveStatus: "counted",
              conformanceCertificateId: "certificate:conformance:top",
              conformanceCertificateHash: `sha256:${"4".repeat(64)}`,
            },
          },
        },
      },
      {
        ...request,
        evidenceSnapshot: {
          ...request.evidenceSnapshot,
          entrants: {
            ...request.evidenceSnapshot.entrants,
            top: {
              ...request.evidenceSnapshot.entrants.top,
              effectiveStatus: "disabled",
            },
          },
        },
      },
      {
        ...request,
        evidenceSnapshot: {
          ...request.evidenceSnapshot,
          entrants: {
            ...request.evidenceSnapshot.entrants,
            top: {
              ...request.evidenceSnapshot.entrants.top,
              purpose: "exhibition",
            },
          },
        },
      },
    ]
    for (const mutation of mutations) {
      expect(
        RuntimeExecutionServiceRequestSchema.safeParse(mutation).success,
      ).toBe(false)
    }

    expect(
      RuntimeExecutionServiceResponseSchema.safeParse({
        contractVersion: RUNTIME_EXECUTION_SERVICE_VERSION,
        ok: false,
        kind: "systemFailure",
        requestId: request.requestId,
        matchId: request.match.matchId,
        runtimeAbiVersion: STRATEGY_RUNTIME_ABI_VERSION,
        systemFailure: {
          code: "EVIDENCE_REGISTRY_DRIFT",
          message: "Execution evidence changed during execution.",
          publicMessage: "Runtime execution could not be completed safely.",
          retryable: true,
        },
      }).success,
    ).toBe(true)
  })

  it("RuntimeExecutionServiceResponseSchema accepts success and system-failure envelopes", () => {
    const registered = CURRENT_CANONICAL_COMPATIBILITY_TUPLE_RECORD
    const board = {
      bounds: fixtures.valid.standardArenaVariant.initialBounds,
      soldiers: fixtures.valid.standardInitialSoldiers.map(
        ({ soldierMemory: _soldierMemory, ...soldier }) => soldier,
      ),
      terrainStones: fixtures.valid.standardArenaVariant.terrainStones,
    }
    const chronicle = {
      schemaVersion: "chronicle-v1.4",
      reproducibility: {
        matchId: "match:runtime-service-spec",
        seed: "seed:runtime-service-spec",
        arenaVariantId: fixtures.valid.standardArenaVariant.id,
        arenaVariantVersion: COMPATIBILITY_VERSIONS.arenaVariant,
        strategyRevisionIds: [
          "strategy-revision:bottom",
          "strategy-revision:top",
        ],
        versions: COMPATIBILITY_VERSIONS,
      },
      events: [
        {
          type: "MATCH_STARTED",
          sequence: 0,
          context: {},
          privacy: "public",
          payload: {
            matchId: "match:runtime-service-spec",
            seed: "seed:runtime-service-spec",
          },
        },
      ],
      snapshots: [
        {
          kind: "MATCH_START",
          sequence: 0,
          context: {},
          board,
        },
      ],
    }
    const finalState = {
      matchId: "match:runtime-service-spec",
      seed: "seed:runtime-service-spec",
      versions: COMPATIBILITY_VERSIONS,
      arenaVariant: fixtures.valid.standardArenaVariant,
      players: [
        {
          id: "player:bottom",
          side: "bottom",
          strategyRevisionId: "strategy-revision:bottom",
          strategyMemory: {},
        },
        {
          id: "player:top",
          side: "top",
          strategyRevisionId: "strategy-revision:top",
          strategyMemory: {},
        },
      ],
      phase: "ROUND",
      phaseNumber: 1,
      roundNumber: 1,
      activationCount: 1,
      ...(String(STRATEGY_RUNTIME_ABI_VERSION) === "strategy-runtime-abi-v1.19"
        ? { initialInitiativePlayerId: "player:bottom" }
        : {}),
      initiativePlayerId: "player:bottom",
      bounds: fixtures.valid.standardArenaVariant.initialBounds,
      soldiers: fixtures.valid.standardInitialSoldiers,
      terrainStones: [],
    }
    const success = {
      contractVersion: RUNTIME_EXECUTION_SERVICE_VERSION,
      ok: true,
      kind: "executionResult",
      requestId: "runtime-request:spec",
      matchId: "match:runtime-service-spec",
      runtimeAbiVersion: STRATEGY_RUNTIME_ABI_VERSION,
      result: {
        privacy: "internal_runtime_result",
        chronicle,
        finalState,
        runtimeViolationEventCount: 0,
        semanticReceipt: {
          schemaVersion: RUNTIME_SEMANTIC_RECEIPT_SCHEMA_VERSION,
          profile: RUNTIME_SEMANTIC_RECEIPT_PROFILE,
          serviceContractVersion: RUNTIME_EXECUTION_SERVICE_VERSION,
          requestId: "runtime-request:spec",
          matchId: "match:runtime-service-spec",
          compatibilityTupleId: registered.tupleId,
          rulesVersion: registered.tuple.rules,
          engineVersion: registered.tuple.engine,
          runtimeAbiVersion: registered.tuple.runtimeAbi,
          chronicleVersion: registered.tuple.chronicle,
          arenaCatalogVersion: registered.tuple.arenaCatalog,
          setPolicyVersion: registered.tuple.setPolicy,
          authorityBundleHash: `sha256:${"a".repeat(64)}`,
          registryGeneration: "1",
          chronicleWireBytesHash: `sha256:${"b".repeat(64)}`,
          finalStateWireBytesHash: `sha256:${"c".repeat(64)}`,
          reconstructedTerminalStateHash: `sha256:${"c".repeat(64)}`,
          outcomeWireBytesHash: `sha256:${"d".repeat(64)}`,
          runtimeViolationEventCount: 0,
          algorithm: RUNTIME_SEMANTIC_RECEIPT_ALGORITHM,
          keyId: RUNTIME_SEMANTIC_RECEIPT_KEY_ID,
          signature: `hmac-sha256:${"e".repeat(64)}`,
        },
      },
    }
    const systemFailure = {
      contractVersion: RUNTIME_EXECUTION_SERVICE_VERSION,
      ok: false,
      kind: "systemFailure",
      requestId: "runtime-request:spec",
      matchId: "match:runtime-service-spec",
      runtimeAbiVersion: STRATEGY_RUNTIME_ABI_VERSION,
      systemFailure: {
        code: "SOURCE_HASH_MISMATCH",
        message: "Runtime execution request failed source validation.",
        publicMessage: "Runtime execution failed before Match execution.",
        retryable: false,
        diagnostics: {
          reason: "source-hash-mismatch",
          slot: "bottom",
        },
      },
    }

    expect(RuntimeExecutionServiceResponseSchema.parse(success)).toEqual(
      success,
    )
    for (const forbidden of ["integrity", "storageMetadata"] as const) {
      const injected = globalThis.structuredClone(success)
      ;(injected.result.chronicle as Record<string, unknown>)[forbidden] =
        forbidden === "integrity"
          ? {
              algorithm: "sha256",
              normalizedContentHash: `sha256:${"f".repeat(64)}`,
            }
          : { hostPath: "/private/runtime/storage" }
      expect(
        RuntimeExecutionServiceResponseSchema.safeParse(injected).success,
      ).toBe(false)
    }
    expect(RuntimeExecutionServiceResponseSchema.parse(systemFailure)).toEqual(
      systemFailure,
    )
  })

  it("publishes the immutable v1.16 Strategy Execution Service / Runtime Broker boundary contract", () => {
    expect(HISTORICAL_RUNTIME_EXECUTION_SERVICE_V1_16).toMatchObject({
      runtimeServiceVersion: "runtime-execution-service-v1.16",
      runtimeAbiVersion: "strategy-runtime-abi-v1.14",
      semanticReceiptVersion: "runtime-semantic-receipt-v1",
      canonicalJsonVersion: "legacy-json-stringify-v1.16",
      semanticTupleId:
        "sha256:922a6857fdbc8354b744d6e766bff216f3fee85b5ed381355cb427f5a616b3ae",
    })
    expect(RUNTIME_EXECUTION_SERVICE_VERSION).toBe(
      HISTORICAL_RUNTIME_EXECUTION_SERVICE_V1_16.runtimeServiceVersion,
    )
    expect(RUNTIME_EXECUTION_SERVICE_BOUNDARY_CONTRACT).toMatchObject({
      publicName: "Strategy Execution Service / Runtime Broker",
      currentImplementationLabel: "isolated JS/TS runtime service",
      contractVersion:
        HISTORICAL_RUNTIME_EXECUTION_SERVICE_V1_16.runtimeServiceVersion,
    })
    expect(RUNTIME_EXECUTION_SERVICE_CURRENT_IMPLEMENTATION).toMatchObject({
      label: "isolated JS/TS runtime service",
      role: "current-http-json-binding",
      notBackend: true,
      notFinalRuntimeBroker: true,
    })
    expect(RUNTIME_EXECUTION_SERVICE_TRANSPORT_BINDING).toMatchObject({
      current: "HTTP+JSON",
      transportNeutralContract: true,
      replacementPolicy:
        "Future brokers may front or replace this binding without changing Go orchestration, persistence, scoring, or public evidence ownership.",
    })
    expect(RUNTIME_EXECUTION_SERVICE_AUTHORITY_POLICY.disallowed).toEqual(
      expect.arrayContaining([
        "claim-jobs",
        "complete-matches",
        "persist-chronicles",
        "refresh-matchset-scoring",
        "serve-product-api-routes",
        "read-web-session-state",
        "deliver-public-evidence",
        "fallback-to-retired-typescript-backend",
      ]),
    )
    expect(
      RUNTIME_EXECUTION_SERVICE_FAILURE_PRIVACY_POLICY.privateDenylist,
    ).toEqual(
      expect.arrayContaining([
        "Strategy source",
        "StrategyMemory",
        "SoldierMemory",
        "objective payloads",
        "owner debug",
        "raw Awareness Grid",
        "stack traces",
        "stderr",
        "sessions",
        "tokens",
        "DB DSNs",
        "host paths",
        "private runtime internals",
      ]),
    )
  })

  it("publishes public-safe v1.16 runtime service boundary artifacts covering D-01 through D-18", () => {
    const artifact = JSON.parse(
      readFileSync(
        new URL(
          "../../../.planning/artifacts/v1.16-runtime-service-boundary.json",
          import.meta.url,
        ),
        "utf8",
      ),
    )
    const markdown = readFileSync(
      new URL(
        "../../../.planning/artifacts/v1.16-runtime-service-boundary.md",
        import.meta.url,
      ),
      "utf8",
    )

    for (const key of [
      "strategyExecutionService",
      "currentImplementation",
      "transport",
      "runtimeAbi",
      "authority",
      "submissionArtifactPolicy",
      "failurePrivacy",
      "noFallback",
      "nonPromotion",
    ]) {
      expect(artifact).toHaveProperty(key)
    }

    expect(artifact.strategyExecutionService.publicName).toBe(
      "Strategy Execution Service / Runtime Broker",
    )
    expect(artifact.currentImplementation.label).toBe(
      "isolated JS/TS runtime service",
    )
    expect(artifact.transport.currentBinding).toBe("HTTP+JSON")
    expect(artifact.runtimeAbi).toMatchObject({
      serviceContractVersion: "runtime-execution-service-v1.16",
      strategyRuntimeAbiVersion: "strategy-runtime-abi-v1.14",
      languageSpecificShortcutsAllowed: false,
    })
    expect(artifact.decisionCoverage).toEqual([
      "D-01",
      "D-02",
      "D-03",
      "D-04",
      "D-05",
      "D-06",
      "D-07",
      "D-08",
      "D-09",
      "D-10",
      "D-11",
      "D-12",
      "D-13",
      "D-14",
      "D-15",
      "D-16",
      "D-17",
      "D-18",
    ])
    expect(artifact.nonPromotion).toMatchObject({
      wasmWasiComponentModelPromoted: false,
      nodeWasiAcceptedAsSandbox: false,
      countedNonJsPlayPromoted: false,
      productionSandboxReplacementPromoted: false,
    })

    const publicArtifactText = `${JSON.stringify(artifact)}\n${markdown}`
    for (const forbidden of [
      "StrategyMemory:",
      "SoldierMemory:",
      "objectivePayload:",
      "ownerToken:",
      "sessionSecret:",
      "postgres://",
      "DATABASE_URL",
      "/Users/",
      "runtime private stack",
    ]) {
      expect(publicArtifactText).not.toContain(forbidden)
    }
    expect(markdown).toContain("Strategy Execution Service / Runtime Broker")
    expect(markdown).toContain("isolated JS/TS runtime service")
    expect(markdown).toContain("not a backend")
    expect(markdown).toContain("No deferred idea is promoted in v1.16")
  })
})
