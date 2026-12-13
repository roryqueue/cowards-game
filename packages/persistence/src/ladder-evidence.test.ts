import { randomUUID } from "node:crypto"
import { Pool } from "pg"
import { describe, expect, it, vi } from "vitest"
import {
  createGoTrialEvidenceResolver,
  TrialEvidenceUnavailable,
  scheduleTrialLadderSeason,
} from "./ladder.js"
import { createFixtureMatchSetEvidenceResolver } from "./matchset-service.js"
import { migrate } from "./migrations.js"
import { createRepositories } from "./repositories.js"
import { createDevelopmentSeedData } from "./seed.js"

const env = {
  COWARDS_GO_BACKEND_URL: "http://127.0.0.1:8087",
  COWARDS_GO_BACKEND_INTERNAL_TOKEN: "private-server-token",
}
const seasonId = "trial-season:test"
const input = {
  purpose: "counted",
  evaluationInstant: "2026-12-13T00:00:00.000Z",
  entrants: ["revision:one", "revision:two"].map((id) => ({
    entrantKey: id,
    strategyRevisionId: id,
  })),
} as const

describe("counted trial authority boundary", () => {
  it.each([
    { COWARDS_LOCAL_WORKSHOP: "1" },
    { COWARDS_GO_BACKEND_INTERNAL_TOKEN: "" },
    { COWARDS_GO_BACKEND_URL: "http://remote.test" },
  ])(
    "rejects unavailable configuration before sending any credentials",
    async (override) => {
      const request = vi.fn<typeof globalThis.fetch>()
      await expect(
        createGoTrialEvidenceResolver(
          seasonId,
          { ...env, ...override },
          request,
        ).resolve(input),
      ).rejects.toThrow(TrialEvidenceUnavailable)
      expect(request).not.toHaveBeenCalled()
    },
  )
  it("forwards only the Season, instant and revision IDs and redacts failures", async () => {
    const request = vi.fn<typeof globalThis.fetch>(
      async () => new Response("private diagnostics", { status: 503 }),
    )
    await expect(
      createGoTrialEvidenceResolver(seasonId, env, request).resolve(input),
    ).rejects.toEqual(new TrialEvidenceUnavailable())
    const [url, options] = request.mock.calls[0]!
    expect(String(url)).toBe(
      env.COWARDS_GO_BACKEND_URL + "/internal/integrity/trial-evidence",
    )
    expect(options).toMatchObject({
      method: "POST",
      redirect: "error",
      cache: "no-store",
      headers: {
        "X-Cowards-Internal-Token": env.COWARDS_GO_BACKEND_INTERNAL_TOKEN,
      },
    })
    expect(JSON.parse(String(options?.body))).toEqual({
      seasonId,
      evaluationInstant: input.evaluationInstant,
      revisionIds: ["revision:one", "revision:two"],
    })
  })
  it("rejects even well-formed fixture evidence returned by a server", async () => {
    const { executionEntrants, ...identity } =
      await createFixtureMatchSetEvidenceResolver().resolve(input)
    const request = async () =>
      Response.json({ ...identity, entrants: Object.values(executionEntrants) })
    await expect(
      createGoTrialEvidenceResolver(seasonId, env, request).resolve(input),
    ).rejects.toThrow(TrialEvidenceUnavailable)
  })

  it.runIf(process.env.DATABASE_URL)(
    "rolls back a real full Season when PostgreSQL has no installed production authority",
    async () => {
      const schema = "trial_evidence_" + randomUUID().replaceAll("-", "")
      const admin = new Pool({ connectionString: process.env.DATABASE_URL })
      const pool = new Pool({
        connectionString: process.env.DATABASE_URL,
        options: "-c search_path=" + schema,
      })
      try {
        await admin.query("create schema " + schema)
        await migrate(pool)
        await pool.query(
          "insert into trial_ladder_seasons(id,slug,name,season_seed,status) values ($1,'test','Test','seed','open')",
          [seasonId],
        )
        const repo = createRepositories(pool)
        const starter = createDevelopmentSeedData().revisions[0]!
        for (let i = 0; i < 4; i++) {
          const userId = "user:" + i
          const strategyId = "strategy:" + i
          const revision = { ...starter, strategyId, id: "revision:" + i }
          await repo.upsertUser({ id: userId, displayName: userId })
          await repo.upsertStrategy({
            id: strategyId,
            ownerUserId: userId,
            name: strategyId,
          })
          await repo.insertStrategyRevision(revision)
          await repo.lockStrategyRevision(revision.id)
          await pool.query(
            `insert into trial_ladder_entries
           (id,season_id,owner_user_id,owner_handle,strategy_id,strategy_revision_id,snapshot,entry_index)
           values ($1,$2,$3,$3,$4,$5,$6,$7)`,
            [
              "entry:" + i,
              seasonId,
              userId,
              strategyId,
              revision.id,
              {
                sourceHash: revision.sourceHash,
                strategyRevisionId: revision.id,
              },
              i,
            ],
          )
        }
        const request = vi.fn<typeof globalThis.fetch>()
        await expect(
          scheduleTrialLadderSeason(pool, {
            seasonId,
            evidenceResolver: createGoTrialEvidenceResolver(
              seasonId,
              env,
              request,
            ),
          }),
        ).rejects.toThrow(/installed authority publication/)
        expect(request).not.toHaveBeenCalled()
        expect(
          (
            await pool.query(
              `select status,
          (select count(*)::int from match_jobs) as jobs,
          (select count(*)::int from trial_ladder_schedule_runs) as runs
          from trial_ladder_seasons where id=$1`,
              [seasonId],
            )
          ).rows,
        ).toEqual([{ status: "open", jobs: 0, runs: 0 }])
      } finally {
        await pool.end()
        await admin.query("drop schema if exists " + schema + " cascade")
        await admin.end()
      }
    },
    30000,
  )
})
