import assert from "node:assert/strict"
import { cpSync, mkdirSync } from "node:fs"
import { metered } from "./window-budget.mjs"
import { Season } from "../season.mjs"
import { bind, matrix, points, digest } from "../format.mjs"
import { write, publicReplay } from "../runner.mjs"

// Only split a two-day pilot after release, before either revision starts.
// Preserve the release, all private ownership checks and the exact opening.
export function split(s) {
  assert(!metered(s.s.authors?.budget), "Cannot fork a window ledger")
  assert(
    s.config.rehearsal &&
      !s.config.edition &&
      s.day === 1 &&
      s.s.stage === "released" &&
      s.s.authors?.policy === "A",
  )
  assert(!s.s.comparison && s.s.authors.budget.days === 2)
  s.checkRelease(s.s.releases[0])
  const paths = ["-a", "-c"].map((suffix) => s.dir + suffix)
  for (const path of paths) mkdirSync(path, { mode: 0o700 })
  for (const [index, path] of paths.entries()) {
    for (const part of [
      "plan.json",
      "state.json",
      "objects",
      "fielded",
      "matches",
      "releases",
      "runner",
    ])
      cpSync(s.dir + "/" + part, path + "/" + part, {
        recursive: true,
        force: false,
        errorOnExist: true,
      })
    const branch = new Season(path)
    branch.s.authors.policy = index === 0 ? "A" : "C"
    branch.s.comparison = branch.s.authors.policy
    branch.open()
  }
  s.s.comparison = "split"
  s.save()
}

// A separate post-lock Smoke check against the identical released opponent.
// Neither seat can inspect it during development. Never add these points to standings.
export function compare(base) {
  const branches = ["-a", "-c"].map((suffix) => new Season(base + suffix))
  const [a] = branches
  assert.deepEqual(
    branches.map((s) => s.s.comparison),
    ["A", "C"],
  )
  for (const s of branches) {
    assert(
      s.config.rehearsal &&
        !s.config.edition &&
        s.day === 2 &&
        s.s.stage === "released" &&
        s.s.comparison === s.s.authors.policy,
    )
    s.audit()
    assert.deepEqual(s.s.releases[0], a.s.releases[0])
    assert.equal(s.s.plan, a.s.plan)
  }
  const [team, rival] = a.teams
  const report = branches.map((s) => {
    const t = s.current[team]
    const condition = matrix(
      [team, rival],
      s.config.practice,
      "evaluation",
      2,
    )[2]
    const row = bind(s.plan.id, condition, {
      [team]: t.selected,
      [rival]: s.s.days[0][rival].selected,
    })
    const familiar = s.run(row)
    const fresh = s
      .releaseData(s.s.releases[1])
      .games.filter(
        (g) =>
          [g.bottom, g.top].includes(team) && [g.bottom, g.top].includes(rival),
      )
    const evidence = publicReplay(s.dir, row)
    const practice = t.practice.filter((p) => p.status === "verified")
    const elapsedMs = t.locked - t.started
    return {
      policy: s.s.comparison,
      snapshot: t.launches[0].snapshot,
      elapsedMs,
      verified: practice.length,
      perMinute: (60000 * practice.length) / elapsedMs,
      practiceMs: practice.map((p) => p.ended - p.started),
      calls: t.usage.length,
      familiar: points(familiar.winner, team),
      familiarTrace: digest(evidence.events.slice(1)),
      fresh: fresh.map((g) => points(g.winner, team)),
      freshTraces: fresh.map((g) =>
        digest(s.feed(team, g.matchId).events.slice(1)),
      ),
    }
  })
  assert.equal(report[0].snapshot, report[1].snapshot)
  write(base + "/comparison-report.json", report)
  return report
}
