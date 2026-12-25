import console from "node:console"
import assert from "node:assert/strict"
import process from "node:process"
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"
import { pool } from "../league/pool.mjs"
import { allocation, seal, settings } from "./atlas/commit.mjs"
import { disposableBoards } from "./atlas/generate.mjs"
import { scripted } from "./authors/double.mjs"
import { wave } from "./authors/loop.mjs"
import { format, practice, rules, slug } from "./format.mjs"
import { parallel } from "./parallel.mjs"
import { build, read, write } from "./runner.mjs"
import { prepare, Season } from "./season.mjs"

export function trial(teams, cutoff, exclude = []) {
  const edition = { year: 2026, number: 1 }
  const days = 2
  const spec = settings({
    rules,
    practice,
    days,
    cutoff,
    roster: teams,
    edition,
  })
  const boards = disposableBoards(allocation(days, edition).length, exclude)
  return {
    format,
    days,
    teams,
    cutoff,
    edition,
    rehearsal: true,
    atlas: seal(spec, boards),
  }
}

const opening = {
  comet: pool.reckless,
  ember: pool.cautious,
  tide: pool.pincer,
  luna: pool.relay,
}
const teams = Object.keys(opening).map((id) => ({ id, model: "fixture-" + id }))
const budget = {
  fixture: true,
  days: 2,
  policy: "A",
  calls: 32,
  qualification: 1,
  identity: 1,
  cup: 3,
  computeUsd: 1,
  contingencyUsd: 5,
  entries: teams.map(({ model }, i) => ({
    model,
    transport: i ? "ollama" : "responses",
    digest: "fixture",
  })),
}
function author(s, team) {
  const steps = []
  const seat = s.current[team]
  const stage = seat.cup?.stage
  let source =
    s.day === 1
      ? opening[team]
      : s.day === 2 && team === "comet"
        ? pool.haven
        : null
  // Force a level tie by giving both sides of the first semifinal the
  // same program. Both reserves must use that lock.
  if (stage === "semi" && seat.cup.tie === 1) source = pool.pincer
  if (stage === "final-b" && seat.cup.side === 0) source = pool.contest
  if (s.day > 1)
    steps.push({ tool: "feed", args: { day: s.s.releases.length } })
  if (source)
    steps.push(
      {
        tool: "shell",
        args: { command: "cat > draft.ts <<'END'\n" + source + "\nEND" },
      },
      { tool: "submit", args: { file: "draft.ts" } },
    )
  else steps.push({ tool: "retain" })
  if (stage === "final-b" && source)
    steps.push({
      tool: "notes",
      args: {
        statement:
          "Scripted change for the last four boards. Contest may gain space at the cost of early contact.",
        notebook: "PRIVATE-DEMO-NOTE",
      },
    })
  steps.push({ tool: "finish" })
  return scripted(steps, (packet, i) => {
    assert.equal(packet.team, team)
    if (stage) assert.deepEqual(packet.cup, seat.cup)
    if (i === 0 && s.day > 1) assert(packet.feedback.files.includes("draft.ts"))
  })
}

async function demo(dir) {
  let s = new Season(dir)
  assert(s.config.rehearsal && s.config.edition)
  assert.deepEqual(s.config.roster, teams)
  while (true) {
    if (["ready", "released"].includes(s.s.stage)) {
      if (s.day < s.config.days) s.open()
      else if (s.latest().decision.next) s.tiebreak()
      else if (s.latest().cup?.champion) break
      else s.cup()
    }
    if (s.s.stage === "open") {
      const doubles = Object.fromEntries(
        Object.keys(s.current).map((team) => [team, author(s, team)]),
      )
      await wave(s, budget, { width: 2, doubles })
      s.freeze()
    }
    const { id, jobs } = s.s.batch
    console.log(new Date().toISOString(), id, jobs.length)
    const before = s.feed(s.teams[0])
    const first = jobs[0]
    const path = dir + "/matches/" + first.key + ".json"
    if (!existsSync(dir + "/runner")) {
      assert.equal(id, "day-1")
      assert.throws(() => s.play(1), /Technical dispatch/)
      assert.equal(read(path).attempts[0].status, "technical")
      assert.throws(() => s.release())
      assert.deepEqual(s.feed(s.teams[0]), [])
      build(dir)
      await parallel(s, 3, { resume: true })
    }
    if (s.s.stage === "frozen") {
      s.play(1)
      const completed = read(path)
      assert.throws(() => s.feed(s.teams[0], first.matchId))
      assert.deepEqual(s.feed(s.teams.at(-1)), before)
      s = new Season(dir)
      s.intervene("restart")
      await parallel(s, 3)
      assert.deepEqual(read(path), completed)
    }
    const release = s.release()
    assert.deepEqual(new Season(dir).release(), release)
    assert.deepEqual(s.feed(s.teams[0]), s.feed(s.teams.at(-1)))
    console.log(new Date().toISOString(), id, release.cup ?? release.table)
  }
  write(dir + "/audit.json", s.audit())
  console.log("Closed scripted rehearsal", s.status())
}
if (import.meta.main) {
  process.umask(0o077)
  const [id, excluded] = process.argv.slice(2)
  assert(slug(id) && (!excluded || slug(excluded)))
  const root = resolve(".strategy-lab/championship")
  mkdirSync(root, { recursive: true })
  const dir = root + "/" + id
  if (!existsSync(dir)) {
    const skip = excluded
      ? read(
          resolve(".strategy-lab/atlas", excluded, "pool.json"),
        ).slots.flatMap((s) => [...s.options, ...s.edits.map((e) => e.board)])
      : []
    prepare(dir, trial(teams, 4, skip))
  }
  const lock = dir + "/operator.lock"
  writeFileSync(lock, String(process.pid), { flag: "wx" })
  try {
    await demo(dir)
  } finally {
    unlinkSync(lock)
  }
}
