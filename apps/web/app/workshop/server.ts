import { localWorkshopEnabled } from "../../lib/workshop-read-service-adapter.js"
import { createDatabasePool } from "@cowards/persistence/db"
import {
  buildWorkshopRevision,
  createWorkshopTestMatchSet,
  createLocalWorkshopPractice,
  workshopRuntimeSemantics,
  getWorkshopRevisionSource,
  getWorkshopSnapshot,
  getWorkshopStaticSnapshot,
  getWorkshopTestSummary,
  insertWorkshopRevision,
  publicWorkshopRevisionMetadata,
  type WorkshopTestSummary,
  validateWorkshopSource,
  WORKSHOP_STRATEGY_ID,
  workshopStrategyId,
} from "@cowards/persistence/workshop"
import {
  comparePersistedWorkshopAnalyticsRuns,
  createWorkshopAnalyticsDemoSnapshot,
  createWorkshopAnalyticsExport,
  createPersistedWorkshopAnalyticsRerun,
  getWorkshopAnalyticsSnapshot,
  seedWorkshopAnalyticsDemo,
} from "@cowards/persistence/workshop-analytics"
import type {
  MatchSetId,
  StrategyRevision,
  StrategyRevisionId,
} from "@cowards/spec"
import {
  getSupportedStrategyLanguageBySourceFormat,
  getSupportedStrategyLanguageRecord,
  type StrategyArtifactSourceFormat,
} from "@cowards/spec"
import type {
  WorkshopLaunchTestRequest,
  WorkshopInitialData,
  WorkshopSubmitRequest,
  WorkshopSubmitResponse,
} from "./types.js"
import { isStorageUnavailableError } from "../../lib/storage-unavailable-error.js"

type WorkshopPool = Parameters<typeof getWorkshopSnapshot>[0]
type WithPool = <T>(fn: (pool: WorkshopPool) => Promise<T>) => Promise<T>

export interface WorkshopServerDeps {
  withPool?: WithPool | undefined
  getSnapshot?: typeof getWorkshopSnapshot | undefined
  getSource?: typeof getWorkshopRevisionSource | undefined
  insertRevision?: typeof insertWorkshopRevision | undefined
  buildRevision?: typeof buildWorkshopRevision | undefined
  createTestMatchSet?: typeof createWorkshopTestMatchSet | undefined
  getTestSummary?: typeof getWorkshopTestSummary | undefined
  getAnalyticsSnapshot?: typeof getWorkshopAnalyticsSnapshot | undefined
}

const withDatabasePool: WithPool = async (fn) => {
  localWorkshopEnabled()
  const pool = createDatabasePool()
  try {
    return await fn(pool)
  } finally {
    await pool.end()
  }
}

const revisionToSummary = (
  revision: StrategyRevision,
): WorkshopSubmitResponse & { ok: true } => ({
  ok: true,
  validation: revision.validation,
  revision: {
    id: revision.id,
    strategyId: revision.strategyId ?? WORKSHOP_STRATEGY_ID,
    label: revision.metadata.label,
    notes: revision.metadata.notes,
    createdBy: revision.metadata.createdBy,
    sourceHash: revision.sourceHash,
    sourceBytes: revision.sourceBytes,
    sourceFormat:
      (getSupportedStrategyLanguageRecord(revision.runtime.language.id)
        ?.sourceFormat as StrategyArtifactSourceFormat | undefined) ??
      "typescript",
    valid: revision.validation.valid,
    validation: revision.validation,
    metadata: publicWorkshopRevisionMetadata(revision.metadata),
    runtimeSemantics: workshopRuntimeSemantics(revision),
    createdAt: new Date().toISOString(),
    usedInMatches: 0,
  },
})

const normalizeOptionalText = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : undefined

export { isStorageUnavailableError }

export const createWorkshopServer = (deps: WorkshopServerDeps = {}) => {
  const withPool = deps.withPool ?? withDatabasePool
  const snapshot = deps.getSnapshot ?? getWorkshopSnapshot
  const source = deps.getSource ?? getWorkshopRevisionSource
  const insertRevision = deps.insertRevision ?? insertWorkshopRevision
  const revisionBuilder = deps.buildRevision ?? buildWorkshopRevision
  const createTest = deps.createTestMatchSet ?? createWorkshopTestMatchSet
  const testSummary = deps.getTestSummary ?? getWorkshopTestSummary
  const analyticsSnapshot =
    deps.getAnalyticsSnapshot ?? getWorkshopAnalyticsSnapshot
  const loadInitialData = async (
    owner?: string,
  ): Promise<WorkshopInitialData> => {
    try {
      return await withPool(async (pool) => ({
        ...(await snapshot(pool, owner)),
        analytics: await analyticsSnapshot(pool),
      }))
    } catch (error) {
      if (!isStorageUnavailableError(error)) {
        throw error
      }
      return {
        ...getWorkshopStaticSnapshot(),
        analytics: createWorkshopAnalyticsDemoSnapshot(),
      }
    }
  }

  return {
    getInitialData: loadInitialData,

    validateSource: (
      source: string,
      sourceFormat: WorkshopSubmitRequest["sourceFormat"] = "typescript",
    ) => validateWorkshopSource(source, sourceFormat),

    async submitSource(
      request: WorkshopSubmitRequest,
      owner?: string,
    ): Promise<WorkshopSubmitResponse> {
      const sourceFormat = request.sourceFormat ?? "typescript"
      const validation =
        request.validation ??
        validateWorkshopSource(request.source, sourceFormat)
      if (!validation.valid) {
        return { ok: false, validation }
      }
      if (
        (sourceFormat === "python" ||
          sourceFormat === "typescript" ||
          sourceFormat === "rust" ||
          sourceFormat === "zig") &&
        request.runtimeServiceValidated !== true
      ) {
        const label =
          getSupportedStrategyLanguageBySourceFormat(sourceFormat)?.label ??
          "Strategy"
        throw new Error(
          `${label} Workshop revisions require runtime-service provider validation.`,
        )
      }

      const revision = revisionBuilder(
        {
          source: request.source,
          sourceFormat,
          runtime: request.runtime,
          validation,
          engineCompatibility: request.engineCompatibility,
          metadata: request.metadata,
          runtimeServiceValidated: request.runtimeServiceValidated,
          label: normalizeOptionalText(request.label) ?? "Workshop revision",
          notes: normalizeOptionalText(request.notes),
        },
        owner,
      )

      if (revision.strategyId !== workshopStrategyId(owner)) {
        throw new Error("Invalid Workshop revision strategy id")
      }

      await withPool((pool) => insertRevision(pool, revision, owner))
      return revisionToSummary(revision)
    },

    async getRevisionSource(
      revisionId: StrategyRevisionId,
      owner?: string,
    ): Promise<string | null> {
      return withPool((pool) => source(pool, revisionId, owner))
    },

    async launchTest(
      request: WorkshopLaunchTestRequest,
      owner?: string,
    ): Promise<{
      matchSetId: MatchSetId
      matchIds: string[]
      status: WorkshopTestSummary["status"]
      matchCount: number
      matches: WorkshopTestSummary["matches"]
      scoring: WorkshopTestSummary["scoring"]
    }> {
      return withPool((pool) =>
        localWorkshopEnabled() && !deps.createTestMatchSet
          ? createLocalWorkshopPractice(pool, request, owner)
          : createTest(pool, request),
      )
    },

    async getTestSummary(
      matchSetId: MatchSetId,
    ): Promise<WorkshopTestSummary | null> {
      return withPool((pool) => testSummary(pool, matchSetId))
    },

    async exportAnalytics(format: "json" | "csv") {
      // Analytics uses demonstration profiles. It never needs private revisions.
      const analytics = await withPool(analyticsSnapshot).catch((error) => {
        if (!isStorageUnavailableError(error)) throw error
        return createWorkshopAnalyticsDemoSnapshot()
      })
      return createWorkshopAnalyticsExport(analytics, format)
    },

    async saveAnalyticsProfile() {
      return withPool(async (pool) => {
        const analytics = await seedWorkshopAnalyticsDemo(pool)
        return analytics.profiles[0] ?? null
      })
    },

    async rerunAnalyticsProfile(profileId: string) {
      return withPool((pool) =>
        createPersistedWorkshopAnalyticsRerun(pool, profileId),
      )
    },

    async compareAnalyticsRuns(profileId: string) {
      return withPool((pool) =>
        comparePersistedWorkshopAnalyticsRuns(pool, profileId),
      )
    },
  }
}

export const workshopServer = createWorkshopServer()

export const getWorkshopInitialData = (owner?: string) =>
  workshopServer.getInitialData(owner)

export type WorkshopServer = ReturnType<typeof createWorkshopServer>
