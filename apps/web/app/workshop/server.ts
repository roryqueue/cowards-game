import { customSpriteSchema, type SpriteSet } from "@cowards/spec/local-sprites"
import { candidates } from "./candidates.js"
import type { Notebook } from "./coach/team.js"
import { localWorkshopEnabled } from "../../lib/workshop-read-service-adapter.js"
import { createDatabasePool } from "@cowards/persistence/db"
import {
  buildWorkshopRevision,
  createWorkshopTestMatchSet,
  createLocalWorkshopPractice,
  workshopRuntimeSemantics,
  getWorkshopSnapshot,
  getWorkshopStaticSnapshot,
  listPracticeTemplates,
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
import type { MatchSetId, StrategyRevision } from "@cowards/spec"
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
          orderContract: request.orderContract,
          callbacks: request.callbacks,
          coordinateMode: request.coordinateMode,
          visibility: request.visibility,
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

    async launchTest(
      request: WorkshopLaunchTestRequest,
      owner?: string,
    ): ReturnType<typeof createWorkshopTestMatchSet> {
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

// The caller resolves the session and builds the bounded notebook from
// validated commands. A stale browser tab must never overwrite a decision.
export const readNotebook = (owner: string) =>
  withDatabasePool(async (pool) => {
    const { rows } = await pool.query<{
      version: number
      notebook: Notebook
    }>("select version, notebook from local_coaching where owner_id=$1", [
      owner,
    ])
    return rows[0] ?? { version: 0, notebook: null }
  })

export const saveNotebook = (owner: string, version: number, book: Notebook) =>
  withDatabasePool(async (pool) => {
    const result =
      version === 0
        ? await pool.query(
            "insert into local_coaching (owner_id,version,notebook) values ($1,1,$2) on conflict do nothing",
            [owner, book],
          )
        : await pool.query(
            "update local_coaching set notebook=$2, version=version+1 where owner_id=$1 and version=$3",
            [owner, book, version],
          )
    return result.rowCount === 1
  })

export { listPracticeTemplates }

export const submitSprite = (owner: string, set: SpriteSet) =>
  withDatabasePool(async (pool) => {
    const result = await pool.query(
      `insert into local_sprite_sets(owner_id,art) values ($1,$2)
       on conflict do nothing returning id,art as "set"`,
      [owner, set],
    )
    return result.rowCount ? customSpriteSchema.parse(result.rows[0]) : null
  })

export const setDefaultSprite = (owner: string, spriteId: string) =>
  withDatabasePool(async (pool) => {
    const result = await pool.query(
      `insert into local_sprite_defaults(owner_id,sprite_id)
       select $1,$2 where local_sprite_choice($1,$2) is not null
       on conflict(owner_id) do update set sprite_id=excluded.sprite_id`,
      [owner, spriteId],
    )
    return result.rowCount === 1
  })

// Resolve the owner independently for reads and writes. An opponent in a
// personal Match may have the same ID, but only the local seat earns evidence.
export async function annotateCandidate(
  owner: string,
  id: string,
  label?: string,
) {
  return withDatabasePool(async (pool) => {
    const target =
      label === undefined ? "local_candidate_choices" : "local_candidate_names"
    const result = await pool.query(
      `insert into ${target}(owner_id,revision_id${label === undefined ? "" : ",label"})
 select $1,sr.id${label === undefined ? "" : ",$4"} from strategy_revisions sr join strategies s on s.id=sr.strategy_id
 where sr.id=$2 and s.owner_user_id=$1 and s.id=$3 and sr.locked_at is not null
 and sr.validation->>'valid'='true' and sr.metadata->'tags' ? 'local-practice'
 ${label === undefined ? "on conflict(owner_id) do update set revision_id=excluded.revision_id" : "on conflict(owner_id,revision_id) do update set label=excluded.label"}`,
      [
        owner,
        id,
        workshopStrategyId(owner),
        ...(label === undefined ? [] : [label]),
      ],
    )
    return result.rowCount === 1
  })
}
export async function candidateBook(owner: string) {
  return withDatabasePool(async (pool) => {
    const { rows } = await pool.query<{
      id: string
      label: string
      sourceHash: string
      selected: boolean
      matchId: string | null
      seed: string
      side: "top" | "bottom"
      arenaId: string
      opponent: string
      opponentRevisionId: string
    }>(
      `
 with mine as (
 select sr.id,coalesce(n.label,sr.metadata->>'label','Untitled') label,sr.source_hash, c.revision_id is not null as selected
 from strategy_revisions sr join strategies s on s.id=sr.strategy_id
 left join local_candidate_names n on n.revision_id=sr.id and n.owner_id=$1
 left join local_candidate_choices c on c.revision_id=sr.id and c.owner_id=$1
 where s.owner_user_id=$1 and s.id=$2 and sr.locked_at is not null and sr.validation->>'valid'='true' and sr.metadata->'tags' ? 'local-practice'
 ), starts as (
 select id, seed,created_at,arena_variant->>'id' arena,
 case when bottom_player_id='player:workshop-local' then 'bottom' else 'top' end side,
 case when bottom_player_id='player:workshop-local' then bottom_strategy_revision_id else top_strategy_revision_id end own,
 case when bottom_player_id='player:workshop-local' then top_strategy_revision_id else bottom_strategy_revision_id end rival,
 case when bottom_player_id='player:workshop-local' then top_player_id else bottom_player_id end opponent
 from local_workshop_matches where rules_version='cowards-rules-v4.0.0' and status='complete' and chronicle is not null
 and 'player:workshop-local' in (bottom_player_id,top_player_id)
 and match_set_id ~ '^match-set:workshop:practice:[0-9a-f-]{36}$'
 )
 select mine.id,label,source_hash as "sourceHash",selected,starts.id as "matchId",seed,side,arena as "arenaId",opponent,rival as "opponentRevisionId"
 from mine left join starts on starts.own=mine.id order by starts.created_at desc nulls last,mine.id
 `,
      [owner, workshopStrategyId(owner)],
    )
    return rows
  })
}

export const readCandidates = async (owner: string) =>
  candidates(await candidateBook(owner), getWorkshopStaticSnapshot().opponents)
