import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import {
  bind,
  digest,
  hash,
  matrix,
  resolution,
  revision,
  schedule,
  standings,
} from "../format.mjs"
import { publicReplay, verify } from "../runner.mjs"
import { cupRelease } from "../cup.mjs"
import { inspect } from "./highlights.mjs"

const sides = ["bottom", "top"]
export function closedBatches(season) {
  const { config, plan, s, teams } = season
  // Legacy disposable seasons end after the league. An edition always
  // requires every stage through the decisive final release.
  assert(
    (config.edition
      ? season.day === config.days + (config.cutoff === 8 ? 4 : 3)
      : config.rehearsal && config.days === 2 && season.day === config.days) &&
      !s.comparison &&
      s.stage === "released" &&
      !s.batch &&
      s.releases.length >= config.days,
    "Requires a closed disposable season",
  )
  const batches = [],
    league = [],
    ties = []
  let decision
  const rows = schedule(config)
  for (const [i, ref] of s.releases.entries()) {
    if (ref.id.startsWith("cup-")) {
      const data = season.releaseData(ref)
      const batch = cupRelease(
        season,
        batches.at(-1).data,
        ref,
        data.games,
        data.day,
      )
      assert.deepEqual(data, batch.data)
      batches.push({ ...batch, jobs: ref.jobs })
      continue
    }
    assert(!batches.at(-1)?.data.cup)
    const day = Math.min(i + 1, config.days)
    const tie = i >= config.days
    assert.equal(ref.id, tie ? "tie-" + (i - config.days + 1) : "day-" + day)
    const data = season.releaseData(ref)
    assert.equal(data.id, ref.id)
    assert.equal(data.day, day)
    const locks = s.days[day - 1]
    const entries = Object.fromEntries(
      teams.map((t) => {
        assert(locks[t].locked <= ref.locked)
        if (!tie) assert.equal(data.statements[t], locks[t].statement)
        return [t, locks[t].selected]
      }),
    )
    const conditions = tie
      ? matrix(
          decision.next.teams,
          config.reserves[i - config.days],
          "tiebreak",
          day,
        )
      : day === 1
        ? [...rows[0], ...rows[1]]
        : rows[day]
    assert.equal(
      ref.jobs.length,
      conditions.length,
      "Incomplete frozen schedule",
    )
    for (const [i, r] of conditions.entries()) {
      const job = ref.jobs[i]
      assert.deepEqual(
        job,
        bind(plan.id, r, entries),
        "Wrong frozen schedule for " + job.matchId,
      )
    }
    assert.equal(data.games.length, ref.jobs.length)
    if (tie) ties.push(data.games)
    else league.push(...data.games.filter((g) => g.stage === "league"))
    const table = standings(teams, league)
    assert.deepEqual(data.table, table)
    decision =
      day === config.days
        ? resolution(table, config.cutoff, ties, config.reserves.length)
        : null
    assert.deepEqual(data.decision, decision)
    batches.push({ jobs: ref.jobs, entries, data })
  }
  assert(!decision.next, "Resolve consequential ties before disclosure")
  if (config.edition) {
    assert(batches.at(-1).data.cup?.champion, "Finish Cup before disclosure")
    if (!config.rehearsal)
      assert(
        s.authors?.policy === "A" &&
          s.authors.budget.profiles.every((p) => !p.fixture),
      )
  }
  return batches
}

export function clearance(season, batches) {
  const approvals = Object.fromEntries(
    season.teams.map((team) => [
      team,
      [
        ...new Set(
          batches.map((b) => b.entries[team]?.sourceHash).filter(Boolean),
        ),
      ],
    ]),
  )
  return {
    closed: false,
    season: season.plan.id,
    releases: digest(season.s.releases.map((r) => r.hash)),
    approvals,
  }
}

// Explicit review of each digest is required. This check catches common
// mistakes in reviewed text. No automatic scanner can certify disclosure.
export function safe(text) {
  assert(
    typeof text === "string" &&
      text.isWellFormed() &&
      !/[\0\u202a-\u202e\u2066-\u2069]|-----BEGIN .*PRIVATE KEY|\b(?:sk-[\w-]{12,}|gh[pousr]_\w{12,}|AKIA[A-Z0-9]{16}|bearer\s+[\w.-]{6,})|(?:api[_-]?key|password|access[_-]?token|secret)\s*["']?\s*[:=]/i.test(
        text,
      ),
    "Unsafe disclosure",
  )
  return text
}

// This adapter is independent of the stage. Pass the matching lock for
// each half of a final and the latest lock for any subsequent reserve.
export function programs(row, entries, approvals, load) {
  return sides.map((side) => {
    const team = row[side],
      entry = row[side + "Revision"]
    try {
      assert.deepEqual(entry, entries[team])
      assert.deepEqual(entry, revision(row.season, team, entry.sourceHash))
      assert(
        Array.isArray(approvals[team]) &&
          approvals[team].includes(entry.sourceHash),
      )
      const source = safe(load(entry.sourceHash, team))
      assert(source.trim() && hash(source) === entry.sourceHash)
      return {
        team,
        language: "TypeScript",
        ...entry,
        file: "code-" + hash(entry.id) + ".html",
        source,
      }
    } catch {
      throw Error(
        "Incomplete or unsafe Strategy for " +
          row.matchId +
          " · " +
          side +
          " · " +
          team,
      )
    }
  })
}

function resources(turn) {
  const measured = {}
  for (const key of [
    "inputTokens",
    "outputTokens",
    "cachedTokens",
    "reasoningTokens",
    "costUsd",
    "queueMs",
    "latencyMs",
  ]) {
    measured[key] =
      turn.usage.length &&
      turn.usage.every((u) => Number.isFinite(u[key]) && u[key] >= 0)
        ? turn.usage.reduce((n, u) => n + u[key], 0)
        : null
  }
  return {
    ...measured,
    elapsedMs: turn.locked - turn.started,
    practices: turn.practice.filter((p) => p.status === "verified").length,
  }
}

export function collect(season, grant, save) {
  const batches = closedBatches(season)
  const expected = clearance(season, batches)
  assert(
    grant?.closed === true &&
      expected.season === grant.season &&
      expected.releases === grant.releases,
    "Review this exact closed season before enabling source disclosure",
  )
  const games = [],
    codes = new Map(),
    sessions = []
  for (const { jobs, entries, data } of batches) {
    for (const [i, row] of jobs.entries()) {
      const board = season.boards.find((b) => b.id === row.arena)
      const code = programs(row, entries, grant.approvals, (id, t) => {
        const src = season.load(id)
        assert.equal(
          hash(
            readFileSync(season.dir + "/fielded/" + row.day + "-" + t + ".ts"),
          ),
          id,
        )
        assert.deepEqual(season.owned(t, entries[t].id), entries[t])
        return src
      })
      for (const c of code) codes.set(c.id, c)
      const replay = publicReplay(season.dir, row)
      const checked = verify(
        row,
        board,
        readFileSync(season.dir + "/matches/" + row.key + ".gz"),
      )
      // The wire format encodes absent clock slots in arrays as null.
      assert.equal(
        digest(checked.replay),
        digest(replay),
        "Projection mismatch for " + row.matchId,
      )
      assert.deepEqual(data.games[i], season.backend.evidence(season.dir, row))
      assert.deepEqual(data.games[i], {
        ...checked.result,
        replay: data.games[i].replay,
      })
      const record = {
        ...checked.result,
        key: row.key,
        arenaName: board.name,
        geometry: row.geometry,
        programs: code.map(({ team, language, id, sourceHash, file }) => ({
          team,
          language,
          id,
          sourceHash,
          file,
        })),
        highlights: inspect(
          replay,
          checked.result.winner,
          grant.cues?.[row.key],
        ),
      }
      games.push(record)
      save(record, replay)
    }
    if (data.id.startsWith("day-") || data.cup?.reserve === 0)
      for (const team of Object.keys(entries)) {
        const turn = season.s.days[data.day - 1][team]
        sessions.push({
          team,
          day: data.day,
          ...(data.cup ? { stage: data.cup.stage } : {}),
          revision: entries[team].id,
          statement: safe(data.statements[team]),
          resources: resources(turn),
        })
      }
  }
  assert.equal(new Set(games.map((g) => g.key)).size, games.length)
  const cup = batches
    .filter((b) => b.data.cup)
    .map(({ data }) => ({
      ...data.cup,
      day: data.day,
      arenas: data.openings.map((o) => o.board.id),
    }))
  return { games, codes, sessions, cup, decision: batches.at(-1).data.decision }
}
