import assert from "node:assert/strict"
import { arenaStarts, duelSlot } from "@cowards/spec"
import { execFileSync } from "node:child_process"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs"
import { resolve } from "node:path"
import process from "node:process"
import { json as input } from "node:stream/consumers"
import { hash, rules, slug } from "../format.mjs"
import { write } from "../runner.mjs"
import { Season } from "../season.mjs"
import { clearance, closedBatches, collect } from "./evidence.mjs"
import { rank } from "./highlights.mjs"
import { artwork, asset, codePage, file, json, matchPage } from "./pages.mjs"
import { fixtures, profile, report, scoreSheet } from "./report.mjs"

export function publish(season, grant, target) {
  assert(!existsSync(target), "Choose a fresh export name")
  const draft = mkdtempSync(target + "-building-")
  try {
    const put = (name, value) => write(draft + "/" + name, value)
    const edition = hash(season.plan.id)
    const order = season.s.releases.flatMap((r) => r.jobs)
    const arenas = new Map()
    let index = 0
    const { games, codes, sessions, decision, cup } = collect(
      season,
      grant,
      (g, replay) => {
        assert.equal(order[index++].key, g.key)
        if (!arenas.has(g.arena)) {
          const board = season.boards.find((b) => b.id === g.arena)
          arenas.set(g.arena, {
            id: g.arena,
            name: board.name,
            bounds: board.initialBounds,
            terrain: replay.opening.terrain,
            starts: arenaStarts(board),
          })
        }
        const { bottomPlayerId, topPlayerId } = duelSlot(g.ordinal)
        Object.assign(g, { bottomPlayerId, topPlayerId })
        g.file = file(g)
        g.events = "events-" + g.key + ".json"
        const events = json(replay.events)
        g.eventsHash = hash(events)
        put(g.events, events)
        put(
          g.file,
          matchPage(g, replay, order[index], edition, season.config.rehearsal),
        )
      },
    )
    for (const c of codes.values()) put(c.file, codePage(c))
    const { cutoff } = season.config
    const data = {
      format: "championship-spectator-v1",
      edition,
      rehearsal: season.config.rehearsal,
      ...(cup.length ? { championship: season.config.edition, cup } : {}),
      rules,
      cutoff,
      arenas: [...arenas.values()],
      teams: season.teams.map((t) => profile(games, t)),
      sessions,
      games,
      decision,
      ...rank(games, season.teams, cutoff, grant.pins),
    }
    assert(
      Object.keys(grant.cues ?? {}).every((k) =>
        games.some((g) => g.key === k),
      ),
      "Unknown Match cue",
    )
    put(
      "results.js",
      "showResults(" +
        json(
          games.map(
            ({ key, bottom, top, day, stage, arenaName, first, winner }) => ({
              key,
              bottom,
              top,
              day,
              stage,
              arenaName,
              first,
              winner,
            }),
          ),
        ) +
        ")",
    )
    put("dataset.json", data)
    put("scores.csv", scoreSheet(games))
    put("report.html", report(data))
    if (!data.rehearsal)
      assert(
        season.teams.every((t) => grant.art?.[t]),
        "Review every team costume",
      )
    put("art.js", "const costumes=" + json(artwork(season.teams, grant.art)))
    put("fixtures.js", "const fixtures=" + json(fixtures(data)))
    for (const name of ["index.html", "site.css", "home.js", "match.css"])
      put(name, asset(name))
    // Only archive the fresh allowlisted directory. Never walk the season store.
    execFileSync("zip", ["-q", "-X", "championship.zip", "-r", "."], {
      cwd: draft,
    })
    execFileSync("unzip", ["-tq", "championship.zip"], { cwd: draft })
    renameSync(draft, target)
    return {
      target,
      matches: games.length,
      programs: codes.size,
      picks: data.picks,
    }
  } finally {
    rmSync(draft, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  process.umask(0o077)
  const [id, action, name] = process.argv.slice(2)
  assert(slug(id))
  const dir = resolve(".strategy-lab/championship", id)
  const lock = dir + "/operator.lock"
  writeFileSync(lock, String(process.pid), { flag: "wx" })
  try {
    const season = new Season(dir)
    if (action === "review")
      console.log(
        JSON.stringify(clearance(season, closedBatches(season)), null, 2),
      )
    else {
      assert(
        action === "export" && slug(name),
        "Expected review or export NAME",
      )
      const root = resolve(".strategy-lab/spectator")
      mkdirSync(root, { recursive: true })
      console.log(
        publish(season, await input(process.stdin), root + "/" + name),
      )
    }
  } finally {
    unlinkSync(lock)
  }
}
