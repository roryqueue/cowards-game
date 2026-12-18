// Read-only planning. Nothing in this file can launch a provider or a Match.
import assert from "node:assert/strict"
import { readdirSync, statSync } from "node:fs"
import { resolve } from "node:path"
import process from "node:process"
import { candidate, estimate } from "./authors/providers.mjs"
import { slug } from "./format.mjs"
import { read } from "./runner.mjs"
import { Season } from "./season.mjs"
import { closedBatches } from "./spectator/evidence.mjs"

const shortlist = [
  candidate,
  "qwen3.5:4b",
  "ministral-3:3b",
  "phi4-mini:3.8b",
  "granite4:3b",
  "olmo-3:7b-instruct",
  "gemma4:e2b",
  "nemotron-3-nano:4b",
  "ministral-3:8b",
  "qwen3.5:9b",
  "gemma4:e4b",
  "granite3.3:2b",
  "qwen3.5:2b",
  "ministral-3:14b",
  "gemma4:12b",
  "granite3.3:8b",
]
export function scenario(n, days) {
  assert([8, 12, 16].includes(n) && [10, 12].includes(days))
  const small = n === 8
  const entries = shortlist
    .slice(0, n)
    .map((model, i) =>
      i
        ? { model, transport: "ollama", digest: "0".repeat(64) }
        : { model, transport: "responses" },
    )
  const budget = estimate({
    days,
    entries,
    calls: 32,
    openingCalls: 64,
    qualification: 2,
    identity: 1,
    cup: small ? 3 : 4,
    retryCalls: 32,
    workload: { input: 5000, cached: 2000, output: 1200 },
    computeUsd: { 8: 20, 12: 32, 16: 50 }[n],
    contingencyUsd: 15,
  })
  const round = 2 * n * (n - 1)
  const cup = small ? 68 : 116
  const sessions = small ? 8 : 16
  return {
    n,
    days,
    league: round * days,
    exhibition: round,
    cup,
    base: round * (days + 1) + cup,
    extra: 2 * round + (small ? 24 : 56),
    leagueSessions: n * days,
    cupSessions: sessions,
    authorHours: (n * (days + 1) + sessions) / 4,
    // Qualification twice and identity once, two additional local candidates
    // through qualification, and one spare window per entrant.
    supportHours: (4 * n + 4) / 4,
    hits: budget.expectedUsd,
    misses: budget.cacheMissUsd,
    ceiling: budget.ceilingUsd,
    withinBudget: budget.admit,
  }
}

function size(dir, skip = []) {
  return readdirSync(dir).reduce(
    (sum, name) =>
      sum + (skip.includes(name) ? 0 : statSync(dir + "/" + name).size),
    0,
  )
}
export function measure(s, out) {
  assert(s.config.rehearsal && s.config.edition)
  const batches = closedBatches(s)
  const jobs = batches.flatMap((b) => b.jobs)
  const data = read(out + "/dataset.json")
  assert.deepEqual(
    data.games.map((g) => g.key),
    jobs.map((j) => j.key),
  )
  const attempts = jobs
    .map((j) => {
      s.backend.evidence(s.dir, j)
      const log = read(s.dir + "/matches/" + j.key + ".json")
      assert.equal(
        log.attempts.filter((a) => a.status === "verified").length,
        1,
      )
      return log.attempts
    })
    .flat()
  const times = attempts
    .filter((a) => a.status === "verified")
    .map((a) => a.ended - a.started)
    .sort((a, b) => a - b)
  const executionMs = s.s.releases.reduce((n, r) => n + r.at - r.locked, 0)
  const turns = s.s.days.flatMap((d) => Object.values(d))
  const calls = turns.flatMap((t) => t.usage)
  const sum = (a, f) => a.reduce((n, v) => n + f(v), 0)
  return {
    matches: jobs.length,
    stages: Object.fromEntries(
      Object.entries(Object.groupBy(data.games, (g) => g.stage)).map(
        ([k, v]) => [k, v.length],
      ),
    ),
    events: sum(data.games, (g) => g.highlights.events),
    violations: sum(data.games, (g) => g.violations),
    technical: attempts.filter((a) => a.status === "technical").length,
    executionMs,
    elapsedMs:
      s.s.releases.at(-1).at - Math.min(...turns.map((t) => t.started)),
    medianMs: times[Math.floor(times.length / 2)],
    p90Ms: times[Math.floor(times.length * 0.9)],
    sessions: turns.length,
    calls: calls.length,
    estimatedInput: sum(calls, (u) => u.inputTokens),
    estimatedOutput: sum(calls, (u) => u.outputTokens),
    fees: sum(calls, (u) => u.costUsd),
    evidenceBytes: size(s.dir + "/matches"),
    siteBytes: size(out, ["championship.zip"]),
    zipBytes: statSync(out + "/championship.zip").size,
  }
}
export function project(row, m) {
  const count = row.base + row.extra
  const hours = (n) => (n * m.executionMs) / m.matches / 3600000
  const full = hours(count) + row.authorHours + row.supportHours
  return {
    ...row,
    executionHours: hours(row.base),
    reserveHours: hours(row.extra),
    operatorHours: full,
    // One external meter assumption for the whole machine, including local inference.
    energyUsd: full * 0.18 * 0.3,
    evidenceGB: (count * m.evidenceBytes) / m.matches / 1e9,
    siteGB: (count * m.siteBytes) / m.matches / 1e9,
    archiveGB: (count * m.zipBytes) / m.matches / 1e9,
  }
}
if (import.meta.main) {
  const [id, site] = process.argv.slice(2)
  let measured
  if (id) {
    assert(slug(id) && slug(site))
    measured = measure(
      new Season(resolve(".strategy-lab/championship", id)),
      resolve(".strategy-lab/spectator", site),
    )
  }
  const scenarios = [8, 12, 16].flatMap((n) =>
    [12, 10].map((d) => scenario(n, d)),
  )
  console.log(
    JSON.stringify(
      {
        shortlist,
        measured,
        scenarios: measured
          ? scenarios.map((r) => project(r, measured))
          : scenarios,
      },
      null,
      2,
    ),
  )
}
