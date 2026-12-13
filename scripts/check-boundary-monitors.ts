#!/usr/bin/env -S pnpm exec tsx
/* eslint-disable no-restricted-imports -- Repository boundary monitor inspects cross-package source contracts directly. */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { createHash } from "node:crypto"
import path from "node:path"
import { fileURLToPath } from "node:url"
import ts from "typescript"
import {
  workerThreadStrategyExecutionAdapterMetadata,
  subprocessStrategyExecutionAdapterMetadata,
  containerSubprocessStrategyExecutionAdapterMetadata,
} from "@cowards/runtime-js/worker"
import {
  assertRuntimeIsolationReadinessGuardrails,
  assertSandboxEvaluationPublicSafe,
  type SandboxEvaluationReport,
} from "../packages/runtime-js/src/sandbox-evaluation.ts"
import {
  analyzeServiceBoundaryImports,
  type ServiceBoundaryOffense,
} from "./check-service-boundary-imports.ts"
import {
  evaluateLocalTopology,
  parseTopologyOptions,
  validateV116NoTypeScriptBackendTopologyArtifact,
} from "./check-local-topology.ts"
import {
  checkV135BoundarySurfaceInventoryArtifacts,
  type GenerateV135BoundarySurfaceInventoryOptions,
} from "./evaluate-v1-35-boundary-surface-inventory.ts"
import { checkV135AccountProviderEntryProofArtifacts } from "./evaluate-v1-35-account-provider-entry-proof.ts"
import { analyzeV137IntegrityBoundaries } from "./check-v1-37-integrity-boundaries.ts"
import { checkV136HistoricalProof } from "./check-v1-36-historical-proof.ts"
import { analyzeWorkerRetirement } from "./check-v1-37-worker-retirement.ts"
import {
  checkV136CompetitionPolicyScan,
  checkV136CompetitionSurfaceInventoryArtifacts,
  createV136CompetitionPolicyPhase249ScanSuppressions,
  type GenerateV136CompetitionSurfaceInventoryOptions,
} from "./evaluate-v1-36-competition-policy.ts"

export { validateV116NoTypeScriptBackendTopologyArtifact }
import {
  SERVICE_API_ROUTES,
  STRATEGY_RUNTIME_ABI_VERSION,
  CURRENT_CANONICAL_COMPATIBILITY_TUPLE_RECORD,
  HISTORICAL_RUNTIME_EXECUTION_SERVICE_V1_16,
  HISTORICAL_RUNTIME_V114_SEMANTIC_TUPLE,
  COMPATIBILITY_VERSIONS,
  assertAnalyticsPublicSummaryLeakSafe,
  assertPublicOutputLeakSafe,
  assertNonJsRuntimeGuardrails,
  assertPublicServiceDtoLeakSafe,
  assertPublicCompetitionGovernanceLeakSafe,
  describeStrategyRuntimeProductSemantics,
  evaluateStrategyRuntimeCountedEligibility,
  getStrategyRuntimeAdapterRecord,
  NON_JS_RUNTIME_PROMOTION_CRITERIA,
  NON_JS_RUNTIME_SUPPORT_POLICY,
  RUNTIME_BROKER_REGISTRY_VERSION,
  STRATEGY_LANGUAGE_IDS,
  STRATEGY_LANGUAGE_PROVIDER_CONTRACT_VERSION,
  STRATEGY_LANGUAGE_PROVIDER_REGISTRY,
  SUPPORTED_STRATEGY_LANGUAGES,
  WORKSHOP_CHECKER_CONTRACT_VERSION,
  getSupportedStrategyLanguageBySourceFormat,
  isWorkshopCheckerSourceFormat,
  type StrategyRuntimeAdapterId,
} from "../packages/spec/src/index.ts"

type MonitorLayer =
  | "contract_drift"
  | "privacy"
  | "web_boundary"
  | "runtime_adapter"
  | "runtime_isolation"
  | "worker_quarantine"
  | "surface_labels"
  | "non_js_runtime"
  | "language_provider"
  | "go_parity"
  | "go_promotion"
  | "checker_contract"
  | "topology"

export interface BoundaryMonitorCheck {
  layer: MonitorLayer
  name: string
  ok: boolean
  detail: string
}

interface OpenApiArtifact {
  openapi: string
  info: { version: string }
  paths: Record<string, Record<string, { "x-route-id"?: string }>>
}

interface GoRouteManifestEntry {
  id: string
  method: string
  path: string
  authScope: string
  privacyClass: string
  requiresBearerToken?: boolean
}

export interface SelectedGoRouteManifestEntry {
  routeId: string
  routeFamily:
    | "health"
    | "auth_session"
    | "account_revision"
    | "account_fork"
    | "exhibition"
    | "public_read"
    | "public_replay"
  method: "GET" | "POST" | "DELETE"
  goPath: string
  nextPath: string
  authScope: "public" | "session" | "owner"
  privacyClass: "public" | "session" | "owner-private-source"
  selectedNormal: boolean
  fallbackPolicy: "no_typescript_backend_fallback"
  stoppedGoBehavior: "fail_closed_classified"
  nonNormalClassification: "selected-normal" | "frontend-health"
}

export interface SelectedGoRouteManifest {
  schemaVersion: "v1.16-selected-go-route-manifest"
  milestone: "v1.16"
  fallbackPolicy: "no_typescript_backend_fallback"
  routes: readonly SelectedGoRouteManifestEntry[]
  explicitlyOutOfScope: readonly string[]
}

const adapterMetadata = {
  "worker-thread": workerThreadStrategyExecutionAdapterMetadata,
  subprocess: subprocessStrategyExecutionAdapterMetadata,
  "container-subprocess": containerSubprocessStrategyExecutionAdapterMetadata,
}

interface RuntimeAdapterBridge {
  selector: keyof typeof adapterMetadata
  specAdapterId: StrategyRuntimeAdapterId
}

interface GoPromotionRouteOwnershipEntry {
  routeId: string
  method: string
  path: string
  currentOwner: string
  eligibleForGoPromotion: boolean
  selectedCandidate: boolean
  privacyClass: string
  fallbackPolicy: string
  rollbackOwner: string
  promotionStatus: string
  blockedReasons: readonly string[]
  disallowedScopes: readonly string[]
}

interface GoPromotionRouteOwnershipManifest {
  milestone: string
  decision: "promote-one-route" | "promote-none-yet"
  selectedRouteId: string | null
  routes: readonly GoPromotionRouteOwnershipEntry[]
}

interface V113RouteOwnershipEntry {
  routeId: string
  method: string
  path: string
  routeFamily:
    | "public_read"
    | "session"
    | "account_revision"
    | "artifact_fork"
    | "mutation"
    | "worker_runtime"
    | "deferred"
  authScope: "public" | "session" | "owner" | "internal"
  privacyClass: string
  currentOwner: string
  selectedOwner: string
  fallbackPolicy: string
  rollbackOwner: string
  diagnosticsClass: string
  promotionStatus:
    | "go_primary"
    | "typescript_primary"
    | "typescript_reference"
    | "worker_owned"
    | "deferred"
    | "blocked"
    | "rolled_back"
    | "evidence_only"
  blockedReasons: readonly string[]
  evidenceRequired: readonly string[]
  disallowedScopes: readonly string[]
}

interface V113RouteOwnershipManifest {
  schemaVersion:
    | "v1.13-route-ownership-manifest"
    | "v1.14-route-ownership-manifest"
  milestone: "v1.13" | "v1.14"
  decision:
    | "aggressive-go-backend-cutover"
    | "artifact-backed-go-forks-with-runtime-boundary"
  typeScriptRole: string
  selectedRouteFamilies: readonly string[]
  allowedPromotionStates: readonly string[]
  routes: readonly V113RouteOwnershipEntry[]
  runtimeBoundary?: {
    abiVersion: string
    executionOwner: string
    explicitNonGoals: readonly string[]
  }
  strategyArtifacts?: {
    schemaVersion: string
    artifactCount: number
    goConsumptionMode: string
  }
}

type V115TypeScriptRole =
  | "frontend"
  | "parity_only"
  | "rollback_only"
  | "test_only"
  | "runtime_only"
  | "deferred"

interface V115LifecycleSurface {
  surfaceId: string
  surfaceKind: string
  capability: string
  currentOwner: string
  selectedOwner: string
  typeScriptRole: V115TypeScriptRole
  fallbackPolicy: string
  rollbackOwner: string
  stoppedGoBehavior: string
  stoppedRuntimeBehavior: string
  codeReferences: readonly string[]
  evidenceRequired: readonly string[]
  disallowedScopes: readonly string[]
}

interface V115LifecycleOwnershipManifest {
  schemaVersion: "v1.15-lifecycle-ownership-manifest"
  milestone: "v1.15"
  decision: "go-backend-lifecycle-ownership-completion"
  typeScriptRole: string
  allowedTypeScriptRoles: readonly V115TypeScriptRole[]
  monitorBaseline: {
    strictOffenses: number
    reportOnlyOffenses: number
    source: string
  }
  globalPolicies: {
    fallbackPolicy: string
    mixedDbCompletingOwnersAllowed: boolean
    runtimeAbiVersion: string
    goExecutesStrategyCode: boolean
    nodeVmSecurityBoundaryAllowed: boolean
    productionSandboxPromotionInScope: boolean
    typescriptRuntimeRetirementInScope: boolean
  }
  publicOutputForbiddenByDefault: readonly string[]
  surfaces: readonly V115LifecycleSurface[]
}

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
)

const openApiArtifactPath =
  "packages/spec/artifacts/service-api-v1.8.openapi.json"
const goFixtureDir = "apps/go-backend/testdata/service-fixtures"
const sandboxEvaluationArtifactPath =
  ".planning/artifacts/runtime-sandbox-evaluation.json"
const sandboxEvaluationContainerArtifactPath =
  ".planning/artifacts/runtime-sandbox-evaluation.container.json"
const v120ReadinessArtifactPath =
  ".planning/artifacts/v1.20-runtime-sandbox-candidate-readiness.json"
const v120ReadinessMarkdownPath =
  ".planning/artifacts/v1.20-runtime-sandbox-candidate-readiness.md"
const v120ContainerReadinessArtifactPath =
  ".planning/artifacts/v1.20-runtime-sandbox-candidate-readiness.container.json"
const v120BudgetArtifactPath =
  ".planning/artifacts/v1.20-runtime-reliability-budgets.json"
const v120BudgetMarkdownPath =
  ".planning/artifacts/v1.20-runtime-reliability-budgets.md"
const v120RetryArtifactPath =
  ".planning/artifacts/v1.20-exhibition-reliability-retry-semantics.json"
const v120RetryMarkdownPath =
  ".planning/artifacts/v1.20-exhibition-reliability-retry-semantics.md"
const v120HostileProbeArtifactPath =
  ".planning/artifacts/v1.20-hostile-probe-no-fallback-evidence.json"
const v120HostileProbeMarkdownPath =
  ".planning/artifacts/v1.20-hostile-probe-no-fallback-evidence.md"
const v120ContainerHostileProbeArtifactPath =
  ".planning/artifacts/v1.20-hostile-probe-no-fallback-evidence.container.json"
const v120SignedInReliabilityProofArtifactPath =
  ".planning/artifacts/v1.20-signed-in-reliability-proof.json"
const v120SignedInReliabilityProofMarkdownPath =
  ".planning/artifacts/v1.20-signed-in-reliability-proof.md"
const goPromotionManifestPath =
  ".planning/artifacts/v1.12-route-ownership-manifest.json"
const v113RouteOwnershipManifestPath =
  ".planning/artifacts/v1.13-route-ownership-manifest.json"
const v114RouteOwnershipManifestPath =
  ".planning/artifacts/v1.14-route-ownership-manifest.json"
const v115LifecycleOwnershipManifestPath =
  ".planning/artifacts/v1.15-lifecycle-ownership-manifest.json"
const v116RuntimeServiceBoundaryArtifactPath =
  ".planning/artifacts/v1.16-runtime-service-boundary.json"
const v116SelectedGoRouteManifestPath =
  ".planning/artifacts/v1.16-selected-go-route-manifest.json"
const v116TypeScriptWorkerQuarantineArtifactPath =
  ".planning/artifacts/v1.16-typescript-worker-quarantine.json"
const v116FinalTypeScriptSurfaceLabelsPath =
  ".planning/artifacts/v1.16-final-typescript-surface-labels.json"
const v116TypeScriptBackendInventoryPath =
  ".planning/artifacts/v1.16-typescript-backend-inventory.json"
const v117RuntimeBrokerRegistryArtifactPath =
  ".planning/artifacts/v1.17-runtime-broker-registry.json"
const v117HistoricalRuntimeBrokerRegistrySha256 =
  "aa9c754ad2ab29c62b99a23928255e22df47aab8636e8841ac39eedf2633f259"
const v124RuntimeAbuseLabEvidencePath =
  ".planning/artifacts/v1.24-runtime-abuse-lab-evidence.json"
const v124RuntimeAbuseLabEvidenceMarkdownPath =
  ".planning/artifacts/v1.24-runtime-abuse-lab-evidence.md"
const v124ReadinessMatrixPath =
  ".planning/artifacts/v1.24-production-sandbox-readiness-matrix.json"
const v124ReadinessMatrixMarkdownPath =
  ".planning/artifacts/v1.24-production-sandbox-readiness-matrix.md"
const v124DirectExportAbiProofPath =
  ".planning/artifacts/v1.24-direct-export-abi-proof.json"
const v124DirectExportAbiProofMarkdownPath =
  ".planning/artifacts/v1.24-direct-export-abi-proof.md"
const v124ComponentModelWitProofPath =
  ".planning/artifacts/v1.24-component-model-wit-proof.json"
const v124ComponentModelWitProofMarkdownPath =
  ".planning/artifacts/v1.24-component-model-wit-proof.md"
const v124AbiDecisionPath = ".planning/artifacts/v1.24-abi-decision.json"
const v124AbiDecisionMarkdownPath = ".planning/artifacts/v1.24-abi-decision.md"
const v124SignedInRegressionProofPath =
  ".planning/artifacts/v1.24-signed-in-multi-runtime-regression-proof.json"
const v124SignedInRegressionProofMarkdownPath =
  ".planning/artifacts/v1.24-signed-in-multi-runtime-regression-proof.md"
const v124SignedInLiveRegressionProofPath =
  ".planning/artifacts/v1.24-signed-in-live-regression-proof.json"
const v124SignedInLiveRegressionProofMarkdownPath =
  ".planning/artifacts/v1.24-signed-in-live-regression-proof.md"
const v126MatchExecutionReliabilityProofPath =
  ".planning/artifacts/v1.26-match-execution-reliability-proof.json"
const v126MatchExecutionReliabilityProofMarkdownPath =
  ".planning/artifacts/v1.26-match-execution-reliability-proof.md"
const v128MatchExecutionOperationsProofPath =
  ".planning/artifacts/v1.28-match-execution-operations-proof.json"
const v128MatchExecutionOperationsProofMarkdownPath =
  ".planning/artifacts/v1.28-match-execution-operations-proof.md"
const v129ReplayResultTrustProofPath =
  ".planning/artifacts/v1.29-replay-result-trust-proof.json"
const v129ReplayResultTrustProofMarkdownPath =
  ".planning/artifacts/v1.29-replay-result-trust-proof.md"
const v130MatchIntelligenceProofPath =
  ".planning/artifacts/v1.30-match-intelligence-workbench-proof.json"
const v130MatchIntelligenceProofMarkdownPath =
  ".planning/artifacts/v1.30-match-intelligence-workbench-proof.md"

export const knownReportOnlyBoundaryOffenses = new Set([
  'apps/web/app/api/admin/matchsets/[matchSetId]/governance/route.ts:1:competitive/server:import { competitiveServer, getCurrentCompetitiveUser, } from "../../../../../competitive/server.js"',
  'apps/web/app/api/admin/matchsets/governance/route.ts:2:competitive/server:import { competitiveServer, getCurrentCompetitiveUser, } from "../../../../competitive/server.js"',
  'apps/web/app/api/ladder/seasons/[seasonId]/entries/route.ts:1:competitive/server:import { competitiveServer, getCurrentCompetitiveUser, } from "../../../../../competitive/server.js"',
  'apps/web/app/api/ladder/seasons/[seasonId]/schedule/route.ts:1:competitive/server:import { competitiveServer, getCurrentCompetitiveUser, } from "../../../../../competitive/server.js"',
  'apps/web/app/api/ladder/seasons/route.ts:1:competitive/server:import { competitiveServer, getCurrentCompetitiveUser, } from "../../../competitive/server.js"',
  'apps/web/app/api/matchsets/[matchSetId]/flags/route.ts:1:competitive/server:import { competitiveServer, getCurrentCompetitiveUser, } from "../../../../competitive/server.js"',
  'apps/web/app/api/matchsets/[matchSetId]/reports/route.ts:2:competitive/server:import { competitiveServer, getCurrentCompetitiveUser, } from "../../../../competitive/server.js"',
  'apps/web/app/competitive/server.ts:2:@cowards/persistence:import { createDatabasePool } from "@cowards/persistence/db"',
  'apps/web/app/competitive/server.ts:3:@cowards/persistence:import { AuthInputError, authenticateAccount, createAccount, createSession, getSession, revokeSession, type PublicUserAccount, } from "@cowards/persistence/auth"',
  'apps/web/app/competitive/server.ts:12:@cowards/persistence:import { AccountRevisionError, createAccountStrategyRevision, forkAdvancedStrategyToAccount, forkStarterStrategyToAccount, getAccountStrategyRevisionSource, listAccountStrategyRevisions, type AccountStrategyRevisionSummary, } from "@cowards/persistence/account-revisions"',
  'apps/web/app/competitive/server.ts:21:@cowards/persistence:import { ActiveDuplicateExhibitionError, CompetitionInputError, ExhibitionRateLimitError, createManualExhibitionMatchSet, } from "@cowards/persistence/competition"',
  'apps/web/app/competitive/server.ts:28:@cowards/persistence:import { createTrialLadderSeason, enterTrialLadderSeason, LadderInputError, scheduleTrialLadderSeason, setTrialLadderSeasonStatus, withdrawTrialLadderEntry, } from "@cowards/persistence/ladder"',
  'apps/web/app/competitive/server.ts:36:@cowards/persistence:import { assertAdminUser, applyCompetitionGovernanceAction, flagMatchSetResult, GovernanceInputError, markMatchSetGovernanceStatus, submitCompetitionReport, } from "@cowards/persistence/governance"',
  'apps/web/app/competitive/server.ts:44:@cowards/persistence:import { findAdvancedStrategy } from "@cowards/persistence/advanced-strategies"',
  'apps/web/app/competitive/server.ts:45:@cowards/persistence:import { findStarterStrategy } from "@cowards/persistence/starter-strategies"',
  'apps/web/app/matches/replay-fixture.ts:6:@cowards/persistence:import { createChronicleMetadata } from "@cowards/persistence/quarantine-lifecycle"',
  'apps/web/app/matches/replay-ready.ts:7:@cowards/persistence:import type { StoredChronicle } from "@cowards/persistence/quarantine-lifecycle"',
  'apps/web/app/matches/server.test.ts:8:@cowards/persistence:import { createChronicleMetadata, type StoredChronicle, } from "@cowards/persistence/quarantine-lifecycle"',
  'apps/web/app/matches/server.ts:1:@cowards/persistence:import { createDatabasePool } from "@cowards/persistence/db"',
  'apps/web/app/matches/server.ts:2:@cowards/persistence:import { createPostgresChronicleStore, type ChronicleMetadata, type ChronicleStore, } from "@cowards/persistence/quarantine-lifecycle"',
  'apps/web/app/matches/server.ts:7:@cowards/persistence:import type { Queryable } from "@cowards/persistence/repositories"',
  'apps/web/app/workshop/server.ts:1:@cowards/persistence:import { createDatabasePool } from "@cowards/persistence/db"',
  'apps/web/app/workshop/server.ts:2:@cowards/persistence:import { buildWorkshopRevision, createWorkshopTestMatchSet, getWorkshopRevisionSource, getWorkshopSnapshot, getWorkshopStaticSnapshot, getWorkshopTestSummary, insertWorkshopRevision, publicWorkshopRevisionMetadata, type WorkshopTestSummary, validateWorkshopSource, WORKSHOP_STRATEGY_ID, } from "@cowards/persistence/workshop"',
  'apps/web/app/workshop/server.ts:15:@cowards/persistence:import { comparePersistedWorkshopAnalyticsRuns, createWorkshopAnalyticsDemoSnapshot, createWorkshopAnalyticsExport, createPersistedWorkshopAnalyticsRerun, getWorkshopAnalyticsSnapshot, seedWorkshopAnalyticsDemo, } from "@cowards/persistence/workshop-analytics"',
] as const)

const forbiddenPublicArtifactStrings = [
  "strategyMemory",
  "soldierMemory",
  "objectivePayload",
  "ownerDebug",
  "awarenessGrid",
  "stackTrace",
  "stderr",
  "tokens",
  "hostPath",
  "privateRuntimeInternals",
] as const

const forbiddenWorkerArtifactStrings = [
  ...forbiddenPublicArtifactStrings,
  "strategySource",
  "strategy_source",
  "Strategy source",
  "StrategyMemory",
  "SoldierMemory",
  "objective_payload",
  "rawAwarenessGrid",
  "owner debug",
  "owner_debug",
  "database_url",
  "databaseUrl",
  "DATABASE_URL",
  "postgres://",
  "postgresql://",
  "dsn",
  "stack",
  "source",
  "sourceText",
  "source text",
  "session",
  "accessToken",
  "token",
  "dbDsn",
  "DB DSN",
] as const

const runtimeAdapterBridges: RuntimeAdapterBridge[] = [
  {
    selector: "worker-thread",
    specAdapterId: "runtime-js-worker-thread",
  },
  {
    selector: "subprocess",
    specAdapterId: "runtime-js-subprocess",
  },
  {
    selector: "container-subprocess",
    specAdapterId: "runtime-js-container-subprocess",
  },
]

const readJson = <T>(relativePath: string): T =>
  JSON.parse(readFileSync(path.join(repoRoot, relativePath), "utf8")) as T

export const selectedGoRouteManifest: SelectedGoRouteManifest = {
  schemaVersion: "v1.16-selected-go-route-manifest",
  milestone: "v1.16",
  fallbackPolicy: "no_typescript_backend_fallback",
  explicitlyOutOfScope: [
    "Workshop validation, submission, source, test, analytics, export, and runtime flows",
    "broader ladder scheduling and mutation routes",
    "governance and admin routes",
    "owner-debug/private Chronicle migration",
    "test-support routes and fixture generators",
    "rollback and parity paths",
    "migrations and schema ownership",
    "runtime service replacement or Runtime Broker implementation",
  ],
  routes: [
    {
      routeId: "health",
      routeFamily: "health",
      method: "GET",
      goPath: "/health",
      nextPath: "/api/service/health",
      authScope: "public",
      privacyClass: "public",
      selectedNormal: true,
      fallbackPolicy: "no_typescript_backend_fallback",
      stoppedGoBehavior: "fail_closed_classified",
      nonNormalClassification: "frontend-health",
    },
    {
      routeId: "authSession",
      routeFamily: "auth_session",
      method: "GET",
      goPath: "/auth/session",
      nextPath: "/api/auth/session",
      authScope: "session",
      privacyClass: "session",
      selectedNormal: true,
      fallbackPolicy: "no_typescript_backend_fallback",
      stoppedGoBehavior: "fail_closed_classified",
      nonNormalClassification: "selected-normal",
    },
    {
      routeId: "createSession",
      routeFamily: "auth_session",
      method: "POST",
      goPath: "/auth/session",
      nextPath: "/api/auth/sign-in",
      authScope: "public",
      privacyClass: "session",
      selectedNormal: true,
      fallbackPolicy: "no_typescript_backend_fallback",
      stoppedGoBehavior: "fail_closed_classified",
      nonNormalClassification: "selected-normal",
    },
    {
      routeId: "signUp",
      routeFamily: "auth_session",
      method: "POST",
      goPath: "/auth/sign-up",
      nextPath: "/api/auth/sign-up",
      authScope: "public",
      privacyClass: "session",
      selectedNormal: true,
      fallbackPolicy: "no_typescript_backend_fallback",
      stoppedGoBehavior: "fail_closed_classified",
      nonNormalClassification: "selected-normal",
    },
    {
      routeId: "revokeSession",
      routeFamily: "auth_session",
      method: "DELETE",
      goPath: "/auth/session",
      nextPath: "/api/auth/sign-out",
      authScope: "session",
      privacyClass: "session",
      selectedNormal: true,
      fallbackPolicy: "no_typescript_backend_fallback",
      stoppedGoBehavior: "fail_closed_classified",
      nonNormalClassification: "selected-normal",
    },
    {
      routeId: "listStrategyRevisions",
      routeFamily: "account_revision",
      method: "GET",
      goPath: "/account/strategy-revisions",
      nextPath: "/api/account/revisions",
      authScope: "session",
      privacyClass: "session",
      selectedNormal: true,
      fallbackPolicy: "no_typescript_backend_fallback",
      stoppedGoBehavior: "fail_closed_classified",
      nonNormalClassification: "selected-normal",
    },
    {
      routeId: "createStrategyRevision",
      routeFamily: "account_revision",
      method: "POST",
      goPath: "/account/strategy-revisions",
      nextPath: "/api/account/revisions/save",
      authScope: "session",
      privacyClass: "session",
      selectedNormal: true,
      fallbackPolicy: "no_typescript_backend_fallback",
      stoppedGoBehavior: "fail_closed_classified",
      nonNormalClassification: "selected-normal",
    },
    {
      routeId: "getStrategyRevisionSource",
      routeFamily: "account_revision",
      method: "GET",
      goPath: "/account/strategy-revisions/{strategyRevisionId}/source",
      nextPath: "/api/account/revisions/[revisionId]/source",
      authScope: "owner",
      privacyClass: "owner-private-source",
      selectedNormal: true,
      fallbackPolicy: "no_typescript_backend_fallback",
      stoppedGoBehavior: "fail_closed_classified",
      nonNormalClassification: "selected-normal",
    },
    {
      routeId: "forkStarterStrategy",
      routeFamily: "account_fork",
      method: "POST",
      goPath: "/account/starter-forks",
      nextPath: "/api/account/starter-forks",
      authScope: "session",
      privacyClass: "session",
      selectedNormal: true,
      fallbackPolicy: "no_typescript_backend_fallback",
      stoppedGoBehavior: "fail_closed_classified",
      nonNormalClassification: "selected-normal",
    },
    {
      routeId: "forkAdvancedStrategy",
      routeFamily: "account_fork",
      method: "POST",
      goPath: "/account/advanced-forks",
      nextPath: "/api/account/advanced-forks",
      authScope: "session",
      privacyClass: "session",
      selectedNormal: true,
      fallbackPolicy: "no_typescript_backend_fallback",
      stoppedGoBehavior: "fail_closed_classified",
      nonNormalClassification: "selected-normal",
    },
    {
      routeId: "createMatchSet",
      routeFamily: "exhibition",
      method: "POST",
      goPath: "/matchsets",
      nextPath: "/api/exhibitions",
      authScope: "session",
      privacyClass: "session",
      selectedNormal: true,
      fallbackPolicy: "no_typescript_backend_fallback",
      stoppedGoBehavior: "fail_closed_classified",
      nonNormalClassification: "selected-normal",
    },
    {
      routeId: "getPublicStrategyPage",
      routeFamily: "public_read",
      method: "GET",
      goPath: "/public/strategies/{strategyId}",
      nextPath: "/strategies/[strategyId]",
      authScope: "public",
      privacyClass: "public",
      selectedNormal: true,
      fallbackPolicy: "no_typescript_backend_fallback",
      stoppedGoBehavior: "fail_closed_classified",
      nonNormalClassification: "selected-normal",
    },
    {
      routeId: "getPublicPlayerPage",
      routeFamily: "public_read",
      method: "GET",
      goPath: "/public/players/{handle}",
      nextPath: "/players/[handle]",
      authScope: "public",
      privacyClass: "public",
      selectedNormal: true,
      fallbackPolicy: "no_typescript_backend_fallback",
      stoppedGoBehavior: "fail_closed_classified",
      nonNormalClassification: "selected-normal",
    },
    {
      routeId: "getPublicLadderSeason",
      routeFamily: "public_read",
      method: "GET",
      goPath: "/public/ladders/{seasonId}",
      nextPath: "/ladder/[seasonId]",
      authScope: "public",
      privacyClass: "public",
      selectedNormal: true,
      fallbackPolicy: "no_typescript_backend_fallback",
      stoppedGoBehavior: "fail_closed_classified",
      nonNormalClassification: "selected-normal",
    },
    {
      routeId: "getPublicMatchSetSummary",
      routeFamily: "public_read",
      method: "GET",
      goPath: "/public/matchsets/{matchSetId}/summary",
      nextPath: "/matchsets/[matchSetId]",
      authScope: "public",
      privacyClass: "public",
      selectedNormal: true,
      fallbackPolicy: "no_typescript_backend_fallback",
      stoppedGoBehavior: "fail_closed_classified",
      nonNormalClassification: "selected-normal",
    },
    {
      routeId: "getPublicReplayMetadata",
      routeFamily: "public_replay",
      method: "GET",
      goPath: "/public/replays/{matchId}/metadata",
      nextPath: "/api/replays/[matchId]/metadata",
      authScope: "public",
      privacyClass: "public",
      selectedNormal: true,
      fallbackPolicy: "no_typescript_backend_fallback",
      stoppedGoBehavior: "fail_closed_classified",
      nonNormalClassification: "selected-normal",
    },
    {
      routeId: "getPublicReplayEvidence",
      routeFamily: "public_replay",
      method: "GET",
      goPath: "/public/replays/{matchId}/evidence",
      nextPath: "/matches/[matchId]/replay",
      authScope: "public",
      privacyClass: "public",
      selectedNormal: true,
      fallbackPolicy: "no_typescript_backend_fallback",
      stoppedGoBehavior: "fail_closed_classified",
      nonNormalClassification: "selected-normal",
    },
  ],
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)

const stringArray = (value: unknown, field: string): readonly string[] => {
  if (
    !Array.isArray(value) ||
    value.some((entry) => typeof entry !== "string")
  ) {
    throw new Error(`${field} must be a string array`)
  }
  return value as string[]
}

const requireRecord = (
  value: unknown,
  field: string,
): Record<string, unknown> => {
  if (!isRecord(value)) {
    throw new Error(`${field} must be an object`)
  }
  return value
}

const listFiles = (
  relativeDir: string,
  predicate: (relativePath: string) => boolean,
): readonly string[] => {
  const root = path.join(repoRoot, relativeDir)
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((entry) => {
      if (entry === "node_modules" || entry === "dist" || entry === ".next") {
        return []
      }
      const absolute = path.join(dir, entry)
      const stat = statSync(absolute)
      if (stat.isDirectory()) {
        return walk(absolute)
      }
      const relative = path.relative(repoRoot, absolute)
      return predicate(relative) ? [relative] : []
    })
  return walk(root).sort()
}

const supportedProductLanguageIds = new Set<string>([
  "typescript",
  "python",
  "rust",
  "zig",
])

const approvedLanguageSpecialCaseFiles = new Set<string>([
  "apps/web/app/api/workshop/revisions/route.ts",
  "apps/web/app/api/workshop/validate/route.ts",
  "apps/web/app/workshop/monaco-editor.tsx",
  "apps/web/app/workshop/server.ts",
  "apps/web/app/workshop/workshop-client.tsx",
  "apps/web/lib/account-revision-write-boundary.ts",
  "apps/web/lib/runtime-labels.ts",
])

interface LanguageSpecialCaseOffense {
  path: string
  line: number
  languageId: string
  snippet: string
}

const languageLiteralInNode = (node: ts.Node): string | null => {
  if (
    (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
    supportedProductLanguageIds.has(node.text)
  ) {
    return node.text
  }
  let found: string | null = null
  node.forEachChild((child) => {
    found ??= languageLiteralInNode(child)
  })
  return found
}

export const findDirectLanguageSpecialCases = (
  options: {
    repoRoot?: string | undefined
    files?: readonly string[] | undefined
    approvedFiles?: ReadonlySet<string> | undefined
  } = {},
): readonly LanguageSpecialCaseOffense[] => {
  const root = options.repoRoot ?? repoRoot
  const files = options.files ?? [
    ...listFiles(
      "apps/web/app",
      (relative) =>
        (relative.endsWith(".ts") || relative.endsWith(".tsx")) &&
        !relative.endsWith(".test.ts") &&
        !relative.endsWith(".test.tsx"),
    ),
    ...listFiles(
      "apps/web/lib",
      (relative) =>
        (relative.endsWith(".ts") || relative.endsWith(".tsx")) &&
        !relative.endsWith(".test.ts") &&
        !relative.endsWith(".test.tsx"),
    ),
  ]
  const approvedFiles =
    options.approvedFiles ?? approvedLanguageSpecialCaseFiles
  const offenses: LanguageSpecialCaseOffense[] = []

  for (const file of files) {
    if (approvedFiles.has(file)) {
      continue
    }
    const absolutePath = path.join(root, file)
    if (!existsSync(absolutePath)) {
      continue
    }
    const sourceText = readFileSync(absolutePath, "utf8")
    const sourceFile = ts.createSourceFile(
      file,
      sourceText,
      ts.ScriptTarget.Latest,
      true,
      file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    )
    const visit = (node: ts.Node): void => {
      const checked =
        ts.isIfStatement(node) || ts.isConditionalExpression(node)
          ? node.expression
          : ts.isSwitchStatement(node)
            ? node.caseBlock
            : null
      if (checked) {
        const languageId = languageLiteralInNode(checked)
        if (languageId) {
          const { line } = sourceFile.getLineAndCharacterOfPosition(
            checked.getStart(sourceFile),
          )
          offenses.push({
            path: file,
            line: line + 1,
            languageId,
            snippet: checked.getText(sourceFile).replace(/\s+/g, " "),
          })
        }
      }
      node.forEachChild(visit)
    }
    visit(sourceFile)
  }

  return offenses.sort(
    (left, right) =>
      left.path.localeCompare(right.path) ||
      left.line - right.line ||
      left.languageId.localeCompare(right.languageId),
  )
}

const checkDirectLanguageSpecialCases = (): string => {
  const offenses = findDirectLanguageSpecialCases()
  if (offenses.length > 0) {
    throw new Error(
      `direct product language special-cases outside approved boundaries: ${offenses
        .map(
          (offense) => `${offense.path}:${offense.line}:${offense.languageId}`,
        )
        .join(", ")}`,
    )
  }
  return `${approvedLanguageSpecialCaseFiles.size} approved provider/adapter language boundaries checked`
}

const offenseKey = (offense: ServiceBoundaryOffense): string =>
  offense.statementText
    ? `${offense.path}:${offense.line}:${offense.pattern}:${offense.statementText}`
    : `${offense.path}:${offense.line}:${offense.pattern}`

export const findUnknownReportOnlyOffenses = (
  offenses: readonly ServiceBoundaryOffense[],
  baseline: ReadonlySet<string> = knownReportOnlyBoundaryOffenses,
): readonly string[] =>
  offenses
    .map(offenseKey)
    .filter((key) => !baseline.has(key))
    .sort()

export const assertReportOnlyBoundaryOffenseCount = (
  count: number,
  baseline: ReadonlySet<string> = knownReportOnlyBoundaryOffenses,
): void => {
  if (count > baseline.size) {
    throw new Error(
      `report-only offense baseline grew: expected at most ${baseline.size}, got ${count}`,
    )
  }
}

export const assertMonitorPublicPayload = (value: unknown): void => {
  assertPublicServiceDtoLeakSafe(value)
  assertPublicCompetitionGovernanceLeakSafe(value)
}

const assertOpenApiPublicSchemaLeakSafe = (
  value: unknown,
  routePath = "$",
): void => {
  if (Array.isArray(value)) {
    value.forEach((item, index) =>
      assertOpenApiPublicSchemaLeakSafe(item, `${routePath}[${index}]`),
    )
    return
  }
  if (value === null || typeof value !== "object") {
    return
  }
  for (const [key, entryValue] of Object.entries(
    value as Record<string, unknown>,
  )) {
    if (key === "properties" && entryValue && typeof entryValue === "object") {
      for (const propertyName of Object.keys(
        entryValue as Record<string, unknown>,
      )) {
        try {
          assertPublicServiceDtoLeakSafe({ [propertyName]: null })
          assertPublicCompetitionGovernanceLeakSafe({
            [propertyName]: null,
          })
        } catch (error) {
          throw new Error(
            `OpenAPI public schema leaks private field at ${routePath}.properties.${propertyName}: ${
              error instanceof Error ? error.message : String(error)
            }`,
          )
        }
      }
    }
    assertOpenApiPublicSchemaLeakSafe(entryValue, `${routePath}.${key}`)
  }
}

const check = async (
  layer: MonitorLayer,
  name: string,
  run: () => Promise<string> | string,
): Promise<BoundaryMonitorCheck> => {
  try {
    return { layer, name, ok: true, detail: await run() }
  } catch (error) {
    return {
      layer,
      name,
      ok: false,
      detail: error instanceof Error ? error.message : String(error),
    }
  }
}

export const checkV135BoundarySurfaceInventoryMonitor = (
  options: GenerateV135BoundarySurfaceInventoryOptions = {},
): string => {
  const failures = checkV135BoundarySurfaceInventoryArtifacts(options)
  if (failures.length > 0) {
    throw new Error(failures.join("; "))
  }
  return "v1.35 boundary surface inventory artifacts are current"
}

export const checkV135AccountProviderEntryProofMonitor = (): string => {
  const failures = checkV135AccountProviderEntryProofArtifacts()
  if (failures.length > 0) {
    throw new Error(failures.join("; "))
  }
  return "v1.35 account provider entry proof artifacts are current"
}

export const checkV136CompetitionPolicyMonitor = (
  options: GenerateV136CompetitionSurfaceInventoryOptions = {},
): string => {
  const monitorOptions: GenerateV136CompetitionSurfaceInventoryOptions = {
    ...options,
    suppressions: [
      ...createV136CompetitionPolicyPhase249ScanSuppressions({
        includePostureDeferrals: options.rows === undefined,
        repoRoot: options.repoRoot,
      }),
      ...(options.suppressions ?? []),
    ],
  }
  const failures = [
    ...checkV136CompetitionSurfaceInventoryArtifacts(monitorOptions),
    ...checkV136CompetitionPolicyScan(monitorOptions),
  ]
  if (failures.length > 0) {
    throw new Error(failures.join("; "))
  }
  return "v1.36 competition policy artifacts are current"
}

const checkOpenApiContract = (): string => {
  const artifact = readJson<OpenApiArtifact>(openApiArtifactPath)
  if (artifact.openapi !== "3.1.0") {
    throw new Error(`OpenAPI version drifted to ${artifact.openapi}`)
  }
  if (artifact.info.version !== "service-api-v1.8") {
    throw new Error(
      `service artifact version drifted to ${artifact.info.version}`,
    )
  }

  const artifactPaths = new Set(Object.keys(artifact.paths))
  for (const route of Object.values(SERVICE_API_ROUTES)) {
    const inArtifact = artifactPaths.has(route.path)
    if (route.privacyClass === "public" && !inArtifact) {
      throw new Error(`public route missing from OpenAPI artifact: ${route.id}`)
    }
    if (route.privacyClass !== "public" && inArtifact) {
      throw new Error(
        `non-public route exposed in OpenAPI artifact: ${route.id}`,
      )
    }
    const operation = artifact.paths[route.path]?.[route.method.toLowerCase()]
    if (
      route.privacyClass === "public" &&
      operation?.["x-route-id"] !== route.id
    ) {
      throw new Error(`route id drift for ${route.id}`)
    }
  }

  const serialized = JSON.stringify(artifact)
  assertOpenApiPublicSchemaLeakSafe(artifact)
  for (const marker of forbiddenPublicArtifactStrings) {
    if (serialized.includes(marker)) {
      throw new Error(`OpenAPI artifact contains private marker ${marker}`)
    }
  }
  return `${artifactPaths.size} public OpenAPI paths checked`
}

const checkPublicServiceExamples = (): string => {
  let count = 0
  for (const route of Object.values(SERVICE_API_ROUTES)) {
    if (route.privacyClass !== "public") {
      continue
    }
    for (const example of route.examples) {
      route.response.parse(example)
      assertMonitorPublicPayload(example)
      count += 1
    }
  }
  return `${count} public route examples checked`
}

const checkGoFixtures = (): string => {
  for (const file of [
    "health.json",
    "public-player-page.json",
    "public-ladder-page.json",
    "public-match-set-summary.json",
    "degraded-match-set-summary.json",
    "public-replay-metadata.json",
    "public-replay-evidence.json",
    "public-strategy-page.json",
    "not-found-error.json",
    "forbidden-error.json",
  ]) {
    assertMonitorPublicPayload(readJson(`${goFixtureDir}/${file}`))
  }

  const analytics = readJson<{ summary: unknown }>(
    `${goFixtureDir}/analytics-run-summary.json`,
  )
  assertMonitorPublicPayload(analytics)
  assertAnalyticsPublicSummaryLeakSafe(analytics.summary)
  return "Go public and owner-summary fixtures checked"
}

const checkGoRouteManifest = (): string => {
  const manifest = readJson<GoRouteManifestEntry[]>(
    `${goFixtureDir}/route-manifest.json`,
  )
  const expectedRouteIds = new Set([
    "health",
    "getPublicPlayerPage",
    "getPublicLadderSeason",
    "getPublicMatchSetSummary",
    "getPublicReplayMetadata",
    "getPublicReplayEvidence",
    "getPublicStrategyPage",
    "getAnalyticsRunSummary",
  ])
  const manifestRouteIds = new Set(manifest.map((entry) => entry.id))
  for (const expectedRouteId of expectedRouteIds) {
    if (!manifestRouteIds.has(expectedRouteId)) {
      throw new Error(`Go route manifest missing ${expectedRouteId}`)
    }
  }
  for (const entry of manifest) {
    if (!expectedRouteIds.has(entry.id)) {
      throw new Error(`Go route manifest contains unexpected route ${entry.id}`)
    }
    if (entry.method !== "GET") {
      throw new Error(`Go route ${entry.id} is not read-only: ${entry.method}`)
    }
    const route =
      SERVICE_API_ROUTES[entry.id as keyof typeof SERVICE_API_ROUTES]
    if (!route) {
      throw new Error(`Go route ${entry.id} is not in SERVICE_API_ROUTES`)
    }
    for (const key of [
      "method",
      "path",
      "authScope",
      "privacyClass",
    ] as const) {
      if (entry[key] !== route[key]) {
        throw new Error(`Go route ${entry.id} ${key} drifted`)
      }
    }
    if (entry.authScope === "owner" && entry.requiresBearerToken !== true) {
      throw new Error(`Go owner route ${entry.id} must require bearer token`)
    }
  }
  return `${manifest.length} Go route manifest entries checked`
}

export const validateSelectedGoRouteManifest = (
  manifest: SelectedGoRouteManifest,
): string => {
  if (manifest.schemaVersion !== "v1.16-selected-go-route-manifest") {
    throw new Error("v1.16 selected Go route manifest schema drifted")
  }
  if (manifest.milestone !== "v1.16") {
    throw new Error("v1.16 selected Go route manifest milestone drifted")
  }
  if (manifest.fallbackPolicy !== "no_typescript_backend_fallback") {
    throw new Error("v1.16 selected Go route manifest fallback policy drifted")
  }
  const requiredRouteIds = new Set([
    "health",
    "authSession",
    "createSession",
    "signUp",
    "revokeSession",
    "listStrategyRevisions",
    "createStrategyRevision",
    "getStrategyRevisionSource",
    "forkStarterStrategy",
    "forkAdvancedStrategy",
    "createMatchSet",
    "getPublicStrategyPage",
    "getPublicPlayerPage",
    "getPublicLadderSeason",
    "getPublicMatchSetSummary",
    "getPublicReplayMetadata",
    "getPublicReplayEvidence",
  ])
  const routeIds = new Set(manifest.routes.map((route) => route.routeId))
  for (const routeId of requiredRouteIds) {
    if (!routeIds.has(routeId)) {
      throw new Error(`v1.16 selected Go route manifest missing ${routeId}`)
    }
  }
  for (const routeId of routeIds) {
    if (!requiredRouteIds.has(routeId)) {
      throw new Error(
        `v1.16 selected Go route manifest has unexpected route ${routeId}`,
      )
    }
  }
  if (routeIds.size !== manifest.routes.length) {
    throw new Error("v1.16 selected Go route manifest has duplicate route ids")
  }
  const liveBackend = readFileSync(
    path.join(repoRoot, "apps/go-backend/live_backend.go"),
    "utf8",
  )
  for (const route of manifest.routes) {
    if (route.selectedNormal !== true) {
      throw new Error(`${route.routeId} must be selected normal`)
    }
    if (route.fallbackPolicy !== "no_typescript_backend_fallback") {
      throw new Error(`${route.routeId} fallback policy drifted`)
    }
    if (route.stoppedGoBehavior !== "fail_closed_classified") {
      throw new Error(`${route.routeId} stopped-Go behavior drifted`)
    }
    if (
      route.privacyClass === "owner-private-source" &&
      route.routeId !== "getStrategyRevisionSource"
    ) {
      throw new Error(`${route.routeId} cannot use owner-private-source`)
    }
    const registration = `mux.HandleFunc("${route.method} ${route.goPath}"`
    if (!liveBackend.includes(registration)) {
      throw new Error(`${route.routeId} missing live Go route ${registration}`)
    }
    const nextFile = selectedGoRouteNextFile(route.nextPath)
    if (!existsSync(path.join(repoRoot, nextFile))) {
      throw new Error(`${route.routeId} missing Next route/page ${nextFile}`)
    }
    if (route.nextPath.startsWith("/api/")) {
      const source = readFileSync(path.join(repoRoot, nextFile), "utf8")
      for (const forbidden of [
        "competitiveServer",
        "getCurrentCompetitiveUser",
        "@cowards/persistence",
        "@cowards/service",
      ]) {
        if (source.includes(forbidden)) {
          throw new Error(
            `${route.routeId} selected Next adapter imports ${forbidden}`,
          )
        }
      }
    }
    for (const expected of selectedGoRouteBoundaryTokens(route.routeId)) {
      const source = readFileSync(path.join(repoRoot, nextFile), "utf8")
      if (!source.includes(expected)) {
        throw new Error(
          `${route.routeId} selected Next route/page missing boundary token ${expected}`,
        )
      }
    }
    assertMonitorPublicPayload({
      routeId: route.routeId,
      routeFamily: route.routeFamily,
      method: route.method,
      goPath: route.goPath,
      nextPath: route.nextPath,
      authScope: route.authScope,
      privacyClass: route.privacyClass,
      fallbackPolicy: route.fallbackPolicy,
      stoppedGoBehavior: route.stoppedGoBehavior,
      nonNormalClassification: route.nonNormalClassification,
    })
  }
  for (const excluded of [
    "Workshop",
    "broader ladder",
    "governance",
    "owner-debug",
    "test-support",
    "rollback",
    "migrations",
    "runtime service replacement",
  ]) {
    if (
      !manifest.explicitlyOutOfScope.some((item) => item.includes(excluded))
    ) {
      throw new Error(
        `v1.16 selected Go route manifest missing out-of-scope ${excluded}`,
      )
    }
  }
  return `${manifest.routes.length} v1.16 selected Go routes checked`
}

const selectedGoRouteNextFile = (nextPath: string): string => {
  const relative = nextPath.startsWith("/") ? nextPath.slice(1) : nextPath
  if (relative.startsWith("api/")) {
    return path.join("apps/web/app", relative, "route.ts")
  }
  return path.join("apps/web/app", relative, "page.tsx")
}

const selectedGoRouteBoundaryTokens = (routeId: string): readonly string[] => {
  switch (routeId) {
    case "health":
      return ["COWARDS_NO_TYPESCRIPT_BACKEND", "go_backend_unavailable"]
    case "authSession":
      return ["getAccountSession"]
    case "createSession":
      return ["requireSelectedGoBackendClient", "createSession"]
    case "signUp":
      return ["requireSelectedGoBackendClient", "createAccount"]
    case "revokeSession":
      return ["requireSelectedGoBackendClient", "revokeSession"]
    case "listStrategyRevisions":
      return ["listAccountReadRevisions"]
    case "createStrategyRevision":
      return ["saveAccountRevisionFromRequest"]
    case "getStrategyRevisionSource":
      return ["requireSelectedGoBackendClient", "getStrategyRevisionSource"]
    case "forkStarterStrategy":
      return ["requireSelectedGoBackendClient", "forkStarterStrategy"]
    case "forkAdvancedStrategy":
      return ["requireSelectedGoBackendClient", "forkAdvancedStrategy"]
    case "createMatchSet":
      return ["requireSelectedGoBackendClient", "createMatchSet"]
    case "getPublicStrategyPage":
      return ["getPublicStrategyCard"]
    case "getPublicPlayerPage":
      return ["getPublicPlayerProfile"]
    case "getPublicLadderSeason":
      return ["getPublicLadderSeason"]
    case "getPublicMatchSetSummary":
      return ["getPublicMatchSetResult"]
    case "getPublicReplayMetadata":
      return ["getPublicReplayMetadata"]
    case "getPublicReplayEvidence":
      return ["getMatchReplay"]
    default:
      return []
  }
}

const checkSelectedGoRouteManifest = (): string => {
  const artifact = readJson<SelectedGoRouteManifest>(
    v116SelectedGoRouteManifestPath,
  )
  const expected = JSON.stringify(selectedGoRouteManifest)
  const actual = JSON.stringify(artifact)
  if (actual !== expected) {
    throw new Error("v1.16 selected Go route manifest artifact drifted")
  }
  return validateSelectedGoRouteManifest(artifact)
}

const checkGoPromotionOwnershipManifest = (): string => {
  const manifest = readJson<GoPromotionRouteOwnershipManifest>(
    goPromotionManifestPath,
  )
  if (manifest.milestone !== "v1.12") {
    throw new Error(
      `promotion manifest milestone drifted to ${manifest.milestone}`,
    )
  }
  const selected = manifest.routes.filter((entry) => entry.selectedCandidate)
  if (selected.length > 1) {
    throw new Error("promotion manifest selects more than one route")
  }
  if (
    selected.length === 1 &&
    selected[0]?.routeId !== "getPublicStrategyPage"
  ) {
    throw new Error(`unexpected selected route ${selected[0]?.routeId}`)
  }
  if (
    manifest.decision === "promote-one-route" &&
    manifest.selectedRouteId !== "getPublicStrategyPage"
  ) {
    throw new Error("promote-one-route must select getPublicStrategyPage")
  }
  for (const entry of manifest.routes) {
    if (entry.method !== "GET") {
      throw new Error(`promotion route ${entry.routeId} is not GET`)
    }
    if (entry.privacyClass !== "public" && entry.privacyClass !== "owner") {
      throw new Error(`promotion route ${entry.routeId} privacy drifted`)
    }
    if (entry.fallbackPolicy !== "no_fallback_when_go_selected") {
      throw new Error(
        `promotion route ${entry.routeId} fallback policy drifted`,
      )
    }
    if (entry.rollbackOwner !== "typescript_service") {
      throw new Error(`promotion route ${entry.routeId} rollback owner drifted`)
    }
    assertMonitorPublicPayload({
      routeId: entry.routeId,
      method: entry.method,
      path: entry.path,
      currentOwner: entry.currentOwner,
      promotionStatus: entry.promotionStatus,
      blockedReasons: entry.blockedReasons,
      disallowedScopes: entry.disallowedScopes,
    })
  }
  return `${manifest.routes.length} route ownership entries checked; decision=${manifest.decision}`
}

const checkV113RouteOwnershipManifest = (): string => {
  const manifest = readJson<V113RouteOwnershipManifest>(
    v113RouteOwnershipManifestPath,
  )
  if (manifest.schemaVersion !== "v1.13-route-ownership-manifest") {
    throw new Error("v1.13 ownership manifest schema version drifted")
  }
  if (manifest.milestone !== "v1.13") {
    throw new Error(`v1.13 manifest milestone drifted to ${manifest.milestone}`)
  }
  if (manifest.decision !== "aggressive-go-backend-cutover") {
    throw new Error("v1.13 manifest decision drifted")
  }
  if (
    manifest.typeScriptRole !== "parity_oracle_and_explicit_rollback_reference"
  ) {
    throw new Error("v1.13 TypeScript role drifted")
  }

  const allowedStates = new Set(manifest.allowedPromotionStates)
  for (const state of [
    "go_primary",
    "typescript_primary",
    "typescript_reference",
    "worker_owned",
    "deferred",
    "blocked",
    "rolled_back",
    "evidence_only",
  ]) {
    if (!allowedStates.has(state)) {
      throw new Error(`v1.13 manifest missing allowed state ${state}`)
    }
  }

  const requiredRouteIds = new Set([
    "getPublicStrategyPage",
    "getPublicPlayerPage",
    "getPublicLadderSeason",
    "getPublicMatchSetSummary",
    "getPublicReplayMetadata",
    "authSession",
    "createSession",
    "signUp",
    "revokeSession",
    "listStrategyRevisions",
    "getStrategyRevisionSource",
    "createStrategyRevision",
    "forkStarterStrategy",
    "forkAdvancedStrategy",
    "createMatchSet",
    "workerRuntime",
    "goOwnedMigrations",
  ])
  const routeIds = new Set(manifest.routes.map((entry) => entry.routeId))
  for (const routeId of requiredRouteIds) {
    if (!routeIds.has(routeId)) {
      throw new Error(`v1.13 ownership manifest missing ${routeId}`)
    }
  }

  for (const entry of manifest.routes) {
    if (!allowedStates.has(entry.promotionStatus)) {
      throw new Error(`${entry.routeId} has invalid promotion status`)
    }
    if (
      entry.selectedOwner === "go_backend" &&
      entry.promotionStatus === "typescript_primary"
    ) {
      throw new Error(
        `${entry.routeId} cannot select Go while remaining TypeScript-primary`,
      )
    }
    if (
      entry.promotionStatus === "blocked" &&
      entry.blockedReasons.length === 0
    ) {
      throw new Error(`${entry.routeId} blocked status requires blockers`)
    }
    if (
      entry.routeFamily !== "worker_runtime" &&
      entry.routeFamily !== "deferred" &&
      entry.fallbackPolicy !== "no_fallback_when_go_selected"
    ) {
      throw new Error(`${entry.routeId} fallback policy drifted`)
    }
    if (
      entry.routeFamily !== "worker_runtime" &&
      entry.routeFamily !== "deferred" &&
      entry.selectedOwner !== "go_backend"
    ) {
      throw new Error(`${entry.routeId} selected owner must be Go`)
    }
    if (
      entry.routeFamily === "worker_runtime" &&
      entry.promotionStatus !== "worker_owned"
    ) {
      throw new Error(`${entry.routeId} must remain worker-owned`)
    }
    if (
      entry.routeFamily === "deferred" &&
      entry.promotionStatus !== "deferred"
    ) {
      throw new Error(`${entry.routeId} must remain deferred`)
    }
    if (entry.evidenceRequired.length === 0) {
      throw new Error(`${entry.routeId} missing evidence requirements`)
    }
    if (entry.disallowedScopes.length === 0) {
      throw new Error(`${entry.routeId} missing disallowed scopes`)
    }
  }
  return `${manifest.routes.length} v1.13 ownership entries checked`
}

const checkV114RouteOwnershipManifest = (): string => {
  const manifest = readJson<V113RouteOwnershipManifest>(
    v114RouteOwnershipManifestPath,
  )
  if (manifest.schemaVersion !== "v1.14-route-ownership-manifest") {
    throw new Error("v1.14 ownership manifest schema version drifted")
  }
  if (manifest.milestone !== "v1.14") {
    throw new Error(`v1.14 manifest milestone drifted to ${manifest.milestone}`)
  }
  if (manifest.decision !== "artifact-backed-go-forks-with-runtime-boundary") {
    throw new Error("v1.14 manifest decision drifted")
  }
  if (
    manifest.typeScriptRole !==
    "parity_oracle_and_strategy_runtime_worker_until_later_migration"
  ) {
    throw new Error("v1.14 TypeScript role drifted")
  }
  if (
    manifest.runtimeBoundary?.abiVersion !==
    HISTORICAL_RUNTIME_V114_SEMANTIC_TUPLE.runtimeAbi
  ) {
    throw new Error("v1.14 runtime boundary ABI drifted")
  }
  if (
    manifest.runtimeBoundary?.explicitNonGoals.some((goal) =>
      /Go executes Strategy code|Node vm/.test(goal),
    ) !== true
  ) {
    throw new Error("v1.14 runtime boundary non-goals drifted")
  }
  if (
    manifest.strategyArtifacts?.schemaVersion !==
      "strategy-artifact-manifest-v1.14" ||
    manifest.strategyArtifacts.artifactCount !== 23 ||
    manifest.strategyArtifacts.goConsumptionMode !== "data_only_no_execution"
  ) {
    throw new Error("v1.14 Strategy Artifact manifest metadata drifted")
  }
  const forkRoutes = manifest.routes.filter(
    (entry) =>
      entry.routeId === "forkStarterStrategy" ||
      entry.routeId === "forkAdvancedStrategy",
  )
  if (forkRoutes.length !== 2) {
    throw new Error("v1.14 fork route ownership entries missing")
  }
  const allowedStates = new Set(manifest.allowedPromotionStates)
  for (const entry of manifest.routes) {
    if (!allowedStates.has(entry.promotionStatus)) {
      throw new Error(`${entry.routeId} has invalid v1.14 promotion status`)
    }
    if (
      entry.routeFamily !== "worker_runtime" &&
      entry.routeFamily !== "deferred" &&
      entry.selectedOwner !== "go_backend"
    ) {
      throw new Error(`${entry.routeId} selected owner must remain Go in v1.14`)
    }
    if (
      entry.routeFamily !== "worker_runtime" &&
      entry.routeFamily !== "deferred" &&
      entry.fallbackPolicy !== "no_fallback_when_go_selected"
    ) {
      throw new Error(`${entry.routeId} v1.14 fallback policy drifted`)
    }
    if (
      entry.promotionStatus === "blocked" &&
      entry.blockedReasons.length === 0
    ) {
      throw new Error(`${entry.routeId} blocked status requires blockers`)
    }
    if (entry.evidenceRequired.length === 0) {
      throw new Error(`${entry.routeId} missing v1.14 evidence requirements`)
    }
    if (entry.disallowedScopes.length === 0) {
      throw new Error(`${entry.routeId} missing v1.14 disallowed scopes`)
    }
  }
  for (const entry of forkRoutes) {
    if (
      entry.routeFamily !== "artifact_fork" ||
      entry.selectedOwner !== "go_backend" ||
      entry.promotionStatus !== "go_primary" ||
      entry.blockedReasons.length !== 0 ||
      entry.fallbackPolicy !== "no_fallback_when_go_selected"
    ) {
      throw new Error(`${entry.routeId} v1.14 ownership metadata drifted`)
    }
    for (const scope of [
      "strategy_execution",
      "node_vm_sandbox",
      "runtime_in_web_or_go_process",
      "owner_private_account_source",
    ]) {
      if (!entry.disallowedScopes.includes(scope)) {
        throw new Error(`${entry.routeId} missing disallowed scope ${scope}`)
      }
    }
  }
  return `${manifest.routes.length} v1.14 ownership entries checked; fork routes promoted`
}

const requiredV115SurfaceIds = [
  "publicReads",
  "accountAndExhibitionRoutes",
  "matchJobLifecycle",
  "runtimeExecutionService",
  "matchCompletion",
  "chroniclePersistence",
  "matchSetScoring",
  "publicEvidenceDelivery",
  "workshopAndAdminDeferred",
  "topologyAndPromotionGate",
] as const

const requiredV115PublicOutputForbidden = [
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
  "host paths",
  "DB DSNs",
  "private runtime internals",
] as const

const requiredRuntimeOnlyDisallowedScopes = [
  "db_job_claiming",
  "match_completion",
  "chronicle_persistence",
  "matchset_scoring",
  "product_api_fallback",
] as const

const requiredV116DecisionCoverage = [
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
] as const

const requiredV116FailurePrivacyDenylist = [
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
] as const

const forbiddenRuntimeServiceAuthorityMarkers = [
  "@cowards/persistence",
  "@cowards/service",
  "claimNextMatchJob",
  "completeMatch",
  "recordAttemptFailure",
  "createPostgresChronicleStore",
  "matchset-status",
  "MatchSet scoring",
  "retired TypeScript backend",
] as const

const forbiddenStrategyExecutionOutsideBoundaryMarkers = [
  "@cowards/runtime-js/worker",
  "@cowards/runtime-python",
  "@cowards/runtime-wasm-wasi",
  "packages/runtime-js",
  "packages/runtime-python",
  "packages/runtime-wasm-wasi",
  "createRuntimeFromRevision",
  "createPythonRuntimeFromRevision",
  "runPythonStrategyMethod",
  "python_runtime_host.py",
  "runtimeJsWorkerEntrypoint",
  "node:vm",
  "node:wasi",
  "os/exec",
  'from "vm"',
  "from 'vm'",
  'require("vm")',
  "require('vm')",
] as const

const requiredMixedDbOwnerSurfaceIds = [
  "matchJobLifecycle",
  "matchCompletion",
] as const

export const validateV115LifecycleOwnershipManifest = (
  manifest: V115LifecycleOwnershipManifest,
): string => {
  if (manifest.schemaVersion !== "v1.15-lifecycle-ownership-manifest") {
    throw new Error("v1.15 lifecycle manifest schema version drifted")
  }
  if (manifest.milestone !== "v1.15") {
    throw new Error(`v1.15 lifecycle manifest milestone drifted`)
  }
  if (manifest.decision !== "go-backend-lifecycle-ownership-completion") {
    throw new Error("v1.15 lifecycle manifest decision drifted")
  }
  if (manifest.monitorBaseline.strictOffenses !== 0) {
    throw new Error("v1.15 strict offense baseline drifted")
  }
  if (manifest.monitorBaseline.reportOnlyOffenses !== 29) {
    throw new Error("v1.15 report-only offense baseline drifted")
  }
  if (
    manifest.globalPolicies.fallbackPolicy !==
    "no_silent_typescript_backend_fallback"
  ) {
    throw new Error("v1.15 global fallback policy drifted")
  }
  if (manifest.globalPolicies.mixedDbCompletingOwnersAllowed !== false) {
    throw new Error("v1.15 mixed DB-completing owners must stay forbidden")
  }
  if (
    manifest.globalPolicies.runtimeAbiVersion !==
    HISTORICAL_RUNTIME_V114_SEMANTIC_TUPLE.runtimeAbi
  ) {
    throw new Error("v1.15 runtime ABI drifted")
  }
  if (manifest.globalPolicies.goExecutesStrategyCode !== false) {
    throw new Error("Go must not execute Strategy code in v1.15")
  }
  if (manifest.globalPolicies.nodeVmSecurityBoundaryAllowed !== false) {
    throw new Error("Node vm must not be a v1.15 security boundary")
  }
  if (
    manifest.globalPolicies.productionSandboxPromotionInScope ||
    manifest.globalPolicies.typescriptRuntimeRetirementInScope
  ) {
    throw new Error("v1.15 manifest pulled v1.16 runtime scope into milestone")
  }
  for (const marker of requiredV115PublicOutputForbidden) {
    if (!manifest.publicOutputForbiddenByDefault.includes(marker)) {
      throw new Error(`v1.15 public-output denylist missing ${marker}`)
    }
  }

  const allowedRoles = new Set<V115TypeScriptRole>([
    "frontend",
    "parity_only",
    "rollback_only",
    "test_only",
    "runtime_only",
    "deferred",
  ])
  for (const role of manifest.allowedTypeScriptRoles) {
    if (!allowedRoles.has(role)) {
      throw new Error(`v1.15 manifest has invalid allowed role ${role}`)
    }
  }

  const surfaceById = new Map(
    manifest.surfaces.map((surface) => [surface.surfaceId, surface]),
  )
  for (const surfaceId of requiredV115SurfaceIds) {
    if (!surfaceById.has(surfaceId)) {
      throw new Error(`v1.15 lifecycle manifest missing ${surfaceId}`)
    }
  }

  for (const surface of manifest.surfaces) {
    if (!allowedRoles.has(surface.typeScriptRole)) {
      throw new Error(`${surface.surfaceId} has invalid TypeScript role`)
    }
    if (surface.evidenceRequired.length === 0) {
      throw new Error(`${surface.surfaceId} missing evidence requirements`)
    }
    if (surface.disallowedScopes.length === 0) {
      throw new Error(`${surface.surfaceId} missing disallowed scopes`)
    }
    if (surface.codeReferences.length === 0) {
      throw new Error(`${surface.surfaceId} missing code references`)
    }
    if (
      surface.selectedOwner === "go_backend" &&
      surface.fallbackPolicy !== "no_silent_typescript_backend_fallback"
    ) {
      throw new Error(`${surface.surfaceId} selected Go without no-fallback`)
    }
    if (
      surface.selectedOwner === "go_backend" &&
      surface.rollbackOwner.trim().length === 0
    ) {
      throw new Error(`${surface.surfaceId} selected Go without rollback owner`)
    }
    if (surface.typeScriptRole === "runtime_only") {
      for (const scope of requiredRuntimeOnlyDisallowedScopes) {
        if (!surface.disallowedScopes.includes(scope)) {
          throw new Error(
            `${surface.surfaceId} missing runtime-only prohibition ${scope}`,
          )
        }
      }
    }
    if (
      requiredMixedDbOwnerSurfaceIds.includes(
        surface.surfaceId as (typeof requiredMixedDbOwnerSurfaceIds)[number],
      ) &&
      !surface.disallowedScopes.includes("mixed_db_completing_owners")
    ) {
      throw new Error(`${surface.surfaceId} missing mixed DB owner prohibition`)
    }
    if (
      surface.surfaceId !== "workshopAndAdminDeferred" &&
      surface.disallowedScopes.includes("mixed_db_completing_owners") &&
      manifest.globalPolicies.mixedDbCompletingOwnersAllowed
    ) {
      throw new Error(`${surface.surfaceId} allows mixed DB owners`)
    }
  }

  const runtimeSurface = surfaceById.get("runtimeExecutionService")
  if (runtimeSurface?.typeScriptRole !== "runtime_only") {
    throw new Error("runtimeExecutionService must stay runtime_only")
  }
  if (runtimeSurface.selectedOwner !== "typescript_runtime_service") {
    throw new Error("runtimeExecutionService selected owner drifted")
  }

  for (const surfaceId of [
    "matchJobLifecycle",
    "matchCompletion",
    "chroniclePersistence",
    "matchSetScoring",
    "publicEvidenceDelivery",
  ]) {
    const surface = surfaceById.get(surfaceId)
    if (surface?.selectedOwner !== "go_backend") {
      throw new Error(`${surfaceId} must select Go backend in v1.15`)
    }
  }

  assertMonitorPublicPayload({
    schemaVersion: manifest.schemaVersion,
    milestone: manifest.milestone,
    decision: manifest.decision,
    globalPolicies: manifest.globalPolicies,
    surfaces: manifest.surfaces.map((surface) => ({
      surfaceId: surface.surfaceId,
      surfaceKind: surface.surfaceKind,
      capability: surface.capability,
      currentOwner: surface.currentOwner,
      selectedOwner: surface.selectedOwner,
      typeScriptRole: surface.typeScriptRole,
      fallbackPolicy: surface.fallbackPolicy,
      rollbackOwner: surface.rollbackOwner,
      stoppedGoBehavior: surface.stoppedGoBehavior,
      stoppedRuntimeBehavior: surface.stoppedRuntimeBehavior,
      evidenceRequired: surface.evidenceRequired,
      disallowedScopes: surface.disallowedScopes,
    })),
  })

  return `${manifest.surfaces.length} v1.15 lifecycle ownership surfaces checked`
}

const checkV115LifecycleOwnershipManifest = (): string =>
  validateV115LifecycleOwnershipManifest(
    readJson<V115LifecycleOwnershipManifest>(
      v115LifecycleOwnershipManifestPath,
    ),
  )

export const validateV116RuntimeServiceBoundaryArtifact = (
  artifact: unknown,
): string => {
  const root = requireRecord(artifact, "v1.16 runtime boundary artifact")
  if (root.schemaVersion !== "v1.16-runtime-service-boundary") {
    throw new Error("v1.16 runtime boundary schema version drifted")
  }

  const service = requireRecord(
    root.strategyExecutionService,
    "strategyExecutionService",
  )
  if (
    service.publicName !== "Strategy Execution Service / Runtime Broker" ||
    service.futureBrokerReady !== true
  ) {
    throw new Error("Strategy Execution Service / Runtime Broker name drifted")
  }

  const implementation = requireRecord(
    root.currentImplementation,
    "currentImplementation",
  )
  if (implementation.label !== "isolated JS/TS runtime service") {
    throw new Error("current runtime implementation label drifted")
  }
  if (implementation.notBackend !== true) {
    throw new Error("current runtime implementation must be not a backend")
  }
  if (implementation.notFinalRuntimeBroker !== true) {
    throw new Error("current runtime implementation must not be final broker")
  }

  const transport = requireRecord(root.transport, "transport")
  if (
    transport.currentBinding !== "HTTP+JSON" ||
    transport.transportNeutralContract !== true
  ) {
    throw new Error("v1.16 transport binding drifted")
  }

  const runtimeAbi = requireRecord(root.runtimeAbi, "runtimeAbi")
  if (
    runtimeAbi.serviceContractVersion !==
    HISTORICAL_RUNTIME_EXECUTION_SERVICE_V1_16.runtimeServiceVersion
  ) {
    throw new Error("runtime execution service contract version drifted")
  }
  if (
    runtimeAbi.strategyRuntimeAbiVersion !==
    HISTORICAL_RUNTIME_V114_SEMANTIC_TUPLE.runtimeAbi
  ) {
    throw new Error("runtime ABI version drifted")
  }
  if (runtimeAbi.languageSpecificShortcutsAllowed !== false) {
    throw new Error("language-specific shortcut contracts must stay forbidden")
  }

  const authority = requireRecord(root.authority, "authority")
  const disallowed = stringArray(authority.disallowed, "authority.disallowed")
  for (const scope of [
    "claim-jobs",
    "complete-matches",
    "persist-chronicles",
    "refresh-matchset-scoring",
    "serve-product-api-routes",
    "read-web-session-state",
    "deliver-public-evidence",
    "fallback-to-retired-typescript-backend",
  ]) {
    if (!disallowed.includes(scope)) {
      throw new Error(`runtime authority missing prohibition ${scope}`)
    }
  }

  const artifactPolicy = requireRecord(
    root.submissionArtifactPolicy,
    "submissionArtifactPolicy",
  )
  if (
    artifactPolicy.executeImmutableRevisionsOnly !== true ||
    artifactPolicy.goAndWebApiMayImportEvaluateTranspileOrExecuteStrategySource !==
      false
  ) {
    throw new Error("runtime submission artifact policy drifted")
  }

  const failurePrivacy = requireRecord(root.failurePrivacy, "failurePrivacy")
  const denylist = stringArray(
    failurePrivacy.privateDenylist,
    "failurePrivacy.privateDenylist",
  )
  for (const marker of requiredV116FailurePrivacyDenylist) {
    if (!denylist.includes(marker)) {
      throw new Error(`v1.16 failure privacy denylist missing ${marker}`)
    }
  }
  if (failurePrivacy.successResultPrivacy !== "internal_runtime_result") {
    throw new Error("runtime success privacy marker drifted")
  }

  const noFallback = requireRecord(root.noFallback, "noFallback")
  if (
    noFallback.runtimeFailureMayFallbackToRetiredTypeScriptBackend !== false ||
    noFallback.goMustClassifyRuntimeFailure !== true ||
    noFallback.webApiMayExecuteStrategySourceOnFailure !== false
  ) {
    throw new Error("runtime no-fallback policy drifted")
  }

  const nonPromotion = requireRecord(root.nonPromotion, "nonPromotion")
  for (const [key, value] of Object.entries(nonPromotion)) {
    if (value !== false) {
      if (key === "nodeWasiAcceptedAsSandbox") {
        throw new Error("node:wasi must not be accepted as a Strategy sandbox")
      }
      throw new Error(`deferred runtime idea promoted: ${key}`)
    }
  }

  const decisions = stringArray(root.decisionCoverage, "decisionCoverage")
  for (const decision of requiredV116DecisionCoverage) {
    if (!decisions.includes(decision)) {
      throw new Error(`v1.16 runtime boundary missing ${decision}`)
    }
  }

  const publicArtifactPolicy = requireRecord(
    root.publicArtifactPolicy,
    "publicArtifactPolicy",
  )
  if (
    publicArtifactPolicy.containsRealTokensDsnsOrHostSecrets !== false ||
    publicArtifactPolicy.privateStrategyMaterialIncluded !== false
  ) {
    throw new Error("v1.16 runtime artifact public-safety policy drifted")
  }

  return `${service.publicName} ${runtimeAbi.serviceContractVersion} boundary checked`
}

const checkV116RuntimeServiceBoundaryArtifact = (): string =>
  validateV116RuntimeServiceBoundaryArtifact(
    readJson(v116RuntimeServiceBoundaryArtifactPath),
  )

const requiredV116WorkerRollbackStates = [
  "queued_jobs",
  "running_jobs",
  "expired_leases",
  "retries",
  "exhausted_failures",
  "incomplete_matchsets",
  "scoring_public_evidence",
  "stopped_go",
  "stopped_runtime_service",
] as const

const forbiddenWorkerArtifactStringMarkers = forbiddenWorkerArtifactStrings.map(
  (marker) => marker.toLowerCase(),
)

const forbiddenWorkerArtifactKeyMarkers = new Set(
  [
    "strategySource",
    "strategy_source",
    "strategyMemory",
    "strategy_memory",
    "soldierMemory",
    "soldier_memory",
    "objectivePayload",
    "objective_payload",
    "ownerDebug",
    "owner_debug",
    "owner-debug",
    "rawAwarenessGrid",
    "awarenessGrid",
    "database_url",
    "databaseUrl",
    "DATABASE_URL",
    "dsn",
    "dbDsn",
    "source",
    "sourceText",
    "session",
    "accessToken",
    "access_token",
    "token",
    "tokens",
    "hostPath",
    "privateRuntimeInternals",
    "stack",
    "stackTrace",
    "stderr",
  ].map((marker) => marker.toLowerCase().replace(/[-_]/g, "")),
)

const assertArtifactPrivacyLeakSafe = (
  value: unknown,
  pathLabel = "$",
): void => {
  if (Array.isArray(value)) {
    value.forEach((item, index) =>
      assertArtifactPrivacyLeakSafe(item, `${pathLabel}[${index}]`),
    )
    return
  }
  if (value === null || typeof value !== "object") {
    if (typeof value === "string") {
      const lowerValue = value.toLowerCase()
      for (const marker of forbiddenWorkerArtifactStringMarkers) {
        if (lowerValue.includes(marker)) {
          throw new Error(
            `artifact privacy marker ${marker} found at ${pathLabel}`,
          )
        }
      }
    }
    return
  }

  for (const [key, nested] of Object.entries(value)) {
    const normalizedKey = key.toLowerCase().replace(/[-_]/g, "")
    if (forbiddenWorkerArtifactKeyMarkers.has(normalizedKey)) {
      throw new Error(`artifact private field ${key} found at ${pathLabel}`)
    }
    assertArtifactPrivacyLeakSafe(nested, `${pathLabel}.${key}`)
  }
}

export const validateV116TypeScriptWorkerQuarantineArtifact = (
  artifact: unknown,
): string => {
  const root = requireRecord(artifact, "v1.16 TypeScript worker quarantine")
  assertArtifactPrivacyLeakSafe(root)
  if (root.schemaVersion !== "v1.16-typescript-worker-quarantine") {
    throw new Error("v1.16 TypeScript worker quarantine schema drifted")
  }
  if (root.milestone !== "v1.16" || root.phase !== "106") {
    throw new Error("v1.16 TypeScript worker quarantine phase drifted")
  }

  const policies = requireRecord(root.globalPolicies, "globalPolicies")
  if (policies.mixedGoAndTypeScriptOwnersAllowed !== false) {
    throw new Error("mixed Go and TypeScript owners must stay forbidden")
  }
  if (policies.normalTypeScriptWorkerAllowed !== false) {
    throw new Error("normal TypeScript worker startup must stay forbidden")
  }
  if (policies.requiredWorkerPurpose !== "rollback") {
    throw new Error("rollback worker purpose requirement drifted")
  }
  const allowedPurposes = stringArray(
    policies.allowedTypeScriptWorkerPurposes,
    "globalPolicies.allowedTypeScriptWorkerPurposes",
  )
  for (const purpose of ["rollback", "test", "parity"]) {
    if (!allowedPurposes.includes(purpose)) {
      throw new Error(`worker quarantine missing purpose ${purpose}`)
    }
  }

  const rollbackStates = requireRecord(root.rollbackStates, "rollbackStates")
  for (const state of requiredV116WorkerRollbackStates) {
    if (!isRecord(rollbackStates[state])) {
      throw new Error(`rollback artifact missing ${state}`)
    }
  }

  const ownership = requireRecord(root.ownership, "ownership")
  if (
    ownership.normalOwner !== "go" ||
    ownership.typeScriptRole !== "rollback_test_parity_only" ||
    ownership.singleOwnerRequired !== true
  ) {
    throw new Error("TypeScript worker ownership contract drifted")
  }

  const sourceChecks = stringArray(root.sourceChecks, "sourceChecks")
  for (const marker of [
    "assertTypeScriptWorkerEntrypointAllowed",
    "@cowards/persistence/quarantine-lifecycle",
    "COWARDS_TYPESCRIPT_WORKER_PURPOSE",
  ]) {
    if (!sourceChecks.includes(marker)) {
      throw new Error(`worker quarantine source check missing ${marker}`)
    }
  }

  return "v1.16 TypeScript worker quarantine single owner rollback contract checked"
}

const checkV116TypeScriptWorkerQuarantineArtifact = (): string =>
  validateV116TypeScriptWorkerQuarantineArtifact(
    readJson(v116TypeScriptWorkerQuarantineArtifactPath),
  )

const requiredFinalLabelCapabilityGroups = [
  "Workshop",
  "ladder",
  "governance-admin",
  "owner-debug",
  "test-support",
  "fixture",
  "parity",
  "rollback",
  "runtime-service",
  "runtime-adapter",
  "frontend-only",
] as const

const requiredFinalLabelRoles = [
  "deferred",
  "fixture-only",
  "frontend-only",
  "parity-only",
  "quarantined",
  "rollback-only",
  "runtime-adapter",
  "runtime-service",
  "test-only",
] as const

const allowedFinalSurfaceLabels = new Set([
  "deferred-account-private-source",
  "deferred-governance-admin-mutation",
  "deferred-ladder-mutation",
  "deferred-service-support",
  "deferred-workshop-analytics-rerun",
  "deferred-workshop-export",
  "deferred-workshop-private-source",
  "deferred-workshop-profile-save",
  "deferred-workshop-runtime-support",
  "deferred-workshop-test-launch",
  "deferred-workshop-ui",
  "deferred-workshop-validation",
  "fixture-only",
  "frontend-go-adapter",
  "frontend-go-private-source-adapter",
  "parity-reference",
  "private-owner-debug-replay",
  "quarantined-lifecycle",
  "rollback-only",
  "runtime-adapter-execution-boundary",
  "runtime-service-execution-boundary",
  "test-only",
  "test-support-route",
] as const)

const allowedFinalPrivacyClasses = new Set([
  "admin-private",
  "deferred-private-support",
  "fixture-public-redacted",
  "frontend-public-or-session-redacted",
  "internal-runtime-redacted",
  "owner-private-replay-debug",
  "owner-private-source",
  "owner-private-source-through-go",
  "owner-private-workshop",
  "parity-reference-not-public",
  "quarantined-private",
  "rollback-diagnostics-redacted",
  "session-or-public-redacted",
  "test-diagnostics-redacted",
  "test-only",
] as const)

const allowedFinalPublicOutputPrivacy = new Set([
  "not-public-output",
  "owner-private",
  "public-redacted",
] as const)

const requiredV116PathSemanticLabels = new Map(
  Object.entries({
    "packages/persistence/src/workshop.ts": {
      surfaceLabel: "deferred-workshop-runtime-support",
      capabilityGroup: "Workshop",
      taxonomyRole: "deferred",
      privacyClass: "owner-private-workshop",
      publicOutputPrivacy: "owner-private",
    },
    "packages/persistence/src/ladder.ts": {
      surfaceLabel: "deferred-ladder-mutation",
      capabilityGroup: "ladder",
      taxonomyRole: "deferred",
      privacyClass: "session-or-public-redacted",
      publicOutputPrivacy: "not-public-output",
    },
    "packages/persistence/src/governance.ts": {
      surfaceLabel: "deferred-governance-admin-mutation",
      capabilityGroup: "governance-admin",
      taxonomyRole: "deferred",
      privacyClass: "admin-private",
      publicOutputPrivacy: "not-public-output",
    },
  }),
)

export const validateV116FinalTypeScriptSurfaceLabels = (
  artifact: unknown,
): string => {
  const root = requireRecord(artifact, "v1.16 final TypeScript surface labels")
  if (root.schemaVersion !== "v1.16-final-typescript-surface-labels") {
    throw new Error("final TypeScript surface labels schema drifted")
  }
  if (root.milestone !== "v1.16" || root.phase !== "107") {
    throw new Error("final TypeScript surface labels phase drifted")
  }

  const policies = requireRecord(root.globalPolicies, "globalPolicies")
  if (policies.normalTypeScriptBackendAllowed !== false) {
    throw new Error("normal TypeScript backend must remain disallowed")
  }
  if (policies.publicOutputPrivacyRequired !== true) {
    throw new Error("public output privacy must remain required")
  }
  if (policies.ownerDebugPublicEvidenceFallbackAllowed !== false) {
    throw new Error(
      "owner-debug public evidence fallback must remain forbidden",
    )
  }
  if (policies.testSupportNormalProductTrafficAllowed !== false) {
    throw new Error("test-support normal product traffic must remain forbidden")
  }

  const inventory = readJson<{ surfaces: readonly unknown[] }>(
    v116TypeScriptBackendInventoryPath,
  )
  const inventoryPaths = new Set(
    inventory.surfaces.map((item) => {
      const surface = requireRecord(item, "inventory surface")
      if (typeof surface.path !== "string" || surface.path.length === 0) {
        throw new Error("inventory surface missing path")
      }
      return surface.path
    }),
  )
  const sourceInventorySurfaceCount = root.sourceInventorySurfaceCount
  if (
    typeof sourceInventorySurfaceCount !== "number" ||
    sourceInventorySurfaceCount !== inventory.surfaces.length
  ) {
    throw new Error("source inventory count drifted")
  }

  const capabilityGroups = requireRecord(
    root.capabilityGroups,
    "capabilityGroups",
  )
  for (const group of requiredFinalLabelCapabilityGroups) {
    if (
      typeof capabilityGroups[group] !== "number" ||
      capabilityGroups[group] <= 0
    ) {
      throw new Error(`missing capability group ${group}`)
    }
  }
  const roleCounts = requireRecord(root.roleCounts, "roleCounts")
  for (const role of requiredFinalLabelRoles) {
    if (typeof roleCounts[role] !== "number" || roleCounts[role] <= 0) {
      throw new Error(`missing taxonomy role ${role}`)
    }
  }

  const decisions = stringArray(
    root.phase107DecisionCoverage,
    "phase107DecisionCoverage",
  )
  for (const decision of [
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
  ]) {
    if (!decisions.includes(decision)) {
      throw new Error(`final labels missing decision ${decision}`)
    }
  }

  if (!Array.isArray(root.surfaces)) {
    throw new Error("final labels surfaces must be an array")
  }
  if (root.surfaces.length !== inventory.surfaces.length) {
    throw new Error("source inventory count does not match final label rows")
  }
  const seen = new Set<string>()
  for (const item of root.surfaces) {
    const surface = requireRecord(item, "surface")
    const pathValue = surface.path
    const taxonomyRole = surface.taxonomyRole
    const surfaceLabel = surface.surfaceLabel
    if (typeof pathValue !== "string" || pathValue.length === 0) {
      throw new Error("surface missing path")
    }
    if (seen.has(pathValue)) {
      throw new Error(`duplicate final label path ${pathValue}`)
    }
    seen.add(pathValue)
    if (!inventoryPaths.has(pathValue)) {
      throw new Error(
        `final label path ${pathValue} is not in source inventory`,
      )
    }
    if (typeof taxonomyRole !== "string") {
      throw new Error(`${pathValue} missing taxonomy role`)
    }
    if (
      !(requiredFinalLabelRoles as readonly string[]).includes(taxonomyRole)
    ) {
      throw new Error(`${pathValue} has invalid taxonomyRole ${taxonomyRole}`)
    }
    if (taxonomyRole.includes("backend")) {
      throw new Error(`${pathValue} claims normal TypeScript backend role`)
    }
    if (typeof surfaceLabel !== "string" || surfaceLabel.length === 0) {
      throw new Error(`${pathValue} missing surface label`)
    }
    if (!allowedFinalSurfaceLabels.has(surfaceLabel as never)) {
      throw new Error(`${pathValue} has invalid surfaceLabel ${surfaceLabel}`)
    }
    const capabilityGroup = surface.capabilityGroup
    if (typeof capabilityGroup !== "string" || capabilityGroup.length === 0) {
      throw new Error(`${pathValue} missing capabilityGroup`)
    }
    if (typeof capabilityGroups[capabilityGroup] !== "number") {
      throw new Error(
        `${pathValue} has invalid capabilityGroup ${capabilityGroup}`,
      )
    }
    for (const field of [
      "owner",
      "reason",
      "risk",
      "privacyClass",
      "gate",
      "futureMigration",
      "monitorStatus",
    ]) {
      if (
        typeof surface[field] !== "string" ||
        surface[field].trim().length === 0
      ) {
        throw new Error(`${pathValue} missing ${field}`)
      }
    }
    const privacyClass = String(surface.privacyClass)
    if (!allowedFinalPrivacyClasses.has(privacyClass as never)) {
      throw new Error(`${pathValue} has invalid privacyClass ${privacyClass}`)
    }
    const publicOutputPrivacy = surface.publicOutputPrivacy
    if (
      typeof publicOutputPrivacy !== "string" ||
      !allowedFinalPublicOutputPrivacy.has(publicOutputPrivacy as never)
    ) {
      throw new Error(
        `${pathValue} has invalid publicOutputPrivacy ${String(publicOutputPrivacy)}`,
      )
    }
    const semanticExpectation = requiredV116PathSemanticLabels.get(pathValue)
    if (semanticExpectation) {
      for (const [field, expected] of Object.entries(semanticExpectation)) {
        if (surface[field] !== expected) {
          throw new Error(
            `${pathValue} semantic label drift: ${field} must be ${expected}`,
          )
        }
      }
    }
    if (
      surface.selectedNormal === true &&
      taxonomyRole !== "frontend-only" &&
      taxonomyRole !== "runtime-service" &&
      taxonomyRole !== "runtime-adapter"
    ) {
      throw new Error(
        `${pathValue} selectedNormal is not allowed for ${taxonomyRole}`,
      )
    }
    if (surface.normalBackendAuthority !== false) {
      throw new Error(`${pathValue} must not claim backend authority`)
    }
    if (
      taxonomyRole === "deferred" &&
      (String(surface.gate).trim().length === 0 ||
        String(surface.futureMigration).trim().length === 0 ||
        String(surface.owner).trim().length === 0 ||
        String(surface.risk).trim().length === 0 ||
        String(surface.privacyClass).trim().length === 0 ||
        String(surface.monitorStatus).trim().length === 0)
    ) {
      throw new Error(`${pathValue} deferred row missing monitor metadata`)
    }
    if (surfaceLabel === "private-owner-debug-replay") {
      const combined = `${surface.gate} ${surface.futureMigration} ${surface.selectedNormalJustification}`
      if (
        !/PLAYWRIGHT_TEST|NODE_ENV=test|COWARDS_ENABLE_OWNER_DEBUG_REPLAY/.test(
          combined,
        )
      ) {
        throw new Error(`${pathValue} owner-debug missing enablement gates`)
      }
      if (!/COWARDS_OWNER_DEBUG_REQUESTER_PLAYER_ID/.test(combined)) {
        throw new Error(
          `${pathValue} owner-debug missing requester identity gate`,
        )
      }
      if (
        !/owner authorization|persisted owner authorization|owner/.test(
          combined,
        )
      ) {
        throw new Error(`${pathValue} owner-debug missing owner authorization`)
      }
      if (
        !/fallback|public replay evidence|public evidence/.test(combined) ||
        surface.noPublicFallback !== true
      ) {
        throw new Error(
          `${pathValue} owner-debug public fallback policy missing`,
        )
      }
    }
    if (surfaceLabel === "test-support-route") {
      const gate = String(surface.gate)
      if (
        !/PLAYWRIGHT_TEST|NODE_ENV=test|test-support/.test(gate) ||
        !/404|normal product runtime/.test(gate)
      ) {
        throw new Error(`${pathValue} test-support gate is insufficient`)
      }
    }
    if (surfaceLabel === "fixture-only") {
      const gate = String(surface.gate)
      if (
        !/PLAYWRIGHT_TEST|NODE_ENV=test|COWARDS_ENABLE_REPLAY_FIXTURES|fixture env gate/.test(
          gate,
        ) ||
        !/normal product traffic|product traffic/.test(gate)
      ) {
        throw new Error(`${pathValue} fixture gate is insufficient`)
      }
    }
    try {
      assertPublicOutputLeakSafe(
        {
          surfaceLabel: surface.surfaceLabel,
          capabilityGroup: surface.capabilityGroup,
          taxonomyRole: surface.taxonomyRole,
          publicOutputPrivacy: surface.publicOutputPrivacy,
          owner: surface.owner,
          reason: surface.reason,
          risk: surface.risk,
          privacyClass: surface.privacyClass,
          gate: surface.gate,
          futureMigration: surface.futureMigration,
          monitorStatus: surface.monitorStatus,
          selectedNormalJustification: surface.selectedNormalJustification,
        },
        `${pathValue} shareable label fields`,
      )
      assertMonitorPublicPayload(surface.publicOutputExample ?? {})
    } catch (error) {
      throw new Error(
        `${pathValue} public output/shareable label leak: ${
          error instanceof Error ? error.message : String(error)
        }`,
      )
    }
  }
  for (const inventoryPath of inventoryPaths) {
    if (!seen.has(inventoryPath)) {
      throw new Error(
        `source inventory path ${inventoryPath} missing final label`,
      )
    }
  }

  return `${root.surfaces.length} final TypeScript surface labels checked`
}

const checkV116FinalTypeScriptSurfaceLabels = (): string =>
  validateV116FinalTypeScriptSurfaceLabels(
    readJson(v116FinalTypeScriptSurfaceLabelsPath),
  )

const checkTypeScriptWorkerQuarantineSource = (): string => {
  const indexSource = readFileSync(
    path.join(repoRoot, "apps/worker/src/index.ts"),
    "utf8",
  )
  const runnerSource = readFileSync(
    path.join(repoRoot, "apps/worker/src/runner.ts"),
    "utf8",
  )
  const persistenceRoot = readFileSync(
    path.join(repoRoot, "packages/persistence/src/index.ts"),
    "utf8",
  )
  const persistenceQuarantine = readFileSync(
    path.join(repoRoot, "packages/persistence/src/quarantine-lifecycle.ts"),
    "utf8",
  )
  const persistencePackage = readJson<{ exports?: Record<string, string> }>(
    "packages/persistence/package.json",
  )
  const serviceSource = readFileSync(
    path.join(repoRoot, "packages/service/src/index.ts"),
    "utf8",
  )
  const competitionSource = readFileSync(
    path.join(repoRoot, "packages/persistence/src/competition.ts"),
    "utf8",
  )
  const replayPageSource = readFileSync(
    path.join(repoRoot, "apps/web/app/matches/[matchId]/replay/page.tsx"),
    "utf8",
  )
  const replayServerSource = readFileSync(
    path.join(repoRoot, "apps/web/app/matches/server.ts"),
    "utf8",
  )

  if (indexSource.includes("TypeScriptWorkerRetiredError")) {
    if (
      !indexSource.includes("assertTypeScriptWorkerEntrypointAllowed") ||
      indexSource.includes("createDatabasePool") ||
      indexSource.includes("runWorkerOnce(") ||
      indexSource.includes("runWorkerLoop(")
    ) {
      throw new Error(
        "retired worker entrypoint regained lifecycle reachability",
      )
    }
    return "worker entrypoint is permanently retired before lifecycle setup"
  }

  const guardIndex = indexSource.indexOf(
    "assertTypeScriptWorkerEntrypointAllowed",
  )
  const poolIndex = indexSource.indexOf("const pool = createDatabasePool")
  if (guardIndex < 0 || poolIndex < 0 || guardIndex > poolIndex) {
    throw new Error("worker entrypoint guard must run before pool creation")
  }
  if (!indexSource.includes("COWARDS_TYPESCRIPT_WORKER_PURPOSE")) {
    throw new Error("worker entrypoint must document purpose env gate")
  }
  if (
    runnerSource.includes("explicitly selected as lifecycle owner") ||
    runnerSource.includes("allows normal TypeScript job ownership")
  ) {
    throw new Error("runner still contains normal TypeScript owner language")
  }
  if (
    !runnerSource.includes("@cowards/persistence/quarantine-lifecycle") ||
    runnerSource.includes("@cowards/persistence/jobs") ||
    runnerSource.includes("@cowards/persistence/complete-match")
  ) {
    throw new Error(
      "worker must import lifecycle helpers from quarantine subpath",
    )
  }
  for (const symbol of [
    "jobs",
    "complete-match",
    "chronicle-store",
    "matchset-status",
    "matchset-service",
    "competition",
  ]) {
    if (persistenceRoot.includes(`"./${symbol}.js"`)) {
      throw new Error(`normal persistence root exports ${symbol}`)
    }
  }
  if (
    persistencePackage.exports?.["./chronicle-store"] !== undefined ||
    persistencePackage.exports?.["./quarantine-lifecycle"] !==
      "./src/quarantine-lifecycle.ts"
  ) {
    throw new Error("persistence package quarantine lifecycle export drifted")
  }
  if (
    !persistenceQuarantine.includes("createPostgresChronicleStore") ||
    !persistenceQuarantine.includes("createChronicleMetadata")
  ) {
    throw new Error(
      "Chronicle persistence must be exported only via quarantine",
    )
  }
  if (
    !replayPageSource.includes('from "../../server.js"') ||
    !replayServerSource.includes("@cowards/persistence/quarantine-lifecycle")
  ) {
    throw new Error(
      "selected replay page import chain must expose quarantined Chronicle boundary",
    )
  }
  if (
    replayServerSource.includes("@cowards/persistence/chronicle-store") ||
    replayServerSource.includes('from "@cowards/persistence"')
  ) {
    throw new Error("replay server bypasses Chronicle quarantine boundary")
  }
  if (
    !serviceSource.includes("COWARDS_LOCAL_SERVICE_ROLE") ||
    !serviceSource.includes("selectedNormalBackend: false")
  ) {
    throw new Error("@cowards/service missing non-normal role metadata")
  }
  if (
    !competitionSource.includes("TYPESCRIPT_COMPETITION_PERSISTENCE_ROLE") ||
    !competitionSource.includes("createManualExhibitionMatchSet") ||
    !competitionSource.includes("buildPublicMatchSetResultDto")
  ) {
    throw new Error("competition persistence missing quarantine role metadata")
  }

  return "worker guard, quarantine import/export boundary, and service labels checked"
}

const checkRuntimeServiceProductionAuthority = (): string => {
  const sourceFiles = listFiles(
    "apps/runtime-service/src",
    (relative) => relative.endsWith(".ts") && !relative.endsWith(".test.ts"),
  )
  const sourceText = sourceFiles
    .map((file) => readFileSync(path.join(repoRoot, file), "utf8"))
    .join("\n")
  const importText = sourceText
    .split("\n")
    .filter((line) => line.trimStart().startsWith("import "))
    .join("\n")
  const packageJson = readJson<{
    dependencies?: Record<string, string>
    devDependencies?: Record<string, string>
  }>("apps/runtime-service/package.json")
  const dependencyNames = new Set([
    ...Object.keys(packageJson.dependencies ?? {}),
    ...Object.keys(packageJson.devDependencies ?? {}),
  ])

  for (const marker of forbiddenRuntimeServiceAuthorityMarkers) {
    if (importText.includes(marker) || dependencyNames.has(marker)) {
      throw new Error(
        `runtime service gained backend authority marker ${marker}`,
      )
    }
  }
  for (const marker of forbiddenRuntimeServiceAuthorityMarkers.filter(
    (marker) =>
      marker !== "@cowards/persistence" && marker !== "@cowards/service",
  )) {
    if (sourceText.includes(marker)) {
      throw new Error(
        `runtime service source contains backend authority ${marker}`,
      )
    }
  }
  return `${sourceFiles.length} runtime-service production files checked`
}

const checkNoStrategyExecutionOutsideRuntimeBoundary = (): string => {
  const files = [
    ...listFiles("apps/go-backend", (relative) => relative.endsWith(".go")),
    ...listFiles(
      "apps/web",
      (relative) =>
        (relative.endsWith(".ts") ||
          relative.endsWith(".tsx") ||
          relative.endsWith(".mjs")) &&
        !relative.endsWith(".test.ts") &&
        !relative.endsWith(".test.tsx"),
    ),
  ]
  for (const file of files) {
    const text = readFileSync(path.join(repoRoot, file), "utf8")
    for (const marker of forbiddenStrategyExecutionOutsideBoundaryMarkers) {
      if (text.includes(marker)) {
        throw new Error(
          `${file} contains forbidden runtime boundary marker ${marker}`,
        )
      }
    }
  }
  return `${files.length} Go/web files checked for no Strategy execution imports`
}

export const checkRuntimeAdapterBridge = (
  bridge: RuntimeAdapterBridge,
): string => {
  const runtime = adapterMetadata[bridge.selector]
  const spec = getStrategyRuntimeAdapterRecord(bridge.specAdapterId)
  if (!spec) {
    throw new Error(`missing spec adapter ${bridge.specAdapterId}`)
  }
  if (spec.readiness !== runtime.productionReadiness) {
    throw new Error(`${bridge.selector} readiness drifted`)
  }
  if (spec.limits.environment !== runtime.runtimeControls.environment) {
    throw new Error(`${bridge.selector} environment limit drifted`)
  }
  if (spec.limits.filesystem !== runtime.runtimeControls.filesystem) {
    throw new Error(`${bridge.selector} filesystem limit drifted`)
  }
  if (spec.limits.network !== runtime.runtimeControls.network) {
    throw new Error(`${bridge.selector} network limit drifted`)
  }
  if (spec.limits.shell !== runtime.runtimeControls.shell) {
    throw new Error(`${bridge.selector} shell limit drifted`)
  }
  if (spec.version !== COMPATIBILITY_VERSIONS.runtimeJs) {
    throw new Error(`${bridge.specAdapterId} version drifted`)
  }
  if (spec.limits.timeoutMs !== 1_000) {
    throw new Error(`${bridge.specAdapterId} timeout limit drifted`)
  }
  if (spec.limits.stdoutBytes !== 256 * 1024) {
    throw new Error(`${bridge.specAdapterId} stdout limit drifted`)
  }
  if (spec.limits.stderrBytes !== 64 * 1024) {
    throw new Error(`${bridge.specAdapterId} stderr limit drifted`)
  }
  if (spec.limits.sourceBytes !== 64 * 1024) {
    throw new Error(`${bridge.specAdapterId} source limit drifted`)
  }
  const isContainerCandidate =
    bridge.specAdapterId === "runtime-js-container-subprocess"
  if (!isContainerCandidate && spec.enabledForNormalPlay !== true) {
    throw new Error(`${bridge.specAdapterId} unexpectedly disabled for JS/TS`)
  }
  if (!isContainerCandidate && spec.countedResultsAllowed !== true) {
    throw new Error(
      `${bridge.specAdapterId} unexpectedly blocked for counted JS/TS`,
    )
  }
  if (
    isContainerCandidate &&
    (spec.enabledForNormalPlay || spec.countedResultsAllowed)
  ) {
    throw new Error(
      "container runtime must remain non-counted until promotion criteria are satisfied",
    )
  }
  if (spec.isolationPromotionState !== "evidence-only") {
    throw new Error(`${bridge.specAdapterId} isolation promotion state drifted`)
  }
  if (
    bridge.specAdapterId === "runtime-js-container-subprocess" &&
    !spec.isolationPromotionCriteria.includes("required-container-probes")
  ) {
    throw new Error("container runtime missing required probe criteria")
  }
  if (!runtime.runtimeControls.timeout) {
    throw new Error(`${bridge.selector} must expose timeout controls`)
  }
  const metadata = {
    abiVersion: STRATEGY_RUNTIME_ABI_VERSION,
    language: { id: "typescript", version: spec.version },
    adapter: { id: spec.id, version: spec.version },
    package: { mode: "none", entrypoint: "default" },
    requiredCapabilities: [],
    limits: spec.limits,
  } as const
  const semantics = describeStrategyRuntimeProductSemantics(metadata)
  const eligibility = evaluateStrategyRuntimeCountedEligibility(metadata)
  if (eligibility.ok || semantics.countedPlayEligible) {
    throw new Error(
      `${bridge.specAdapterId} promoted without current executable evidence`,
    )
  }
  return `${bridge.selector} -> ${bridge.specAdapterId}`
}

const checkRuntimeAdapters = (): string => {
  for (const bridge of runtimeAdapterBridges) {
    checkRuntimeAdapterBridge(bridge)
  }
  for (const language of SUPPORTED_STRATEGY_LANGUAGES) {
    const adapter = getStrategyRuntimeAdapterRecord(language.defaultAdapterId)
    if (!adapter) {
      throw new Error(`${language.id} missing default adapter`)
    }
    if (
      adapter.runtimeTarget !== language.runtimeTarget ||
      !adapter.supportedLanguageIds.includes(language.id)
    ) {
      throw new Error(`${language.id} default adapter target drifted`)
    }
    if (
      language.countedEligibility === "eligible" &&
      (!language.enabledForNormalPlay ||
        !adapter.enabledForNormalPlay ||
        !adapter.countedResultsAllowed)
    ) {
      throw new Error(`${language.id} counted provider path is disabled`)
    }
    const metadata = {
      abiVersion: STRATEGY_RUNTIME_ABI_VERSION,
      language: { id: language.id, version: language.version },
      adapter: { id: adapter.id, version: adapter.version },
      package: { mode: "none", entrypoint: "default" },
      requiredCapabilities: [],
      limits: adapter.limits,
    } as const
    const semantics = describeStrategyRuntimeProductSemantics(metadata)
    const eligibility = evaluateStrategyRuntimeCountedEligibility(metadata)
    if (eligibility.ok || semantics.countedPlayEligible) {
      throw new Error(
        `${language.id} product semantics promoted without executable evidence`,
      )
    }
  }
  if (
    STRATEGY_RUNTIME_ABI_VERSION !==
    CURRENT_CANONICAL_COMPATIBILITY_TUPLE_RECORD.tuple.runtimeAbi
  ) {
    throw new Error(
      `runtime ABI ${STRATEGY_RUNTIME_ABI_VERSION} split from current tuple ${CURRENT_CANONICAL_COMPATIBILITY_TUPLE_RECORD.tuple.runtimeAbi}`,
    )
  }
  return `${runtimeAdapterBridges.length} JS/TS adapters and ${SUPPORTED_STRATEGY_LANGUAGES.length} supported provider default adapters checked`
}

const checkRuntimeBrokerRegistryArtifact = (): string => {
  const artifactBytes = readFileSync(
    path.join(repoRoot, v117RuntimeBrokerRegistryArtifactPath),
  )
  if (
    createHash("sha256").update(artifactBytes).digest("hex") !==
    v117HistoricalRuntimeBrokerRegistrySha256
  ) {
    throw new Error("v1.17 historical runtime broker registry bytes drifted")
  }
  const artifact = readJson<{
    schemaVersion?: unknown
    baseline?: Record<string, unknown>
    contract?: Record<string, unknown>
    entries?: unknown
  }>(v117RuntimeBrokerRegistryArtifactPath)
  if (artifact.schemaVersion !== RUNTIME_BROKER_REGISTRY_VERSION) {
    throw new Error("v1.17 runtime broker registry schema version drifted")
  }
  if (artifact.baseline?.pythonBackendOwner !== false) {
    throw new Error("v1.17 registry must forbid Python backend ownership")
  }
  if (
    artifact.contract?.strategyRuntimeAbiVersion !==
      HISTORICAL_RUNTIME_V114_SEMANTIC_TUPLE.runtimeAbi ||
    artifact.contract?.selectionPolicy !==
      "exact-language-runtime-adapter-abi-package-match" ||
    artifact.contract?.fallbackPolicy !== "fail-closed-no-js-ts-or-go-fallback"
  ) {
    throw new Error("v1.17 runtime broker contract drifted")
  }
  if (!Array.isArray(artifact.entries)) {
    throw new Error("v1.17 runtime broker registry entries missing")
  }
  for (const rawEntry of artifact.entries) {
    const entry = requireRecord(rawEntry, "v1.17 runtime broker entry")
    if (
      entry.abiVersion !== HISTORICAL_RUNTIME_V114_SEMANTIC_TUPLE.runtimeAbi ||
      entry.countedResultsAllowed !== false
    ) {
      throw new Error("v1.17 historical runtime broker entry drifted")
    }
  }
  return `${artifact.entries.length} immutable v1.17 historical runtime broker registry entries checked`
}

const checkV132SupportedLanguageProviders = (): string => {
  const supportedIds = new Set(
    SUPPORTED_STRATEGY_LANGUAGES.map((entry) => entry.id),
  )
  for (const languageId of STRATEGY_LANGUAGE_IDS) {
    if (!supportedIds.has(languageId)) {
      throw new Error(`supported language registry missing ${languageId}`)
    }
  }
  const providerIds = new Set(
    STRATEGY_LANGUAGE_PROVIDER_REGISTRY.map((provider) => provider.id),
  )
  for (const language of SUPPORTED_STRATEGY_LANGUAGES) {
    const provider = STRATEGY_LANGUAGE_PROVIDER_REGISTRY.find(
      (candidate) => candidate.id === language.providerId,
    )
    const adapter = getStrategyRuntimeAdapterRecord(language.defaultAdapterId)
    if (!provider || !providerIds.has(language.providerId)) {
      throw new Error(`${language.id} missing language provider`)
    }
    if (!adapter) {
      throw new Error(`${language.id} missing runtime adapter`)
    }
    if (
      provider.contractVersion !==
        STRATEGY_LANGUAGE_PROVIDER_CONTRACT_VERSION ||
      provider.runtimeAbiVersion !== STRATEGY_RUNTIME_ABI_VERSION ||
      provider.executionOwner !== "runtime-service" ||
      provider.selectionPolicy !== "runtime-broker-registry" ||
      provider.compatibilityPolicy !== "exact-runtime-metadata-and-provider"
    ) {
      throw new Error(`${language.id} provider contract drifted`)
    }
    if (
      !provider.languageIds.includes(language.id) ||
      !provider.adapterIds.includes(language.defaultAdapterId) ||
      provider.runtimeTarget !== language.runtimeTarget ||
      adapter.runtimeTarget !== language.runtimeTarget ||
      !adapter.supportedLanguageIds.includes(language.id)
    ) {
      throw new Error(`${language.id} provider/runtime mapping drifted`)
    }
    if (
      getSupportedStrategyLanguageBySourceFormat(language.sourceFormat)?.id !==
      language.id
    ) {
      throw new Error(`${language.id} sourceFormat lookup drifted`)
    }
    if (
      language.supportStatus !== "supported" ||
      language.countedEligibility !== "eligible" ||
      language.entryEligibility !== "counted" ||
      language.enabledForNormalPlay !== true ||
      !language.publicLabel.includes("Counted eligible") ||
      language.deterministicRestrictions.length === 0 ||
      language.privacyRules.length === 0 ||
      !language.privacyRules.some((rule) => rule.includes("Strategy source"))
    ) {
      throw new Error(`${language.id} supported language metadata incomplete`)
    }
    if (
      !provider.boundaryRules.includes(
        "web-api-go-may-not-execute-strategy-code",
      ) ||
      !provider.evidenceRequirements.includes("public-privacy-scan")
    ) {
      throw new Error(`${language.id} provider boundary evidence incomplete`)
    }
    if (
      (language.id === "rust" || language.id === "zig") &&
      (language.buildBehavior !== "compile-immutable-artifact" ||
        provider.abiPosture !==
          (String(STRATEGY_RUNTIME_ABI_VERSION) === "strategy-runtime-abi-v1.17"
            ? "wasi-preview1-stdin-canonical-request-stdout-raw-canonical-payload"
            : "wasi-preview1-stdin-stdout-json") ||
        language.artifactPolicyLabel !== "Immutable WASM/WASI artifact" ||
        !provider.evidenceRequirements.includes("immutable-artifact-metadata"))
    ) {
      throw new Error(`${language.id} WASM/WASI provider posture drifted`)
    }
    if (
      language.id === "python" &&
      (language.buildBehavior !== "source-provenance-artifact" ||
        provider.abiPosture !== "python-source-provenance-json" ||
        !provider.evidenceRequirements.includes(
          "python-source-artifact-provenance",
        ) ||
        !language.deterministicRestrictions.some((rule) =>
          rule.includes("No imports"),
        ))
    ) {
      throw new Error("Python provider posture drifted")
    }
    if (
      language.id === "typescript" &&
      (language.buildBehavior !== "transpile-source-artifact" ||
        provider.abiPosture !== "runtime-js-source-artifact" ||
        !provider.evidenceRequirements.includes(
          "typescript-transpiled-artifact-provenance",
        ))
    ) {
      throw new Error("TypeScript provider posture drifted")
    }
  }

  return `${SUPPORTED_STRATEGY_LANGUAGES.length} supported language/provider records checked`
}

const checkV134WorkshopCheckerBoundary = (): string => {
  if (WORKSHOP_CHECKER_CONTRACT_VERSION !== "workshop-checker-v1.34") {
    throw new Error("Workshop checker contract version drifted")
  }
  const productionSourceFormats = SUPPORTED_STRATEGY_LANGUAGES.map(
    (language) => language.sourceFormat,
  )
    .filter(isWorkshopCheckerSourceFormat)
    .sort()
  if (
    JSON.stringify(productionSourceFormats) !==
    JSON.stringify(["python", "rust", "typescript", "zig"])
  ) {
    throw new Error(
      `production checker language set drifted: ${productionSourceFormats.join(", ")}`,
    )
  }
  if (getSupportedStrategyLanguageBySourceFormat("tinygo") !== null) {
    throw new Error("TinyGo leaked into production source-format lookup")
  }

  const routeSource = readFileSync(
    path.join(repoRoot, "apps/web/app/api/workshop/validate/route.ts"),
    "utf8",
  )
  for (const required of [
    "createWorkshopCheckerResponse",
    "createWorkshopCheckerUnavailableResponse",
    "isWorkshopCheckerSourceFormat",
    "runtimeServiceValidateStrategy",
    "validateWithCache",
  ]) {
    if (!routeSource.includes(required)) {
      throw new Error(`Workshop checker route missing ${required}`)
    }
  }
  for (const forbidden of [
    "workshopServer.validateSource",
    "@cowards/runtime-js",
    "@cowards/runtime-python",
    "@cowards/runtime-wasm-wasi",
    "node:vm",
    "tinygo",
    "TinyGo",
  ]) {
    if (routeSource.includes(forbidden)) {
      throw new Error(`Workshop checker route contains forbidden ${forbidden}`)
    }
  }

  const clientSource = readFileSync(
    path.join(repoRoot, "apps/web/app/workshop/workshop-client.tsx"),
    "utf8",
  )
  if (clientSource.includes("forbiddenPatterns")) {
    throw new Error("Workshop UI exposes forbiddenPatterns in public details")
  }
  return "v1.34 Workshop checker route, source-format set, TinyGo absence, cache/coalescing, and public details checked"
}

const checkV118IsolationBaselineArtifact = (): string => {
  const artifact = readJson<{
    schemaVersion?: unknown
    milestone?: unknown
    baselineInheritedFrom?: unknown
    normalTopology?: unknown
    productionSandboxCertified?: unknown
    pythonCountedEligible?: unknown
    pythonRankedEligible?: unknown
    silentFallbackAllowed?: unknown
    threatCategories?: unknown
    promotionGates?: unknown
  }>(".planning/artifacts/v1.18-isolation-baseline.json")
  if (artifact.schemaVersion !== "v1.18-isolation-baseline") {
    throw new Error("v1.18 isolation baseline schema drifted")
  }
  if (
    artifact.milestone !== "v1.18" ||
    artifact.baselineInheritedFrom !== "v1.17"
  ) {
    throw new Error("v1.18 isolation baseline must inherit from v1.17")
  }
  if (
    artifact.normalTopology !==
    "web frontend -> Go backend -> Strategy Execution Service / Runtime Broker -> isolated runtime implementation(s)"
  ) {
    throw new Error("v1.18 normal topology drifted")
  }
  for (const [field, value] of [
    ["productionSandboxCertified", artifact.productionSandboxCertified],
    ["pythonCountedEligible", artifact.pythonCountedEligible],
    ["pythonRankedEligible", artifact.pythonRankedEligible],
    ["silentFallbackAllowed", artifact.silentFallbackAllowed],
  ]) {
    if (value !== false) {
      throw new Error(`v1.18 isolation baseline ${field} must be false`)
    }
  }
  const threats = new Set(
    stringArray(artifact.threatCategories, "v1.18 threatCategories"),
  )
  for (const required of [
    "filesystem",
    "network",
    "package-import",
    "shell-process",
    "environment",
    "memory-output",
    "timeout",
    "crash-malformed-ipc",
    "stderr-stack-path-redaction",
    "public-output-privacy",
  ]) {
    if (!threats.has(required)) {
      throw new Error(`v1.18 isolation baseline missing threat ${required}`)
    }
  }
  const gates = requireRecord(artifact.promotionGates, "v1.18 promotionGates")
  if (
    gates.pythonExhibitionBeta !== "signed-in-proof-and-monitors" ||
    gates.productionSandboxCertification !== "out-of-scope-evidence-only"
  ) {
    throw new Error("v1.18 promotion gates drifted")
  }
  const markdown = readFileSync(
    path.join(repoRoot, ".planning/artifacts/v1.18-isolation-baseline.md"),
    "utf8",
  )
  for (const required of [
    "non-counted exhibition beta",
    "not production sandbox certification",
    "no silent fallback",
    "JS/TS support remains intact",
  ]) {
    if (!markdown.includes(required)) {
      throw new Error(`v1.18 isolation baseline markdown missing ${required}`)
    }
  }
  return `${threats.size} v1.18 threat categories and promotion gates checked`
}

const checkV118RuntimeIsolationSources = (): string => {
  const runtimeHostConfig = readFileSync(
    path.join(repoRoot, "packages/runtime-python/src/python-host-config.ts"),
    "utf8",
  )
  const adapter = readFileSync(
    path.join(
      repoRoot,
      "packages/runtime-python/src/python-subprocess-adapter.ts",
    ),
    "utf8",
  )
  const validation = readFileSync(
    path.join(repoRoot, "packages/runtime-python/src/validation.ts"),
    "utf8",
  )
  const validationHost = readFileSync(
    path.join(
      repoRoot,
      "packages/runtime-python/src/python_validation_host.py",
    ),
    "utf8",
  )
  const goBackend = readFileSync(
    path.join(repoRoot, "apps/go-backend/live_backend.go"),
    "utf8",
  )
  const workshop = readFileSync(
    path.join(repoRoot, "apps/web/app/workshop/workshop-client.tsx"),
    "utf8",
  )
  const runtimeLabels = readFileSync(
    path.join(repoRoot, "apps/web/lib/runtime-labels.ts"),
    "utf8",
  )
  const proof = readFileSync(
    path.join(repoRoot, "apps/web/e2e/v1-18-exhibition-proof.spec.ts"),
    "utf8",
  )

  for (const [label, text, markers] of [
    [
      "python host config",
      runtimeHostConfig,
      ["Object.freeze({})", '"-I"', "pythonIsolatedHostArgs"],
    ],
    [
      "python adapter",
      adapter,
      ["shell: false", "STDIO_CAP_EXCEEDED", "MALFORMED_IPC"],
    ],
    [
      "python validation",
      validation,
      ["python_validation_host.py", "spawnSync", "runtimeCompatibilityKey"],
    ],
    [
      "python validation host",
      validationHost,
      ["ast.parse", "compile(tree", "visit_Import"],
    ],
    [
      "Go Python revision metadata",
      goBackend,
      ["SourceFormat", "pythonRuntimeMetadata", "providerValidationProof"],
    ],
    [
      "web Python label",
      `${workshop}\n${runtimeLabels}`,
      [
        "sourceFormatExhibitionLabel",
        "WORKSHOP_EDITOR_SOURCE_FORMATS",
        "sourceFormat",
      ],
    ],
    [
      "signed-in exhibition proof",
      proof,
      ["RUN_V1_18_PROOF", 'sourceFormat: "python"', "run-once", "Replay"],
    ],
  ] as const) {
    for (const marker of markers) {
      if (!text.includes(marker)) {
        throw new Error(`${label} missing v1.18 marker ${marker}`)
      }
    }
  }
  return "v1.18 runtime hardening, validation, account revision, label, and proof sources checked"
}

const checkV118ExhibitionProofArtifact = (): string => {
  const artifact = readJson<{
    schemaVersion?: unknown
    matchSetId?: unknown
    matchIds?: unknown
    flow?: unknown
    runtimeViolations?: unknown
    boardVisible?: unknown
    publicPrivateLeakMarkers?: unknown
  }>(".planning/artifacts/v1.18-exhibition-beta-proof.json")
  if (artifact.schemaVersion !== "v1.18-exhibition-beta-proof") {
    throw new Error("v1.18 exhibition proof schema drifted")
  }
  if (
    typeof artifact.matchSetId !== "string" ||
    !artifact.matchSetId.startsWith("match-set:exhibition:")
  ) {
    throw new Error("v1.18 exhibition proof missing MatchSet id")
  }
  if (stringArray(artifact.matchIds, "v1.18 proof matchIds").length < 2) {
    throw new Error("v1.18 exhibition proof must include at least two Matches")
  }
  const flow = new Set(stringArray(artifact.flow, "v1.18 proof flow"))
  for (const required of [
    "sign-up",
    "save-js-ts-account-revision",
    "save-python-account-revision",
    "create-non-counted-exhibition",
    "execute-through-go-runtime-service-runtime-implementation",
    "open-replay-evidence",
  ]) {
    if (!flow.has(required)) {
      throw new Error(`v1.18 exhibition proof missing flow step ${required}`)
    }
  }
  if (artifact.runtimeViolations !== 0 || artifact.boardVisible !== true) {
    throw new Error(
      "v1.18 exhibition proof must be realistic and replay-visible",
    )
  }
  if (
    stringArray(
      artifact.publicPrivateLeakMarkers,
      "v1.18 proof publicPrivateLeakMarkers",
    ).length !== 0
  ) {
    throw new Error("v1.18 exhibition proof leaked private markers")
  }
  return `${stringArray(artifact.matchIds, "v1.18 proof matchIds").length} v1.18 proof Matches checked`
}

const checkNonJsRuntimeGuardrails = (): string => {
  assertNonJsRuntimeGuardrails()
  if (NON_JS_RUNTIME_SUPPORT_POLICY.publicLanguagePickerAllowed !== true) {
    throw new Error("public language picker must expose supported providers")
  }
  for (const languageId of ["python", "rust", "zig"] as const) {
    if (
      !NON_JS_RUNTIME_SUPPORT_POLICY.productionSupportedLanguageIds.includes(
        languageId,
      )
    ) {
      throw new Error(`${languageId} missing from production support policy`)
    }
  }
  return `${NON_JS_RUNTIME_PROMOTION_CRITERIA.length} non-JS promotion criteria checked; supported languages=${NON_JS_RUNTIME_SUPPORT_POLICY.productionSupportedLanguageIds.join(",")}`
}

const checkRuntimeIsolationReadiness = (): string => {
  const report = readJson<SandboxEvaluationReport>(
    sandboxEvaluationArtifactPath,
  )
  const containerReport = readJson<SandboxEvaluationReport>(
    sandboxEvaluationContainerArtifactPath,
  )
  const readiness = readJson<{
    schemaVersion?: unknown
    generatedAt?: unknown
    abiVersion?: unknown
    promotionAllowed?: unknown
    readinessLanes?: unknown
    noFallbackDrills?: unknown
    candidates?: unknown
  }>(v120ReadinessArtifactPath)
  const containerReadiness = readJson<{
    schemaVersion?: unknown
    generatedAt?: unknown
    abiVersion?: unknown
    candidates?: unknown
    containerControlEvidence?: unknown
  }>(v120ContainerReadinessArtifactPath)
  const budgets = readJson<{
    schemaVersion?: unknown
    deterministicStrategyCapsPreserved?: unknown
    measurementPlan?: unknown
    budgets?: unknown
  }>(v120BudgetArtifactPath)
  const retrySemantics = readJson<{
    schemaVersion?: unknown
    playerCausedFailuresAreNotBlindlyRetried?: unknown
    deterministicStrategyCapsPreserved?: unknown
    jsTsSupportPreserved?: unknown
    pythonStatus?: unknown
    pythonCountedEligibility?: unknown
    publicEvidencePrivateDataSafe?: unknown
    productionSandboxCertification?: unknown
    productionSandboxPromoted?: unknown
    retryableSystemFailures?: unknown
    internalRuntimeAdapterFailureCodes?: unknown
    internalRuntimeAdapterFailureHandling?: unknown
    nonRetryableFailures?: unknown
    ownership?: unknown
  }>(v120RetryArtifactPath)
  const hostileProbeEvidence = readJson<{
    schemaVersion?: unknown
    generatedAt?: unknown
    lanes?: unknown
    noFallbackDrills?: unknown
    redaction?: unknown
  }>(v120HostileProbeArtifactPath)
  const containerHostileProbeEvidence = readJson<{
    schemaVersion?: unknown
    generatedAt?: unknown
    lanes?: unknown
  }>(v120ContainerHostileProbeArtifactPath)
  const signedInProof = readJson<{
    schemaVersion?: unknown
    boundedRepeatCount?: unknown
    cycles?: unknown
    totals?: unknown
    runtimePath?: unknown
    runtimeServiceAdapterEvidence?: unknown
    candidateEvidence?: unknown
    promotionDecision?: unknown
  }>(v120SignedInReliabilityProofArtifactPath)
  const markdown = readFileSync(
    path.join(repoRoot, v120ReadinessMarkdownPath),
    "utf8",
  )
  const budgetMarkdown = readFileSync(
    path.join(repoRoot, v120BudgetMarkdownPath),
    "utf8",
  )
  const retryMarkdown = readFileSync(
    path.join(repoRoot, v120RetryMarkdownPath),
    "utf8",
  )
  const hostileProbeMarkdown = readFileSync(
    path.join(repoRoot, v120HostileProbeMarkdownPath),
    "utf8",
  )
  const signedInProofMarkdown = readFileSync(
    path.join(repoRoot, v120SignedInReliabilityProofMarkdownPath),
    "utf8",
  )
  assertSandboxEvaluationPublicSafe(report)
  assertRuntimeIsolationReadinessGuardrails(report)
  assertSandboxEvaluationPublicSafe(containerReport)
  assertRuntimeIsolationReadinessGuardrails(containerReport)
  if (readiness.schemaVersion !== "v1.20-runtime-sandbox-candidate-readiness") {
    throw new Error("v1.20 runtime candidate readiness schema drifted")
  }
  if (
    containerReadiness.schemaVersion !==
    "v1.20-runtime-sandbox-candidate-readiness"
  ) {
    throw new Error("v1.20 container readiness schema drifted")
  }
  if (
    readiness.generatedAt !== report.generatedAt ||
    readiness.abiVersion !== report.abiVersion
  ) {
    throw new Error("v1.20 readiness artifact is stale against base report")
  }
  if (
    containerReadiness.generatedAt !== containerReport.generatedAt ||
    containerReadiness.abiVersion !== containerReport.abiVersion
  ) {
    throw new Error(
      "v1.20 container readiness artifact is stale against container report",
    )
  }
  if (readiness.promotionAllowed !== false) {
    throw new Error("v1.20 runtime readiness must not promote sandbox status")
  }
  if (
    budgets.schemaVersion !== "v1.20-runtime-reliability-budgets" ||
    budgets.deterministicStrategyCapsPreserved !== true
  ) {
    throw new Error("v1.20 runtime reliability budget schema drifted")
  }
  if (
    retrySemantics.schemaVersion !==
      "v1.20-exhibition-reliability-retry-semantics" ||
    retrySemantics.playerCausedFailuresAreNotBlindlyRetried !== true ||
    retrySemantics.deterministicStrategyCapsPreserved !== true ||
    retrySemantics.jsTsSupportPreserved !== true ||
    retrySemantics.pythonStatus !== "non-counted exhibition beta only" ||
    retrySemantics.pythonCountedEligibility !== false ||
    retrySemantics.publicEvidencePrivateDataSafe !== true ||
    retrySemantics.productionSandboxCertification !== false ||
    retrySemantics.productionSandboxPromoted !== false
  ) {
    throw new Error("v1.20 retry semantics schema drifted")
  }
  const retryOwnership = retrySemantics.ownership as
    | {
        retryPolicyOwner?: unknown
        matchCompletionOwner?: unknown
        scoringOwner?: unknown
        publicEvidenceOwner?: unknown
        pythonOwnsBackendBehavior?: unknown
      }
    | undefined
  if (
    retryOwnership?.retryPolicyOwner !== "Go backend job lifecycle" ||
    retryOwnership.matchCompletionOwner !== "Go backend" ||
    retryOwnership.scoringOwner !== "Go backend" ||
    retryOwnership.pythonOwnsBackendBehavior !== false ||
    typeof retryOwnership.publicEvidenceOwner !== "string" ||
    !retryOwnership.publicEvidenceOwner.includes("Go backend")
  ) {
    throw new Error("v1.20 retry ownership guardrails drifted")
  }
  if (
    hostileProbeEvidence.schemaVersion !==
    "v1.20-hostile-probe-no-fallback-evidence"
  ) {
    throw new Error("v1.20 hostile probe/no-fallback schema drifted")
  }
  if (
    containerHostileProbeEvidence.schemaVersion !==
    "v1.20-hostile-probe-no-fallback-evidence"
  ) {
    throw new Error("v1.20 container hostile probe schema drifted")
  }
  if (signedInProof.schemaVersion !== "v1.20-signed-in-reliability-proof") {
    throw new Error("v1.20 signed-in reliability proof schema drifted")
  }
  if (hostileProbeEvidence.generatedAt !== report.generatedAt) {
    throw new Error("v1.20 hostile probe artifact is stale against base report")
  }
  if (
    containerHostileProbeEvidence.generatedAt !== containerReport.generatedAt
  ) {
    throw new Error(
      "v1.20 container hostile probe artifact is stale against container report",
    )
  }
  const proofTotals = signedInProof.totals as
    | {
        matchSetCount?: unknown
        workerIterations?: unknown
        privateMarkerScanPassed?: unknown
        jsTsRegressionChecked?: unknown
        pythonVsPythonChecked?: unknown
        mixedJsTsVsPythonChecked?: unknown
      }
    | undefined
  if (
    signedInProof.boundedRepeatCount !== 3 ||
    proofTotals?.matchSetCount !== 6 ||
    proofTotals.privateMarkerScanPassed !== true ||
    proofTotals.jsTsRegressionChecked !== true ||
    proofTotals.pythonVsPythonChecked !== true ||
    proofTotals.mixedJsTsVsPythonChecked !== true ||
    typeof proofTotals.workerIterations !== "number" ||
    proofTotals.workerIterations < 18 ||
    proofTotals.workerIterations > 54
  ) {
    throw new Error("v1.20 signed-in reliability proof totals drifted")
  }
  if (
    typeof signedInProof.runtimePath !== "string" ||
    !signedInProof.runtimePath.includes("Go backend") ||
    !signedInProof.runtimePath.includes("Runtime Broker") ||
    signedInProof.runtimeServiceAdapterEvidence !== "container-subprocess"
  ) {
    throw new Error("v1.20 signed-in proof runtime path evidence drifted")
  }
  const proofPromotion = signedInProof.promotionDecision as
    | { pythonStatus?: unknown; runtimeIsolationStatus?: unknown }
    | undefined
  if (
    proofPromotion?.pythonStatus !== "non-counted exhibition beta only" ||
    typeof proofPromotion.runtimeIsolationStatus !== "string" ||
    !proofPromotion.runtimeIsolationStatus.includes(
      "no production sandbox certification",
    )
  ) {
    throw new Error("v1.20 signed-in proof promotion decision drifted")
  }
  const proofCandidateEvidence = signedInProof.candidateEvidence as
    | {
        containerReadiness?: { schemaVersion?: unknown }
        runscFailLoud?: unknown
      }
    | undefined
  if (
    proofCandidateEvidence?.containerReadiness?.schemaVersion !==
      "v1.20-runtime-sandbox-candidate-readiness" ||
    typeof proofCandidateEvidence.runscFailLoud !== "string" ||
    !proofCandidateEvidence.runscFailLoud.includes("fail-loud")
  ) {
    throw new Error("v1.20 signed-in proof candidate evidence drifted")
  }
  const proofCycles = signedInProof.cycles as
    | {
        cycle?: unknown
        settleMs?: unknown
        workerStatuses?: unknown
        exhibitions?: unknown
      }[]
    | undefined
  if (!Array.isArray(proofCycles) || proofCycles.length !== 3) {
    throw new Error("v1.20 signed-in proof cycle count drifted")
  }
  for (const cycle of proofCycles) {
    if (
      typeof cycle.cycle !== "number" ||
      typeof cycle.settleMs !== "number" ||
      cycle.settleMs <= 0 ||
      cycle.settleMs > 180_000 ||
      !Array.isArray(cycle.workerStatuses)
    ) {
      throw new Error("v1.20 signed-in proof cycle timing drifted")
    }
    const exhibitions = cycle.exhibitions as
      | {
          matchup?: unknown
          matchSetId?: unknown
          observedStatus?: unknown
          observedMatchStatuses?: unknown
          resultPageMs?: unknown
          replayPageMs?: unknown
        }[]
      | undefined
    if (!Array.isArray(exhibitions) || exhibitions.length !== 2) {
      throw new Error("v1.20 signed-in proof exhibition count drifted")
    }
    const matchups = new Set(
      exhibitions.map((exhibition) => exhibition.matchup),
    )
    for (const matchup of ["js-ts-vs-python", "python-vs-python"]) {
      if (!matchups.has(matchup)) {
        throw new Error(`v1.20 signed-in proof missing ${matchup}`)
      }
    }
    for (const exhibition of exhibitions) {
      if (
        typeof exhibition.matchSetId !== "string" ||
        exhibition.observedStatus !== "complete" ||
        !Array.isArray(exhibition.observedMatchStatuses) ||
        exhibition.observedMatchStatuses.some(
          (status) => status !== "complete",
        ) ||
        typeof exhibition.resultPageMs !== "number" ||
        exhibition.resultPageMs <= 0 ||
        typeof exhibition.replayPageMs !== "number" ||
        exhibition.replayPageMs <= 0
      ) {
        throw new Error("v1.20 signed-in proof exhibition evidence drifted")
      }
    }
  }
  const lanes = stringArray(
    (readiness.readinessLanes as { id?: unknown }[] | undefined)?.map(
      (lane) => lane.id,
    ) ?? [],
    "v1.20 readiness lanes",
  )
  for (const lane of [
    "default-readiness",
    "container-required",
    "runsc-required",
  ]) {
    if (!lanes.includes(lane)) {
      throw new Error(`v1.20 readiness missing lane ${lane}`)
    }
  }
  const budgetIds = stringArray(
    (budgets.budgets as { id?: unknown }[] | undefined)?.map(
      (budget) => budget.id,
    ) ?? [],
    "v1.20 runtime reliability budgets",
  )
  for (const budget of [
    "strategy-call",
    "match-execution",
    "matchset-job-orchestration",
    "runtime-service-http",
    "browser-proof",
  ]) {
    if (!budgetIds.includes(budget)) {
      throw new Error(`v1.20 reliability budgets missing ${budget}`)
    }
  }
  const budgetEntries = budgets.budgets as
    | { id?: unknown; defaultBudgetMs?: unknown; adjustableInV120?: unknown }[]
    | undefined
  const strategyCallBudget = budgetEntries?.find(
    (budget) => budget.id === "strategy-call",
  )
  if (
    strategyCallBudget?.defaultBudgetMs !== 1000 ||
    strategyCallBudget.adjustableInV120 !== false
  ) {
    throw new Error("v1.20 Strategy call budget drifted")
  }
  const measurementPlan = budgets.measurementPlan as
    | {
        boundedRepeatCount?: unknown
        matchups?: unknown
        timingSegments?: unknown
        stressTest?: unknown
      }
    | undefined
  if (
    measurementPlan?.boundedRepeatCount !== 3 ||
    measurementPlan.stressTest !== false
  ) {
    throw new Error("v1.20 reliability measurement plan drifted")
  }
  const timingSegments = stringArray(
    measurementPlan?.timingSegments ?? [],
    "v1.20 timing segments",
  )
  for (const segment of [
    "cold-start",
    "per-call-runtime",
    "whole-match",
    "job-orchestration",
    "result-page",
    "replay-page",
  ]) {
    if (!timingSegments.includes(segment)) {
      throw new Error(`v1.20 reliability missing timing segment ${segment}`)
    }
  }
  const retryable = stringArray(
    retrySemantics.retryableSystemFailures ?? [],
    "v1.20 retryable failures",
  )
  const nonRetryable = stringArray(
    retrySemantics.nonRetryableFailures ?? [],
    "v1.20 non-retryable failures",
  )
  const internalAdapterFailureCodes = stringArray(
    retrySemantics.internalRuntimeAdapterFailureCodes ?? [],
    "v1.20 internal adapter failure codes",
  )
  for (const failure of [
    "RuntimeServiceStopped",
    "RuntimeServiceTimeout",
    "RuntimeServiceTransport",
    "RuntimeServiceRead",
    "RuntimeServiceOversizedResponse",
    "RuntimeServiceMalformedResponse",
    "RuntimeServiceContractMismatch(response-side)",
    "EXECUTION_EXCEPTION",
    "RESPONSE_SCHEMA_INVALID",
  ]) {
    if (!retryable.includes(failure)) {
      throw new Error(`v1.20 retry semantics missing retryable ${failure}`)
    }
  }
  for (const failure of [
    "SPAWN_FAILED",
    "STDIO_CAP_EXCEEDED",
    "SUBPROCESS_SIGNAL",
    "SUBPROCESS_EXIT",
    "MALFORMED_IPC",
  ]) {
    if (retryable.includes(failure)) {
      throw new Error(
        `v1.20 retry semantics must not list internal adapter code ${failure} as a Go retry class`,
      )
    }
    if (!internalAdapterFailureCodes.includes(failure)) {
      throw new Error(
        `v1.20 retry semantics missing internal adapter code ${failure}`,
      )
    }
  }
  if (
    typeof retrySemantics.internalRuntimeAdapterFailureHandling !== "string" ||
    !retrySemantics.internalRuntimeAdapterFailureHandling.includes(
      "not Go retry classes by name",
    ) ||
    !retrySemantics.internalRuntimeAdapterFailureHandling.includes(
      "EXECUTION_EXCEPTION",
    )
  ) {
    throw new Error("v1.20 internal adapter failure handling drifted")
  }
  for (const failure of [
    "RuntimeServiceRequestEncode",
    "RuntimeServiceRequestCreate",
    "RuntimeServiceContractMismatch(request/local validation)",
    "Strategy runtime violation",
    "invalid Strategy output",
    "RuntimeServiceSourceMismatch",
    "MALFORMED_REQUEST",
    "SOURCE_HASH_MISMATCH",
    "SOURCE_BYTES_MISMATCH",
    "UNSUPPORTED_RUNTIME_ADAPTER",
  ]) {
    if (!nonRetryable.includes(failure)) {
      throw new Error(`v1.20 retry semantics missing non-retryable ${failure}`)
    }
  }
  const drills = stringArray(
    (readiness.noFallbackDrills as { id?: unknown }[] | undefined)?.map(
      (drill) => drill.id,
    ) ?? [],
    "v1.20 no-fallback drills",
  )
  for (const drill of [
    "stopped-runtime-service",
    "stopped-python-runtime",
    "runsc-unavailable",
    "docker-or-image-unavailable",
    "stale-artifacts",
    "silent-substitution",
  ]) {
    if (!drills.includes(drill)) {
      throw new Error(`v1.20 readiness missing drill ${drill}`)
    }
  }
  const hostileLanes = stringArray(
    (hostileProbeEvidence.lanes as { id?: unknown }[] | undefined)?.map(
      (lane) => lane.id,
    ) ?? [],
    "v1.20 hostile probe lanes",
  )
  for (const lane of ["host-subprocess", "container-subprocess"]) {
    if (!hostileLanes.includes(lane)) {
      throw new Error(`v1.20 hostile probe evidence missing lane ${lane}`)
    }
  }
  const containerHostileLanes = stringArray(
    (
      containerHostileProbeEvidence.lanes as
        | { id?: unknown; status?: unknown; summary?: unknown }[]
        | undefined
    )?.map((lane) => lane.id) ?? [],
    "v1.20 container hostile probe lanes",
  )
  for (const lane of ["host-subprocess", "container-subprocess"]) {
    if (!containerHostileLanes.includes(lane)) {
      throw new Error(
        `v1.20 container hostile probe evidence missing lane ${lane}`,
      )
    }
  }
  const hostileDrills = stringArray(
    (
      hostileProbeEvidence.noFallbackDrills as { id?: unknown }[] | undefined
    )?.map((drill) => drill.id) ?? [],
    "v1.20 hostile no-fallback drills",
  )
  for (const drill of [
    "docker-unavailable",
    "container-image-unavailable",
    "runsc-unavailable",
    "candidate-substitution",
  ]) {
    if (!hostileDrills.includes(drill)) {
      throw new Error(`v1.20 hostile evidence missing drill ${drill}`)
    }
  }
  for (const required of [
    "No candidate is promoted to production sandbox certification.",
    "Python remains non-counted exhibition beta only.",
    "gVisor/runsc required lane",
    "Docker/runc container subprocess is the selected executable candidate",
  ]) {
    if (!markdown.includes(required)) {
      throw new Error(`v1.20 readiness markdown missing ${required}`)
    }
  }
  for (const required of [
    "strategy-call",
    "runtime-service-http",
    "browser-proof",
    "Timing segments",
  ]) {
    if (!budgetMarkdown.includes(required)) {
      throw new Error(`v1.20 reliability budget markdown missing ${required}`)
    }
  }
  for (const required of [
    "Strategy runtime violations are not blindly retried.",
    "RuntimeServiceTimeout",
    "RuntimeServiceContractMismatch(response-side)",
    "RuntimeServiceContractMismatch(request/local validation)",
    "Internal Adapter Failure Codes",
    "not Go retry classes by name",
    "Python counted eligibility remains false.",
    "Public evidence remains private-data safe.",
    "Python remains non-counted exhibition beta only.",
    "no production sandbox certification",
    "Runtime sandbox production promotion remains false.",
  ]) {
    if (!retryMarkdown.includes(required)) {
      throw new Error(`v1.20 retry semantics markdown missing ${required}`)
    }
  }
  for (const required of [
    "Lane Parity",
    "candidate-substitution",
    "No production sandbox certification",
  ]) {
    if (!hostileProbeMarkdown.includes(required)) {
      throw new Error(`v1.20 hostile evidence markdown missing ${required}`)
    }
  }
  for (const required of [
    "Observed Exhibitions",
    "js-ts-vs-python",
    "python-vs-python",
    "non-counted exhibition beta only",
    "no production sandbox certification",
  ]) {
    if (!signedInProofMarkdown.includes(required)) {
      throw new Error(`v1.20 signed-in proof markdown missing ${required}`)
    }
  }
  const orchestratorSource = readFileSync(
    path.join(repoRoot, "apps/go-backend/orchestrator.go"),
    "utf8",
  )
  const orchestratorTestSource = readFileSync(
    path.join(repoRoot, "apps/go-backend/orchestrator_test.go"),
    "utf8",
  )
  for (const required of [
    "runtimeServiceLeaseGrace",
    "matchJobLeaseForRuntimeService()",
    "Lease:    matchJobLeaseForRuntimeService()",
  ]) {
    if (!orchestratorSource.includes(required)) {
      throw new Error(`v1.20 Go runtime lease source missing ${required}`)
    }
  }
  if (
    !orchestratorTestSource.includes("TestMatchJobLeaseForRuntimeServiceBudget")
  ) {
    throw new Error("v1.20 Go runtime lease test is missing")
  }
  const container = report.candidates.find(
    (candidate) => candidate.id === "container-subprocess",
  )
  const strictContainer = containerReport.candidates.find(
    (candidate) => candidate.id === "container-subprocess",
  )
  if (!container) {
    throw new Error(
      "container subprocess candidate missing from sandbox report",
    )
  }
  if (!strictContainer) {
    throw new Error("container subprocess candidate missing from strict report")
  }
  const readinessContainer = (
    readiness.candidates as
      | {
          id?: unknown
          status?: unknown
          supportedLocally?: unknown
          summary?: unknown
        }[]
      | undefined
  )?.find((candidate) => candidate.id === "container-subprocess")
  const strictReadinessContainer = (
    containerReadiness.candidates as
      | {
          id?: unknown
          status?: unknown
          supportedLocally?: unknown
          summary?: unknown
        }[]
      | undefined
  )?.find((candidate) => candidate.id === "container-subprocess")
  const baseHostileContainer = (
    hostileProbeEvidence.lanes as
      | { id?: unknown; status?: unknown; summary?: unknown }[]
      | undefined
  )?.find((lane) => lane.id === "container-subprocess")
  const strictHostileContainer = (
    containerHostileProbeEvidence.lanes as
      | { id?: unknown; status?: unknown; summary?: unknown }[]
      | undefined
  )?.find((lane) => lane.id === "container-subprocess")
  const assertCandidateMatches = (
    label: string,
    reportCandidate: typeof container,
    derivative:
      | { status?: unknown; supportedLocally?: unknown; summary?: unknown }
      | undefined,
  ): void => {
    if (!derivative) {
      throw new Error(`${label} missing derivative container candidate`)
    }
    if (
      derivative.status !== reportCandidate.status ||
      derivative.supportedLocally !== reportCandidate.supportedLocally ||
      JSON.stringify(derivative.summary) !==
        JSON.stringify(reportCandidate.summary)
    ) {
      throw new Error(`${label} derivative container candidate is stale`)
    }
  }
  const assertHostileLaneMatches = (
    label: string,
    reportCandidate: typeof container,
    lane: { status?: unknown; summary?: unknown } | undefined,
  ): void => {
    if (!lane) {
      throw new Error(`${label} missing hostile container lane`)
    }
    if (
      lane.status !== reportCandidate.status ||
      JSON.stringify(lane.summary) !== JSON.stringify(reportCandidate.summary)
    ) {
      throw new Error(`${label} hostile container lane is stale`)
    }
  }
  assertCandidateMatches("base readiness", container, readinessContainer)
  assertCandidateMatches(
    "strict readiness",
    strictContainer,
    strictReadinessContainer,
  )
  assertHostileLaneMatches(
    "base hostile evidence",
    container,
    baseHostileContainer,
  )
  assertHostileLaneMatches(
    "strict hostile evidence",
    strictContainer,
    strictHostileContainer,
  )
  if (strictContainer.status === "passed") {
    return `${report.runtimeIsolationReadiness.criteria.length} runtime isolation criteria checked with strict live container evidence, ${lanes.length} v1.20 readiness lanes, ${budgetIds.length} reliability budgets, and ${hostileLanes.length}/${containerHostileLanes.length} hostile probe lanes`
  }
  if (container.status !== "skipped" || strictContainer.status !== "skipped") {
    throw new Error(
      `container subprocess candidate has unexpected status base=${container.status} strict=${strictContainer.status}`,
    )
  }
  return `${report.runtimeIsolationReadiness.criteria.length} runtime isolation criteria checked; container evidence remains required before promotion; ${lanes.length} v1.20 readiness lanes, ${budgetIds.length} reliability budgets, and ${hostileLanes.length} hostile probe lanes checked`
}

const checkV119ExhibitionTrustSources = (): string => {
  const sources = [
    {
      label: "MatchSet evidence panel",
      path: "apps/web/app/matchsets/[matchSetId]/page.tsx",
      markers: [
        'data-testid="matchset-evidence-panel"',
        "matchSetEvidenceRows",
      ],
    },
    {
      label: "runtime label helper",
      path: "apps/web/lib/runtime-labels.ts",
      markers: [
        "getSupportedStrategyLanguageBySourceFormat",
        "countedEligibility",
        "language.publicLabel",
      ],
    },
    {
      label: "Replay evidence panel",
      path: "apps/web/app/matches/[matchId]/replay/replay-client.tsx",
      markers: ['data-testid="replay-evidence-panel"', "replayEvidenceRows"],
    },
    {
      label: "Reliability evidence copy",
      path: "apps/web/app/matchsets/evidence-copy.ts",
      markers: [
        "Public runtime labels below; execution-path proof is gated.",
        "Replay DTO shows public outcome evidence, not runtime internals.",
        "runtime internals excluded",
      ],
    },
    {
      label: "Python sample catalog",
      path: "packages/persistence/src/workshop.ts",
      markers: [
        "sample:python-screen-and-stone",
        "sample:python-push-pressure",
        "sample:python-backstab-lane",
      ],
    },
    {
      label: "v1.19 signed-in proof",
      path: "apps/web/e2e/v1-19-exhibition-proof.spec.ts",
      markers: [
        "RUN_V1_19_PROOF",
        "v1.19 JS/TS proof revision",
        "v1.19 Python screen beta revision",
        "v1.19 Python pressure beta revision",
        "matchset-evidence-panel",
        "replay-evidence-panel",
      ],
    },
  ]
  for (const source of sources) {
    const content = readFileSync(path.join(repoRoot, source.path), "utf8")
    for (const marker of source.markers) {
      if (!content.includes(marker)) {
        throw new Error(`${source.label} missing v1.19 marker ${marker}`)
      }
    }
  }
  return `${sources.length} v1.19 exhibition trust source surfaces checked`
}

const checkWebBoundary = (): string => {
  const analysis = analyzeServiceBoundaryImports({ repoRoot })
  if (analysis.strictOffenses.length > 0) {
    throw new Error(
      `strict web boundary offenses: ${analysis.strictOffenses.map(offenseKey).join(", ")}`,
    )
  }
  const unknown = findUnknownReportOnlyOffenses(analysis.reportOnlyOffenses)
  if (unknown.length > 0) {
    throw new Error(
      `unknown broad web boundary offenses: ${unknown.join(", ")}`,
    )
  }
  assertReportOnlyBoundaryOffenseCount(analysis.reportOnlyOffenses.length)
  return `${analysis.reportOnlyOffenses.length}/${knownReportOnlyBoundaryOffenses.size} known broad web offenses remain baseline-gated`
}

const checkTopologyDiagnostics = async (): Promise<string> => {
  const requireLiveTopology = process.env.COWARDS_REQUIRE_LIVE_TOPOLOGY === "1"
  const strictOptions = requireLiveTopology
    ? parseTopologyOptions(["--require-v1-16-no-typescript-backend"])
    : parseTopologyOptions([])
  const checks = await evaluateLocalTopology({
    ...strictOptions,
    webUrl: process.env.COWARDS_WEB_URL ?? strictOptions.webUrl,
    goUrl: process.env.COWARDS_GO_BACKEND_URL ?? strictOptions.goUrl,
    runtimeServiceUrl:
      process.env.COWARDS_RUNTIME_SERVICE_URL ??
      strictOptions.runtimeServiceUrl,
    json: false,
  })
  assertMonitorPublicPayload(checks)
  const failures = checks.filter((item) => !item.ok)
  if (failures.length > 0) {
    throw new Error(
      `live v1.15 topology checks failed: ${failures.map((item) => item.name).join(", ")}`,
    )
  }
  return requireLiveTopology
    ? `${checks.length} required live v1.16 no-TypeScript-backend topology diagnostics checked`
    : `${checks.length} optional topology diagnostics checked; set COWARDS_REQUIRE_LIVE_TOPOLOGY=1 for live v1.16 strict mode`
}

const checkV123WasmWasiBetaReadinessArtifacts = (): string => {
  const readiness = readJson<{
    schemaVersion: string
    milestone: string
    countedEligibility: boolean
    promotionClaim: string
    summary: { pass: number; fail: number }
    probes: readonly { id: string; status: string; publicSafe: boolean }[]
  }>(".planning/artifacts/v1.23-wasm-wasi-beta-readiness-evidence.json")
  if (
    readiness.schemaVersion !== "v1.23-wasm-wasi-beta-readiness-evidence" ||
    readiness.milestone !== "v1.23" ||
    readiness.countedEligibility !== false ||
    !readiness.promotionClaim.includes("non-counted exhibition beta") ||
    readiness.summary.fail !== 0 ||
    readiness.summary.pass < 18
  ) {
    throw new Error("v1.23 WASM/WASI readiness artifact drifted")
  }
  const requiredProbeIds = new Set([
    "zig-helper-imports-fd-only",
    "rust-stale-artifact-hash",
    "zig-missing-artifact-bytes",
    "artifact-target-mismatch",
    "artifact-abi-mismatch",
  ])
  const observed = new Set(readiness.probes.map((probe) => probe.id))
  for (const probeId of requiredProbeIds) {
    if (!observed.has(probeId)) {
      throw new Error(`v1.23 readiness artifact missing probe ${probeId}`)
    }
  }
  if (readiness.probes.some((probe) => !probe.publicSafe)) {
    throw new Error("v1.23 readiness artifact includes non-public-safe probe")
  }

  const compatibility = readJson<{
    schemaVersion: string
    activeAbiEnvelope: string
    artifacts: readonly {
      language: string
      targetTriple: string
      wasiProfile: string
      abiEnvelope: string
      validationStatus: string
    }[]
  }>(".planning/artifacts/v1.23-artifact-compatibility-evidence.json")
  if (
    compatibility.schemaVersion !== "v1.23-artifact-compatibility-evidence" ||
    compatibility.activeAbiEnvelope !== "stdin-stdout-json" ||
    compatibility.artifacts.length !== 2
  ) {
    throw new Error("v1.23 artifact compatibility evidence drifted")
  }
  for (const artifact of compatibility.artifacts) {
    const expectedTarget =
      artifact.language === "zig" ? "wasm32-wasi" : "wasm32-wasip1"
    if (
      artifact.targetTriple !== expectedTarget ||
      artifact.wasiProfile !== "preview1" ||
      artifact.abiEnvelope !== "stdin-stdout-json" ||
      artifact.validationStatus !== "valid"
    ) {
      throw new Error(`v1.23 ${artifact.language} compatibility drifted`)
    }
  }

  const abi = readJson<{
    schemaVersion: string
    activeExecutionAbi: string
    directExports: { status: string }
    componentModelWit: { status: string }
  }>(".planning/artifacts/v1.23-abi-readiness-evidence.json")
  if (
    abi.schemaVersion !== "v1.23-abi-readiness-evidence" ||
    abi.activeExecutionAbi !== "wasi-preview1-stdin-stdout-json" ||
    abi.directExports.status !== "not-promoted" ||
    abi.componentModelWit.status !== "not-promoted"
  ) {
    throw new Error("v1.23 ABI readiness evidence drifted")
  }

  return `${readiness.summary.pass} v1.23 WASM/WASI beta readiness probes checked`
}

const checkV124RuntimeAbuseLabArtifacts = (): string => {
  const abuse = readJson<{
    schemaVersion: string
    milestone: string
    activeAbi: string
    runtimeAbiVersion: string
    summary: {
      pass: number
      fail: number
      nonProof: number
      publicSafe: boolean
    }
    probes: readonly {
      id: string
      status: string
      layer: string
      class: string
      publicSafe: boolean
    }[]
  }>(v124RuntimeAbuseLabEvidencePath)
  if (
    abuse.schemaVersion !== "v1.24-runtime-abuse-lab-evidence" ||
    abuse.milestone !== "v1.24" ||
    abuse.activeAbi !== "wasi-preview1-stdin-stdout-json" ||
    abuse.runtimeAbiVersion !==
      HISTORICAL_RUNTIME_V114_SEMANTIC_TUPLE.runtimeAbi ||
    abuse.summary.fail !== 0 ||
    abuse.summary.nonProof !== 2 ||
    abuse.summary.publicSafe !== true ||
    abuse.summary.pass !== 17 ||
    abuse.probes.length !== 19
  ) {
    throw new Error("v1.24 runtime abuse lab evidence drifted")
  }
  const requiredProbeIds = new Map([
    [
      "claims-no-production-sandbox-certification",
      { status: "pass", layer: "claims", class: "readiness-only" },
    ],
    [
      "claims-no-non-js-counted-promotion",
      { status: "pass", layer: "claims", class: "readiness-only" },
    ],
    [
      "taxonomy-behavior-first",
      { status: "pass", layer: "taxonomy", class: "readiness-only" },
    ],
    [
      "js-ts-counted-runtime-still-executes",
      { status: "pass", layer: "execute", class: "not-applicable" },
    ],
    [
      "js-ts-invalid-output-classified",
      { status: "pass", layer: "execute", class: "strategy-failure" },
    ],
    [
      "js-ts-runtime-unavailable-no-go-execution",
      { status: "non-proof", layer: "readiness", class: "unsupported-lane" },
    ],
    [
      "python-beta-runtime-still-executes",
      { status: "pass", layer: "execute", class: "not-applicable" },
    ],
    [
      "python-import-denied-validation",
      { status: "pass", layer: "validation", class: "strategy-failure" },
    ],
    [
      "python-no-js-fallback-policy",
      { status: "non-proof", layer: "readiness", class: "unsupported-lane" },
    ],
    [
      "rust-compile-valid-artifact",
      { status: "pass", layer: "artifact", class: "readiness-only" },
    ],
    [
      "zig-compile-valid-artifact",
      { status: "pass", layer: "artifact", class: "readiness-only" },
    ],
    [
      "rust-preview1-json-executes",
      { status: "pass", layer: "execute", class: "readiness-only" },
    ],
    [
      "zig-preview1-json-executes",
      { status: "pass", layer: "execute", class: "readiness-only" },
    ],
    [
      "rust-filesystem-denied-validation",
      { status: "pass", layer: "validation", class: "strategy-failure" },
    ],
    [
      "zig-std-denied-validation",
      { status: "pass", layer: "validation", class: "strategy-failure" },
    ],
    [
      "zig-import-surface-fd-only",
      { status: "pass", layer: "validation", class: "readiness-only" },
    ],
    [
      "rust-stale-artifact-hash-fails-closed",
      { status: "pass", layer: "artifact", class: "system-failure" },
    ],
    [
      "zig-missing-artifact-bytes-fails-closed",
      { status: "pass", layer: "artifact", class: "system-failure" },
    ],
    [
      "artifact-abi-mismatch-fails-closed",
      { status: "pass", layer: "abi", class: "system-failure" },
    ],
  ] as const)
  const observed = new Map(abuse.probes.map((probe) => [probe.id, probe]))
  for (const [probeId, expected] of requiredProbeIds) {
    const probe = observed.get(probeId)
    if (!probe) {
      throw new Error(`v1.24 runtime abuse lab missing probe ${probeId}`)
    }
    if (
      probe.status !== expected.status ||
      probe.layer !== expected.layer ||
      probe.class !== expected.class
    ) {
      throw new Error(`v1.24 runtime abuse lab probe drifted: ${probeId}`)
    }
  }
  if (abuse.probes.some((probe) => !probe.publicSafe)) {
    throw new Error("v1.24 runtime abuse lab includes non-public-safe probe")
  }

  const matrix = readJson<{
    schemaVersion: string
    milestone: string
    overallDecision: string
    publicSafe: boolean
    rows: readonly {
      lane: string
      promotionStatus: string
      probeCounts: { fail: number }
    }[]
  }>(v124ReadinessMatrixPath)
  if (
    matrix.schemaVersion !== "v1.24-production-sandbox-readiness-matrix" ||
    matrix.milestone !== "v1.24" ||
    !matrix.overallDecision.includes("No production sandbox certification") ||
    !matrix.overallDecision.includes("no non-JS counted promotion") ||
    matrix.publicSafe !== true ||
    matrix.rows.some((row) => row.probeCounts.fail !== 0)
  ) {
    throw new Error("v1.24 production sandbox readiness matrix drifted")
  }
  const matrixLanes = new Set(matrix.rows.map((row) => row.lane))
  for (const lane of [
    "js-ts",
    "python",
    "rust-wasm-wasi",
    "zig-wasm-wasi",
    "direct-exports",
    "component-model-wit",
  ]) {
    if (!matrixLanes.has(lane)) {
      throw new Error(`v1.24 readiness matrix missing lane ${lane}`)
    }
  }

  const direct = readJson<{
    schemaVersion: string
    milestone: string
    status: string
    activeExecutionPathChanged: boolean
  }>(v124DirectExportAbiProofPath)
  if (
    direct.schemaVersion !== "v1.24-direct-export-abi-proof" ||
    direct.milestone !== "v1.24" ||
    direct.status !== "not-promoted" ||
    direct.activeExecutionPathChanged !== false
  ) {
    throw new Error("v1.24 direct-export ABI proof drifted")
  }

  const wit = readJson<{
    schemaVersion: string
    milestone: string
    status: string
    activeExecutionPathChanged: boolean
  }>(v124ComponentModelWitProofPath)
  if (
    wit.schemaVersion !== "v1.24-component-model-wit-proof" ||
    wit.milestone !== "v1.24" ||
    wit.status !== "not-promoted" ||
    wit.activeExecutionPathChanged !== false
  ) {
    throw new Error("v1.24 Component Model/WIT proof drifted")
  }

  const abi = readJson<{
    schemaVersion: string
    milestone: string
    activeExecutionAbi: string
    decision: string
    directExports: string
    componentModelWit: string
  }>(v124AbiDecisionPath)
  if (
    abi.schemaVersion !== "v1.24-abi-decision" ||
    abi.milestone !== "v1.24" ||
    abi.activeExecutionAbi !== "wasi-preview1-stdin-stdout-json" ||
    abi.decision !== "keep-preview1-stdin-stdout-json-active" ||
    abi.directExports !== "not-promoted" ||
    abi.componentModelWit !== "not-promoted"
  ) {
    throw new Error("v1.24 ABI decision drifted")
  }

  const regression = readJson<{
    schemaVersion: string
    milestone: string
    jsTsCountedSupport: boolean
    pythonBetaSupport: boolean
    rustBetaSupport: boolean
    zigBetaSupport: boolean
    noFallbackEvidence: {
      localPolicyContract: boolean
      malformedAndStaleArtifactFailClosed: boolean
      stoppedRuntimeLiveDrill: string
      overall: string
    }
  }>(v124SignedInRegressionProofPath)
  if (
    regression.schemaVersion !==
      "v1.24-signed-in-multi-runtime-regression-proof" ||
    regression.milestone !== "v1.24" ||
    regression.jsTsCountedSupport !== true ||
    regression.pythonBetaSupport !== true ||
    regression.rustBetaSupport !== true ||
    regression.zigBetaSupport !== true ||
    regression.noFallbackEvidence.localPolicyContract !== true ||
    regression.noFallbackEvidence.malformedAndStaleArtifactFailClosed !==
      true ||
    regression.noFallbackEvidence.stoppedRuntimeLiveDrill !==
      "required before stronger unavailable-lane claims" ||
    regression.noFallbackEvidence.overall !==
      "readiness-only-not-a-production-sandbox-proof"
  ) {
    throw new Error("v1.24 signed-in multi-runtime regression proof drifted")
  }

  const liveRegression = readJson<{
    schemaVersion: string
    milestone: string
    privateMarkerScanPassed: boolean
    replayPlausibilityChecked: boolean
    resultPagesChecked: boolean
    support: {
      jsTsCounted: boolean
      pythonBeta: boolean
      rustBeta: boolean
      zigBeta: boolean
    }
    noFallbackEvidence: {
      malformedStaleAndCapabilityInvalid: string
      stoppedUnavailableLane: string
      strongerClaimStatus: string
    }
    exhibitions: readonly {
      matchup: string
      status: string
      matchStatuses: readonly string[]
    }[]
  }>(v124SignedInLiveRegressionProofPath)
  if (
    liveRegression.schemaVersion !== "v1.24-signed-in-live-regression-proof" ||
    liveRegression.milestone !== "v1.24" ||
    liveRegression.privateMarkerScanPassed !== true ||
    liveRegression.replayPlausibilityChecked !== true ||
    liveRegression.resultPagesChecked !== true ||
    liveRegression.support.jsTsCounted !== true ||
    liveRegression.support.pythonBeta !== true ||
    liveRegression.support.rustBeta !== true ||
    liveRegression.support.zigBeta !== true ||
    liveRegression.noFallbackEvidence.malformedStaleAndCapabilityInvalid !==
      "covered-by-v1.24-runtime-abuse-lab" ||
    liveRegression.noFallbackEvidence.stoppedUnavailableLane !==
      "policy-and-topology-evidence-only" ||
    liveRegression.noFallbackEvidence.strongerClaimStatus !==
      "not-promoted-to-production-sandbox-proof" ||
    liveRegression.exhibitions.length !== 5 ||
    liveRegression.exhibitions.some(
      (exhibition) =>
        exhibition.status !== "complete" ||
        exhibition.matchStatuses.some((status) => status !== "complete"),
    )
  ) {
    throw new Error("v1.24 signed-in live regression proof drifted")
  }

  for (const artifact of [
    abuse,
    matrix,
    direct,
    wit,
    abi,
    regression,
    liveRegression,
  ]) {
    assertPublicOutputLeakSafe(artifact)
    const serialized = JSON.stringify(artifact)
    for (const marker of forbiddenWorkerArtifactStrings.filter(
      (entry) => entry !== "source",
    )) {
      if (serialized.includes(marker)) {
        throw new Error(`v1.24 artifact contains private marker ${marker}`)
      }
    }
  }

  for (const relativePath of [
    v124RuntimeAbuseLabEvidenceMarkdownPath,
    v124ReadinessMatrixMarkdownPath,
    v124DirectExportAbiProofMarkdownPath,
    v124ComponentModelWitProofMarkdownPath,
    v124AbiDecisionMarkdownPath,
    v124SignedInRegressionProofMarkdownPath,
    v124SignedInLiveRegressionProofMarkdownPath,
  ]) {
    assertPublicOutputLeakSafe(
      readFileSync(path.join(repoRoot, relativePath), "utf8"),
      relativePath,
    )
  }

  return `${abuse.summary.pass} v1.24 runtime abuse probes, ${abuse.summary.nonProof} explicit non-proofs, and ABI/live regression decisions checked`
}

const checkV125MatchExecutionContractFreeze = (): string => {
  const contractSource = readFileSync(
    path.join(repoRoot, "packages/spec/src/match-execution-contract.ts"),
    "utf8",
  )
  const adapterSource = readFileSync(
    path.join(repoRoot, "apps/web/lib/match-execution-fixture-adapter.ts"),
    "utf8",
  )
  const publicBoundarySource = readFileSync(
    path.join(repoRoot, "apps/web/lib/public-service-boundary.ts"),
    "utf8",
  )
  const evidenceCopySource = readFileSync(
    path.join(repoRoot, "apps/web/app/matchsets/evidence-copy.ts"),
    "utf8",
  )
  const requiredLifecycleMarkers = [
    "match-execution-app-v1",
    '"queued"',
    '"accepted"',
    '"running"',
    '"complete"',
    '"failed"',
    '"degraded"',
    '"unavailable"',
    "retryDisposition",
    "non_retryable",
    "runtime_unavailable",
    "malformed_runtime_result",
    "stale_artifact",
    "missing_chronicle",
  ] as const
  for (const marker of requiredLifecycleMarkers) {
    if (!contractSource.includes(marker)) {
      throw new Error(`v1.25 contract missing marker ${marker}`)
    }
  }

  const requiredFixtureScenarios = [
    "complete",
    "running",
    "queued",
    "strategy-failure",
    "system-failure",
    "timeout",
    "unavailable-runtime",
    "malformed-runtime-result",
    "stale-artifact",
    "public-safe-replay",
  ] as const
  for (const scenario of requiredFixtureScenarios) {
    if (!contractSource.includes(scenario)) {
      throw new Error(`v1.25 fixture catalog missing ${scenario}`)
    }
  }

  for (const marker of [
    "PLAYWRIGHT_TEST",
    "NODE_ENV",
    "COWARDS_ENABLE_MATCH_EXECUTION_FIXTURES",
  ]) {
    if (!adapterSource.includes(marker)) {
      throw new Error(`v1.25 fixture adapter missing gate ${marker}`)
    }
  }
  if (!publicBoundarySource.includes("toMatchExecutionMatchSetSummaryV1")) {
    throw new Error("v1.25 public boundary does not consume contract DTOs")
  }
  if (
    !evidenceCopySource.includes("terminal partial public evidence") ||
    !evidenceCopySource.includes("retryDisposition")
  ) {
    throw new Error("v1.25 result copy does not expose lifecycle semantics")
  }

  for (const marker of [
    "StrategyMemory",
    "SoldierMemory",
    "raw diagnostics",
    "private runtime internals",
  ]) {
    if (!contractSource.includes(marker)) {
      throw new Error(`v1.25 privacy denylist missing ${marker}`)
    }
  }
  return `${requiredLifecycleMarkers.length} lifecycle markers, ${requiredFixtureScenarios.length} fixture scenarios, adapter gates, and app contract consumption checked`
}

const checkV126MatchExecutionReliabilityProof = (): string => {
  const jsonPath = path.join(repoRoot, v126MatchExecutionReliabilityProofPath)
  const markdownPath = path.join(
    repoRoot,
    v126MatchExecutionReliabilityProofMarkdownPath,
  )
  if (!existsSync(jsonPath) || !existsSync(markdownPath)) {
    throw new Error("v1.26 reliability proof artifacts are missing")
  }
  const artifact = JSON.parse(readFileSync(jsonPath, "utf8")) as {
    schemaVersion: string
    contractVersion: string
    noAppContractChange: boolean
    countedStrategyPath: string
    nonCountedExhibitionBeta: readonly string[]
    activeWasmWasiAbi: string
    ownership: {
      orchestration: string
      publicEvidence: string
      hostileStrategyExecution: string
      strategyExecutionInWebApiGo: boolean
    }
    retryMatrix: readonly {
      failure: string
      retryable: boolean
      publicCategory: string
    }[]
    fixtureCoverage: readonly { id: string; present: boolean }[]
    fixtureValidation: readonly {
      id: string
      privateMarkerLeaks: readonly string[]
    }[]
    nonClaims: readonly string[]
  }
  if (
    artifact.schemaVersion !== "v1.26-match-execution-reliability-proof" ||
    artifact.contractVersion !== "match-execution-app-v1" ||
    !artifact.noAppContractChange
  ) {
    throw new Error(
      "v1.26 reliability proof does not preserve frozen app contract",
    )
  }
  if (
    artifact.countedStrategyPath !== "javascript-typescript" ||
    artifact.activeWasmWasiAbi !== "preview1-stdin-stdout-json" ||
    artifact.ownership.orchestration !== "go" ||
    artifact.ownership.hostileStrategyExecution !== "runtime-service" ||
    artifact.ownership.strategyExecutionInWebApiGo !== false
  ) {
    throw new Error(
      "v1.26 reliability proof changed execution ownership or runtime eligibility",
    )
  }
  for (const language of ["python", "rust", "zig"]) {
    if (!artifact.nonCountedExhibitionBeta.includes(language)) {
      throw new Error(`v1.26 proof missing non-counted ${language} beta status`)
    }
  }
  for (const category of [
    "runtime_unavailable",
    "timeout",
    "malformed_runtime_result",
    "stale_artifact",
  ]) {
    if (!artifact.retryMatrix.some((row) => row.publicCategory === category)) {
      throw new Error(`v1.26 retry matrix missing ${category}`)
    }
  }
  if (artifact.fixtureCoverage.some((fixture) => !fixture.present)) {
    throw new Error("v1.26 proof has missing frozen contract fixtures")
  }
  const leaked = artifact.fixtureValidation.filter(
    (fixture) => fixture.privateMarkerLeaks.length > 0,
  )
  if (leaked.length > 0) {
    throw new Error(
      `v1.26 fixture privacy leaks: ${leaked.map((fixture) => fixture.id).join(", ")}`,
    )
  }
  for (const nonClaim of [
    "No runtime promotion",
    "No production sandbox certification",
    "No direct-export ABI migration",
    "No Component Model/WIT ABI migration",
    "No counted non-JS play",
  ]) {
    if (!artifact.nonClaims.includes(nonClaim)) {
      throw new Error(`v1.26 proof missing non-claim: ${nonClaim}`)
    }
  }
  return `${artifact.retryMatrix.length} retry rows, ${artifact.fixtureCoverage.length} fixture outcomes, ownership, privacy, and non-claims checked`
}

const checkV128MatchExecutionOperationsProof = (): string => {
  const jsonPath = path.join(repoRoot, v128MatchExecutionOperationsProofPath)
  const markdownPath = path.join(
    repoRoot,
    v128MatchExecutionOperationsProofMarkdownPath,
  )
  if (!existsSync(jsonPath) || !existsSync(markdownPath)) {
    throw new Error("v1.28 operations proof artifacts are missing")
  }

  const artifact = readJson<{
    schemaVersion: string
    contractVersion: string
    publicContractChanged: boolean
    countedStrategyPath: string
    nonCountedExhibitionBeta: readonly string[]
    activeWasmWasiAbi: string
    ownership: {
      orchestration: string
      recoveryPolicy: string
      publicEvidence: string
      hostileStrategyExecution: string
      strategyExecutionInWebApiGo: boolean
    }
    sourceMarkers: Record<string, readonly string[]>
    drillCatalog: readonly {
      id: string
      expectedPublicCategory: string
      recoveryControl: string
    }[]
    publicCompatibilityOutcomes: readonly {
      id: string
      publicCategory: string
      privateOperationsState: boolean
    }[]
    fixtureValidation: readonly {
      id: string
      contractVersion: string
      privateMarkerLeaks: readonly string[]
    }[]
    relevantLocalPages: readonly string[]
    nonClaims: readonly string[]
  }>(v128MatchExecutionOperationsProofPath)

  if (
    artifact.schemaVersion !== "v1.28-match-execution-operations-proof" ||
    artifact.contractVersion !== "match-execution-app-v1" ||
    artifact.publicContractChanged
  ) {
    throw new Error("v1.28 operations proof drifted from frozen app contract")
  }
  if (
    artifact.countedStrategyPath !== "javascript-typescript" ||
    artifact.activeWasmWasiAbi !== "preview1-stdin-stdout-json" ||
    artifact.ownership.orchestration !== "go" ||
    artifact.ownership.recoveryPolicy !== "go" ||
    artifact.ownership.publicEvidence !== "go" ||
    artifact.ownership.hostileStrategyExecution !== "runtime-service" ||
    artifact.ownership.strategyExecutionInWebApiGo !== false
  ) {
    throw new Error("v1.28 operations ownership or runtime eligibility drifted")
  }
  for (const language of ["python", "rust", "zig"]) {
    if (!artifact.nonCountedExhibitionBeta.includes(language)) {
      throw new Error(`v1.28 proof missing non-counted ${language} beta status`)
    }
  }

  for (const markerGroup of [
    "quarantineMarkers",
    "recoveryMarkers",
    "operatorEvidenceMarkers",
    "runtimeRedactionMarkers",
    "internalEndpointMarkers",
    "leaseRecoveryMarkers",
    "interruptedMatchSetMarkers",
    "migrationMarkers",
  ]) {
    if ((artifact.sourceMarkers[markerGroup] ?? []).length === 0) {
      throw new Error(`v1.28 operations proof missing ${markerGroup}`)
    }
  }

  for (const drill of [
    "stopped-runtime-service",
    "malformed-envelope",
    "timeout",
    "stale-artifact",
    "malformed-runtime-result",
    "stale-lease-reclaim",
    "duplicate-worker-convergence",
    "interrupted-matchset-refresh",
  ]) {
    if (!artifact.drillCatalog.some((entry) => entry.id === drill)) {
      throw new Error(`v1.28 operations proof missing drill ${drill}`)
    }
  }

  for (const outcome of [
    "complete",
    "queued-running",
    "retrying",
    "degraded-unavailable-runtime",
    "timeout",
    "malformed-runtime-result",
    "stale-artifact",
    "system-failure",
    "strategy-failure",
    "quarantined-private-only",
    "interrupted-matchset",
    "missing-chronicle",
    "no-result",
  ]) {
    if (
      !artifact.publicCompatibilityOutcomes.some(
        (entry) => entry.id === outcome,
      )
    ) {
      throw new Error(`v1.28 compatibility proof missing ${outcome}`)
    }
  }
  const leaked = artifact.fixtureValidation.filter(
    (fixture) => fixture.privateMarkerLeaks.length > 0,
  )
  if (leaked.length > 0) {
    throw new Error(
      `v1.28 fixture privacy leaks: ${leaked.map((fixture) => fixture.id).join(", ")}`,
    )
  }
  if (
    artifact.fixtureValidation.some(
      (fixture) => fixture.contractVersion !== "match-execution-app-v1",
    )
  ) {
    throw new Error("v1.28 fixture validation left the frozen app contract")
  }

  for (const page of [
    "matchsets/match-set%3Afixture%3Aunavailable-runtime",
    "matchsets/match-set%3Afixture%3Astale-artifact",
    "matchsets/match-set%3Afixture%3Amalformed-runtime-result",
    "matches/match%3Afixture%3Apublic-safe-replay/replay",
  ]) {
    if (!artifact.relevantLocalPages.some((url) => url.includes(page))) {
      throw new Error(`v1.28 public page proof missing ${page}`)
    }
  }
  for (const nonClaim of [
    "No public result/replay contract expansion",
    "No public operations UI",
    "No runtime promotion",
    "No production sandbox certification",
    "No direct-export ABI migration",
    "No Component Model/WIT ABI migration",
    "No counted non-JS play",
  ]) {
    if (!artifact.nonClaims.includes(nonClaim)) {
      throw new Error(`v1.28 proof missing non-claim: ${nonClaim}`)
    }
  }

  assertPublicOutputLeakSafe(
    readFileSync(markdownPath, "utf8"),
    v128MatchExecutionOperationsProofMarkdownPath,
  )

  return `${artifact.publicCompatibilityOutcomes.length} compatibility outcomes, ${artifact.drillCatalog.length} drills, ${artifact.fixtureValidation.length} frozen fixtures, ownership, privacy, and non-claims checked`
}

const checkV129ReplayResultTrustProof = (): string => {
  const jsonPath = path.join(repoRoot, v129ReplayResultTrustProofPath)
  const markdownPath = path.join(
    repoRoot,
    v129ReplayResultTrustProofMarkdownPath,
  )
  if (!existsSync(jsonPath) || !existsSync(markdownPath)) {
    throw new Error("v1.29 replay/result trust proof artifacts are missing")
  }

  const artifact = readJson<{
    schemaVersion: string
    milestone: string
    contractVersion: string
    publicContractChanged: boolean
    newPublicExecutionDtoFields: boolean
    countedStrategyPath: string
    nonCountedExhibitionBeta: readonly string[]
    activeWasmWasiAbi: string
    ownership: {
      orchestration: string
      publicEvidence: string
      hostileStrategyExecution: string
      strategyExecutionInWebApiGo: boolean
    }
    resultCoverage: readonly {
      id: string
      present: boolean
      state: string
      resultAvailability: string
      replayAvailability: string
      privateMarkerLeakCount: number
    }[]
    replayStateCoverage: readonly { state: string; proof: boolean }[]
    dtoFieldShapes: Record<string, readonly string[]>
    privacyScan: {
      scannedPublicPayloads: number
      privateMarkerLeakCount: number
    }
    boardRealism: {
      publicSafeReplayFixtureChecked: boolean
      visiblePiecesInsideBounds: boolean
    }
    proofArtifacts: readonly string[]
    relevantLocalPages: readonly string[]
    nonClaims: readonly string[]
  }>(v129ReplayResultTrustProofPath)

  if (
    artifact.schemaVersion !== "v1.29-replay-result-trust-proof" ||
    artifact.milestone !== "v1.29" ||
    artifact.contractVersion !== "match-execution-app-v1" ||
    artifact.publicContractChanged ||
    artifact.newPublicExecutionDtoFields
  ) {
    throw new Error("v1.29 replay/result trust proof drifted from contract")
  }
  if (
    artifact.countedStrategyPath !== "javascript-typescript" ||
    artifact.activeWasmWasiAbi !== "preview1-stdin-stdout-json" ||
    artifact.ownership.orchestration !== "go" ||
    artifact.ownership.hostileStrategyExecution !== "runtime-service" ||
    artifact.ownership.strategyExecutionInWebApiGo !== false
  ) {
    throw new Error("v1.29 ownership or runtime eligibility drifted")
  }
  for (const language of ["python", "rust", "zig"]) {
    if (!artifact.nonCountedExhibitionBeta.includes(language)) {
      throw new Error(`v1.29 proof missing non-counted ${language} beta`)
    }
  }
  for (const fixtureId of [
    "complete",
    "queued",
    "running",
    "strategy-failure",
    "system-failure",
    "timeout",
    "unavailable-runtime",
    "malformed-runtime-result",
    "stale-artifact",
    "missing-chronicle",
    "no-result",
  ]) {
    if (!artifact.resultCoverage.some((fixture) => fixture.id === fixtureId)) {
      throw new Error(`v1.29 result proof missing fixture ${fixtureId}`)
    }
  }
  for (const replayState of [
    "available",
    "pending",
    "missing",
    "stale",
    "none",
    "missing-public-evidence",
    "invalid-chronicle",
  ]) {
    if (
      !artifact.replayStateCoverage.some(
        (entry) => entry.state === replayState && entry.proof,
      )
    ) {
      throw new Error(`v1.29 replay proof missing state ${replayState}`)
    }
  }
  if (
    artifact.privacyScan.privateMarkerLeakCount !== 0 ||
    artifact.resultCoverage.some((fixture) => fixture.privateMarkerLeakCount)
  ) {
    throw new Error("v1.29 public proof detected private marker leaks")
  }
  if (
    !artifact.boardRealism.publicSafeReplayFixtureChecked ||
    !artifact.boardRealism.visiblePiecesInsideBounds
  ) {
    throw new Error("v1.29 board realism proof is incomplete")
  }

  const expectedFieldShapes: Record<string, readonly string[]> = {
    matchSetSummary: [
      "contractVersion",
      "failureEvidence",
      "kind",
      "lifecycle",
      "matchSetId",
      "matches",
      "privacy",
      "result",
      "runtimeEvidence",
    ],
    matchResult: [
      "arenaVariantId",
      "chronicleHash",
      "contractVersion",
      "entrants",
      "failureEvidence",
      "kind",
      "lifecycle",
      "matchId",
      "replayAvailable",
      "runtimeEvidence",
    ],
    replayMetadata: [
      "contractVersion",
      "kind",
      "lifecycle",
      "matchId",
      "privacy",
      "serviceDto",
    ],
    replayEvidence: [
      "contractVersion",
      "kind",
      "lifecycle",
      "matchId",
      "privacy",
      "serviceDto",
    ],
  }
  for (const [shape, expectedFields] of Object.entries(expectedFieldShapes)) {
    const actual = artifact.dtoFieldShapes[shape] ?? []
    if (
      actual.length !== expectedFields.length ||
      actual.some((field, index) => field !== expectedFields[index])
    ) {
      throw new Error(`v1.29 DTO field shape drifted: ${shape}`)
    }
  }

  for (const page of [
    "matchsets/match-set%3Afixture%3Amissing-chronicle",
    "matchsets/match-set%3Afixture%3Ano-result",
    "matches/match%3Afixture%3Apublic-safe-replay/replay",
    "matches/match%3Afixture%3Amissing-chronicle/replay",
    "matches/match%3Afixture%3Ano-result/replay",
  ]) {
    if (!artifact.relevantLocalPages.some((url) => url.includes(page))) {
      throw new Error(`v1.29 relevant page proof missing ${page}`)
    }
  }
  for (const nonClaim of [
    "No public execution DTO fields added",
    "No match-execution-app-v1 version bump",
    "No execution contract expansion",
    "No Go execution behavior change",
    "No runtime-service behavior change",
    "No retry or recovery policy change",
    "No MatchSet scoring change",
    "No Strategy code execution in web, API, or Go",
    "No runtime promotion",
    "No counted non-JS play",
  ]) {
    if (!artifact.nonClaims.includes(nonClaim)) {
      throw new Error(`v1.29 proof missing non-claim: ${nonClaim}`)
    }
  }
  for (const proofArtifact of [
    "apps/web/e2e/v1-29-public-result-replay-proof.spec.ts",
    "apps/web/app/matches/server.test.ts",
    "apps/web/app/matchsets/evidence-copy.test.ts",
  ]) {
    if (!artifact.proofArtifacts.includes(proofArtifact)) {
      throw new Error(`v1.29 proof missing artifact ${proofArtifact}`)
    }
  }

  assertPublicOutputLeakSafe(artifact)
  assertPublicOutputLeakSafe(
    readFileSync(markdownPath, "utf8"),
    v129ReplayResultTrustProofMarkdownPath,
  )

  return `${artifact.resultCoverage.length} result fixtures, ${artifact.replayStateCoverage.length} replay states, DTO field shapes, privacy, and board realism checked`
}

const checkV130MatchIntelligenceWorkbenchProof = (): string => {
  const jsonPath = path.join(repoRoot, v130MatchIntelligenceProofPath)
  const markdownPath = path.join(
    repoRoot,
    v130MatchIntelligenceProofMarkdownPath,
  )
  if (!existsSync(jsonPath) || !existsSync(markdownPath)) {
    throw new Error("v1.30 match intelligence proof artifacts are missing")
  }

  const artifact = readJson<{
    schemaVersion: string
    milestone: string
    contractVersion: string
    publicContractChanged: boolean
    newPublicExecutionDtoFields: boolean
    countedStrategyPath: string
    nonCountedExhibitionBeta: readonly string[]
    activeWasmWasiAbi: string
    ownership: {
      orchestration: string
      hostileStrategyExecution: string
      strategyExecutionInWebApiGo: boolean
    }
    resultCoverage: readonly {
      id: string
      availability: string
      confidence: string
      comparisonRows: number
      privateMarkerLeakCount: number
    }[]
    replayCoverage: readonly {
      id: string
      annotations: number
      tacticalPanels: number
      soldiers: number
      boardRealism: boolean
      privateMarkerLeakCount: number
    }[]
    unavailableReplayCoverage: readonly {
      availability: string
      confidence: string
      emptyTacticalOutput: boolean
      privateMarkerLeakCount: number
    }[]
    privacyScan: {
      scannedPublicPayloads: number
      privateMarkerLeakCount: number
    }
    proofArtifacts: readonly string[]
    relevantLocalPages: readonly string[]
    nonClaims: readonly string[]
  }>(v130MatchIntelligenceProofPath)

  if (
    artifact.schemaVersion !== "v1.30-match-intelligence-workbench-proof" ||
    artifact.milestone !== "v1.30" ||
    artifact.contractVersion !== "match-execution-app-v1" ||
    artifact.publicContractChanged ||
    artifact.newPublicExecutionDtoFields
  ) {
    throw new Error("v1.30 match intelligence proof drifted from contract")
  }
  if (
    artifact.countedStrategyPath !== "javascript-typescript" ||
    artifact.activeWasmWasiAbi !== "preview1-stdin-stdout-json" ||
    artifact.ownership.orchestration !== "go" ||
    artifact.ownership.hostileStrategyExecution !== "runtime-service" ||
    artifact.ownership.strategyExecutionInWebApiGo !== false
  ) {
    throw new Error("v1.30 ownership or runtime eligibility drifted")
  }
  for (const language of ["python", "rust", "zig"]) {
    if (!artifact.nonCountedExhibitionBeta.includes(language)) {
      throw new Error(`v1.30 proof missing non-counted ${language} beta`)
    }
  }
  for (const fixtureId of [
    "complete",
    "queued",
    "running",
    "strategy-failure",
    "system-failure",
    "timeout",
    "unavailable-runtime",
    "malformed-runtime-result",
    "stale-artifact",
    "missing-chronicle",
    "no-result",
  ]) {
    if (!artifact.resultCoverage.some((fixture) => fixture.id === fixtureId)) {
      throw new Error(`v1.30 result intelligence missing fixture ${fixtureId}`)
    }
  }
  for (const scenarioId of [
    "push",
    "fall",
    "contraction",
    "legal-backstab",
    "runtime-failure",
    "endgame",
    "compound-tour",
  ]) {
    const scenario = artifact.replayCoverage.find(
      (fixture) => fixture.id === scenarioId,
    )
    if (!scenario || scenario.tacticalPanels < 3 || !scenario.boardRealism) {
      throw new Error(
        `v1.30 replay intelligence missing scenario ${scenarioId}`,
      )
    }
  }
  if (
    artifact.privacyScan.privateMarkerLeakCount !== 0 ||
    artifact.resultCoverage.some((fixture) => fixture.privateMarkerLeakCount) ||
    artifact.replayCoverage.some((fixture) => fixture.privateMarkerLeakCount) ||
    artifact.unavailableReplayCoverage.some(
      (fixture) => fixture.privateMarkerLeakCount,
    )
  ) {
    throw new Error("v1.30 public proof detected private marker leaks")
  }
  if (
    artifact.unavailableReplayCoverage.some(
      (fixture) =>
        fixture.availability !== "unavailable" ||
        fixture.confidence !== "none" ||
        !fixture.emptyTacticalOutput,
    )
  ) {
    throw new Error("v1.30 unavailable replay intelligence overclaimed")
  }
  for (const proofArtifact of [
    "apps/web/app/match-intelligence.ts",
    "apps/web/app/match-intelligence.test.ts",
    "apps/web/e2e/v1-30-match-intelligence-workbench.spec.ts",
  ]) {
    if (!artifact.proofArtifacts.includes(proofArtifact)) {
      throw new Error(`v1.30 proof missing artifact ${proofArtifact}`)
    }
  }
  for (const page of [
    "matchsets/match-set%3Afixture%3Amissing-chronicle",
    "matchsets/match-set%3Afixture%3Ano-result",
    "matches/match%3Ae2e-replay-fixture%3Acompound-tour/replay",
    "matches/match%3Ae2e-replay-fixture%3Apush/replay",
    "matches/match%3Afixture%3Amissing-chronicle/replay",
  ]) {
    if (!artifact.relevantLocalPages.some((url) => url.includes(page))) {
      throw new Error(`v1.30 relevant page proof missing ${page}`)
    }
  }
  for (const nonClaim of [
    "No match-execution-app-v1 change",
    "No runtime promotion",
    "No production sandbox certification",
    "No execution ABI migration",
    "No counted non-JS play",
    "No AI coach or live model inference",
    "No Strategy code execution in web, API, or Go",
  ]) {
    if (!artifact.nonClaims.includes(nonClaim)) {
      throw new Error(`v1.30 proof missing non-claim: ${nonClaim}`)
    }
  }

  assertPublicOutputLeakSafe(artifact)
  assertPublicOutputLeakSafe(
    readFileSync(markdownPath, "utf8"),
    v130MatchIntelligenceProofMarkdownPath,
  )

  return `${artifact.resultCoverage.length} result fixtures, ${artifact.replayCoverage.length} replay scenarios, unavailable states, privacy, and non-claims checked`
}

const checkV127ResultReplayWorkbenchBoundary = (): string => {
  const catalogSource = readFileSync(
    path.join(
      repoRoot,
      "apps/web/app/test-support/match-execution-fixtures/page.tsx",
    ),
    "utf8",
  )
  const resultViewModelSource = readFileSync(
    path.join(repoRoot, "apps/web/app/matchsets/result-view-model.ts"),
    "utf8",
  )
  const resultPageSource = readFileSync(
    path.join(repoRoot, "apps/web/app/matchsets/[matchSetId]/page.tsx"),
    "utf8",
  )
  const replayClientSource = readFileSync(
    path.join(
      repoRoot,
      "apps/web/app/matches/[matchId]/replay/replay-client.tsx",
    ),
    "utf8",
  )
  const replayUnavailableSource = readFileSync(
    path.join(
      repoRoot,
      "apps/web/app/matches/[matchId]/replay/replay-unavailable.tsx",
    ),
    "utf8",
  )
  const evidenceCopySource = readFileSync(
    path.join(repoRoot, "apps/web/app/matchsets/evidence-copy.ts"),
    "utf8",
  )
  const e2eSource = readFileSync(
    path.join(repoRoot, "apps/web/e2e/v1-27-result-replay-workbench.spec.ts"),
    "utf8",
  )
  const playwrightConfigSource = readFileSync(
    path.join(repoRoot, "playwright.config.ts"),
    "utf8",
  )

  for (const marker of [
    "isMatchExecutionFixtureEnabled",
    "notFound()",
    "MATCH_EXECUTION_CONTRACT_FIXTURES_V1",
    "No live execution service required",
    "Not a production fallback",
  ]) {
    if (!catalogSource.includes(marker)) {
      throw new Error(`v1.27 fixture workbench missing ${marker}`)
    }
  }

  for (const marker of [
    "buildResultWorkbenchViewModel",
    "lifecycleCopy",
    "failureCopy",
    "replayAvailabilityCopy",
    "runtime.ownership.appExecution",
  ]) {
    if (!resultViewModelSource.includes(marker)) {
      throw new Error(`v1.27 result view model missing ${marker}`)
    }
  }
  if (!resultPageSource.includes("buildResultWorkbenchViewModel")) {
    throw new Error("v1.27 result page bypasses result view model")
  }
  if (!replayClientSource.includes("Public-safe projection")) {
    throw new Error("v1.27 replay workbench missing public privacy cue")
  }

  for (const marker of [
    "desktop",
    "tablet",
    "mobile",
    "fixture-catalog.png",
    "public-safe-replay.png",
    "replay-owner-debug-toggle",
    "scanPublicOutput",
    "outerHTML",
    "replay-board-proof-soldier",
  ]) {
    const source =
      marker === "tablet" || marker === "desktop" || marker === "mobile"
        ? playwrightConfigSource
        : e2eSource
    if (!source.includes(marker)) {
      throw new Error(`v1.27 visual proof missing ${marker}`)
    }
  }

  const appUiSource = [
    catalogSource,
    resultViewModelSource,
    resultPageSource,
    replayClientSource,
    replayUnavailableSource,
    evidenceCopySource,
  ].join("\n")
  for (const forbidden of [
    "apps/runtime-service",
    "@cowards/persistence",
    "createDatabasePool",
    "RuntimeExecution",
    "StrategyMemory",
    "SoldierMemory",
    "objective payloads",
    "raw diagnostics",
    "host paths",
    "env values",
    "environment values",
    "tokens",
    "DB details",
    "package paths",
    "private runtime internals",
    "rawDiagnostics",
    "privateRuntime",
    "databaseUrl",
    "Bearer ",
  ]) {
    if (appUiSource.includes(forbidden)) {
      throw new Error(
        `v1.27 UI imports or exposes forbidden marker ${forbidden}`,
      )
    }
  }

  return "fixture catalog gate, result view model, replay privacy cue, responsive proof, and UI ownership boundaries checked"
}

export const runBoundaryMonitorChecks = async (): Promise<
  BoundaryMonitorCheck[]
> => [
  await check("contract_drift", "v1.37 integrity creation inventory", () => {
    const analysis = analyzeV137IntegrityBoundaries()
    if (analysis.findings.length > 0) {
      throw new Error(
        analysis.findings
          .map(
            (finding) =>
              `${finding.code} ${finding.path}:${finding.line} ${finding.detail}`,
          )
          .join("; "),
      )
    }
    return `accounted for ${analysis.creationCalls} creation calls and ${analysis.sqlWriters} direct SQL writers`
  }),
  await check("worker_quarantine", "v1.37 direct worker retirement", () => {
    const analysis = analyzeWorkerRetirement()
    if (analysis.findings.length > 0) {
      throw new Error(
        analysis.findings
          .map((finding) => `${finding.code} ${finding.path}`)
          .join("; "),
      )
    }
    return "direct TypeScript worker remains unreachable for every purpose"
  }),
  await check(
    "contract_drift",
    "v1.36 immutable historical proof",
    async () => {
      const result = await checkV136HistoricalProof()
      if (result.findings.length > 0) {
        throw new Error(
          result.findings
            .map((finding) =>
              finding.path ? `${finding.code} ${finding.path}` : finding.code,
            )
            .join("; "),
        )
      }
      return `validated ${result.artifactCount} artifacts against ${result.sourceCount} archived source blobs`
    },
  ),
  await check("contract_drift", "OpenAPI public route artifact", () =>
    checkOpenApiContract(),
  ),
  await check("privacy", "public service route examples", () =>
    checkPublicServiceExamples(),
  ),
  await check("privacy", "Go service fixtures", () => checkGoFixtures()),
  await check("web_boundary", "web import drift baseline", () =>
    checkWebBoundary(),
  ),
  await check(
    "web_boundary",
    "direct product language special-case drift",
    () => checkDirectLanguageSpecialCases(),
  ),
  await check("language_provider", "v1.33 supported language providers", () =>
    checkV132SupportedLanguageProviders(),
  ),
  await check(
    "checker_contract",
    "v1.34 Workshop checker provider boundary",
    () => checkV134WorkshopCheckerBoundary(),
  ),
  await check("contract_drift", "v1.35 boundary surface inventory", () =>
    checkV135BoundarySurfaceInventoryMonitor(),
  ),
  await check("contract_drift", "v1.35 account provider entry proof", () =>
    checkV135AccountProviderEntryProofMonitor(),
  ),
  await check("runtime_adapter", "runtime registry and adapter metadata", () =>
    checkRuntimeAdapters(),
  ),
  await check("runtime_adapter", "v1.17 runtime broker registry artifact", () =>
    checkRuntimeBrokerRegistryArtifact(),
  ),
  await check(
    "runtime_adapter",
    "v1.23 WASM/WASI beta readiness artifacts",
    () => checkV123WasmWasiBetaReadinessArtifacts(),
  ),
  await check(
    "runtime_adapter",
    "v1.24 runtime abuse lab and ABI future-path artifacts",
    () => checkV124RuntimeAbuseLabArtifacts(),
  ),
  await check(
    "contract_drift",
    "v1.25 Match execution app contract freeze",
    () => checkV125MatchExecutionContractFreeze(),
  ),
  await check("contract_drift", "v1.26 Match execution reliability proof", () =>
    checkV126MatchExecutionReliabilityProof(),
  ),
  await check("contract_drift", "v1.28 Match execution operations proof", () =>
    checkV128MatchExecutionOperationsProof(),
  ),
  await check("contract_drift", "v1.29 replay/result trust proof", () =>
    checkV129ReplayResultTrustProof(),
  ),
  await check("contract_drift", "v1.30 match intelligence proof", () =>
    checkV130MatchIntelligenceWorkbenchProof(),
  ),
  await check("web_boundary", "v1.27 result/replay workbench boundary", () =>
    checkV127ResultReplayWorkbenchBoundary(),
  ),
  await check("runtime_adapter", "v1.18 isolation baseline artifact", () =>
    checkV118IsolationBaselineArtifact(),
  ),
  await check("runtime_isolation", "v1.18 runtime isolation sources", () =>
    checkV118RuntimeIsolationSources(),
  ),
  await check("runtime_isolation", "v1.18 exhibition proof artifact", () =>
    checkV118ExhibitionProofArtifact(),
  ),
  await check(
    "runtime_adapter",
    "v1.16 runtime service boundary artifact",
    () => checkV116RuntimeServiceBoundaryArtifact(),
  ),
  await check(
    "worker_quarantine",
    "v1.16 TypeScript worker quarantine artifact",
    () => checkV116TypeScriptWorkerQuarantineArtifact(),
  ),
  await check(
    "worker_quarantine",
    "TypeScript worker and lifecycle quarantine source",
    () => checkTypeScriptWorkerQuarantineSource(),
  ),
  await check("surface_labels", "v1.16 final TypeScript surface labels", () =>
    checkV116FinalTypeScriptSurfaceLabels(),
  ),
  await check("runtime_adapter", "runtime service production authority", () =>
    checkRuntimeServiceProductionAuthority(),
  ),
  await check(
    "runtime_adapter",
    "no Strategy execution outside runtime boundary",
    () => checkNoStrategyExecutionOutsideRuntimeBoundary(),
  ),
  await check(
    "runtime_isolation",
    "runtime isolation readiness guardrails",
    () => checkRuntimeIsolationReadiness(),
  ),
  await check("runtime_isolation", "v1.19 exhibition trust sources", () =>
    checkV119ExhibitionTrustSources(),
  ),
  await check("non_js_runtime", "experimental non-JS guardrails", () =>
    checkNonJsRuntimeGuardrails(),
  ),
  await check("go_parity", "Go route manifest metadata", () =>
    checkGoRouteManifest(),
  ),
  await check("go_promotion", "v1.16 selected Go route manifest", () =>
    checkSelectedGoRouteManifest(),
  ),
  await check("go_promotion", "v1.12 route ownership manifest", () =>
    checkGoPromotionOwnershipManifest(),
  ),
  await check("go_promotion", "v1.13 route ownership manifest", () =>
    checkV113RouteOwnershipManifest(),
  ),
  await check("go_promotion", "v1.14 route ownership manifest", () =>
    checkV114RouteOwnershipManifest(),
  ),
  await check("go_promotion", "v1.15 lifecycle ownership manifest", () =>
    checkV115LifecycleOwnershipManifest(),
  ),
  await check("topology", "v1.16 no-TypeScript-backend topology artifact", () =>
    validateV116NoTypeScriptBackendTopologyArtifact(),
  ),
  await check("topology", "live v1.15 topology diagnostics", () =>
    checkTopologyDiagnostics(),
  ),
  await check(
    "contract_drift",
    "v1.37 executable conformance monitor wiring",
    () => validateV137ExecutableConformanceMonitorWiring(),
  ),
  await check("contract_drift", "v1.37 Phase 260 closure monitor wiring", () =>
    validateV137Phase260ClosureMonitorWiring(),
  ),
  await check("contract_drift", "v1.37 release boundary monitor wiring", () =>
    validateV137ReleaseBoundaryMonitorWiring(),
  ),
]

export const validateV137ExecutableConformanceMonitorWiring = (): string => {
  const packageJson = readJson<{ scripts: Record<string, string> }>(
    "package.json",
  )
  const writeCommand =
    "pnpm exec tsx scripts/evaluate-v1-37-executable-conformance.ts --write"
  const checkCommand =
    "pnpm exec tsx scripts/evaluate-v1-37-executable-conformance.ts --check"
  const boundary = packageJson.scripts["boundary:monitors"] ?? ""
  if (
    packageJson.scripts["v1.37:executable-conformance:write"] !==
      writeCommand ||
    packageJson.scripts["v1.37:executable-conformance:check"] !==
      checkCommand ||
    boundary.includes("v1.37:executable-conformance:write") ||
    boundary.split("pnpm v1.37:executable-conformance:check").length !== 2 ||
    boundary.indexOf("pnpm v1.37:executable-conformance:check") >
      boundary.indexOf("pnpm exec tsx scripts/check-boundary-monitors.ts")
  ) {
    throw new Error("v1.37 executable conformance monitor wiring drifted")
  }
  return "pure proof check is serialized exactly once without write-mode recursion"
}

export const validateV137Phase260ClosureMonitorWiring = (): string => {
  const packageJson = readJson<{ scripts: Record<string, string> }>(
    "package.json",
  )
  const writeCommand =
    "pnpm exec tsx scripts/evaluate-v1-37-truthful-inputs-set-fairness.ts --write"
  const checkCommand =
    "pnpm exec tsx scripts/evaluate-v1-37-truthful-inputs-set-fairness.ts --check"
  const boundary = packageJson.scripts["boundary:monitors"] ?? ""
  const checkInvocation = "pnpm v1.37:phase260-proof:check"
  if (
    packageJson.scripts["v1.37:phase260-proof:write"] !== writeCommand ||
    packageJson.scripts["v1.37:phase260-proof:check"] !== checkCommand ||
    boundary.includes("v1.37:phase260-proof:write") ||
    boundary.split(checkInvocation).length !== 2 ||
    boundary.indexOf(checkInvocation) <
      boundary.indexOf("pnpm v1.37:executable-conformance:check") ||
    boundary.indexOf(checkInvocation) >
      boundary.indexOf("pnpm exec tsx scripts/check-boundary-monitors.ts")
  ) {
    throw new Error("v1.37 Phase 260 closure monitor wiring drifted")
  }
  return "pure Phase 260 proof check is serialized exactly once without write-mode recursion"
}

export const validateV137ReleaseBoundaryMonitorWiring = (): string => {
  const packageJson = readJson<{ scripts: Record<string, string> }>(
    "package.json",
  )
  const sourceCommand =
    "pnpm exec tsx scripts/check-v1-37-release-boundaries.ts --source-fixture"
  const strictCommand =
    "pnpm exec tsx scripts/check-v1-37-release-boundaries.ts --strict-release"
  const strictInvocation = "pnpm v1.37:release-boundaries:check"
  const boundary = packageJson.scripts["boundary:monitors"] ?? ""
  if (
    packageJson.scripts["v1.37:release-boundaries:source-check"] !==
      sourceCommand ||
    packageJson.scripts["v1.37:release-boundaries:check"] !== strictCommand ||
    boundary.split(strictInvocation).length !== 2 ||
    boundary.includes("pnpm v1.37:release-boundaries:source-check") ||
    boundary.includes("check-v1-37-release-boundaries.ts --write") ||
    boundary.indexOf(strictInvocation) <
      boundary.indexOf("pnpm v1.37:phase260-proof:check") ||
    boundary.indexOf(strictInvocation) >
      boundary.indexOf("pnpm exec tsx scripts/check-boundary-monitors.ts")
  ) {
    throw new Error("v1.37 release boundary monitor wiring drifted")
  }
  return "pure strict release check is serialized exactly once after all prerequisite proof checks"
}

const run = async (): Promise<number> => {
  const checks = await runBoundaryMonitorChecks()
  console.log("Coward's Game v1.8 boundary monitors")
  for (const result of checks) {
    console.log(
      `[${result.ok ? "PASS" : "FAIL"}] [${result.layer}] ${result.name}: ${result.detail}`,
    )
  }
  return checks.every((result) => result.ok) ? 0 : 1
}

if (import.meta.url === `file://${process.argv[1]}`) {
  run()
    .then((code) => {
      process.exitCode = code
    })
    .catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : String(error))
      process.exitCode = 1
    })
}
