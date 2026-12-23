import { rules, practice, format, configuration } from "../format.mjs"
import { settings, seal } from "./commit.mjs"
import { layout, shape } from "./geometry.mjs"
import assert from "node:assert/strict"
import { existsSync, mkdirSync } from "node:fs"
import { spawn } from "node:child_process"
import { once } from "node:events"
import process from "node:process"
import { read, write } from "../runner.mjs"
import { generate, current, validate } from "./generate.mjs"
import { summary } from "./calibrate.mjs"

export function init(dir, seed) {
  return createPool(dir, generate(seed))
}

// Carry the design forward without importing evidence from a different ruleset.
export function forkPool(source, dir) {
  assert(!existsSync(source + "/operator.lock"), "Source pool is busy")
  assert(!existsSync(source + "/frozen.json"), "Source pool is frozen")
  const pool = read(source + "/pool.json")
  validate(pool)
  for (const slot of pool.slots) {
    delete slot.review
    delete slot.reviews
  }
  return createPool(dir, pool)
}

function createPool(dir, pool) {
  mkdirSync(dir, { mode: 0o700 })
  write(dir + "/pool.json", pool)
  write(dir + "/jobs.json", [])
  write(dir + "/rules.json", rules)
  return pool
}
export function requireCurrentRules(dir) {
  assert(
    existsSync(dir + "/rules.json") &&
      JSON.stringify(read(dir + "/rules.json")) === JSON.stringify(rules),
    "Incompatible calibration. Use 'pnpm atlas NEW_ID fork SOURCE_ID' for a fresh v4 directory.",
  )
}
export function reports(dir, pool) {
  requireCurrentRules(dir)
  const jobs = read(dir + "/jobs.json")
  return pool.slots.slice(0, 35).map((s) => {
    const geometry = current(s).geometry
    const rows = []
    for (const [i, j] of jobs.entries()) {
      if (j.board.geometry !== geometry) continue
      const file = dir + "/trial-" + i + ".json"
      if (!existsSync(file)) return null
      const row = read(file)
      assert.equal(row.geometry, geometry)
      assert.equal(row.ordinal, rows.length)
      rows.push(row.result)
    }
    return rows.length ? summary(rows) : null
  })
}
export async function calibrate(dir, pool) {
  validate(pool)
  requireCurrentRules(dir)
  const jobs = read(dir + "/jobs.json")
  for (const slot of pool.slots.slice(0, 35)) {
    const board = current(slot)
    if (!jobs.some((j) => j.board.geometry === board.geometry))
      for (let ordinal = 0; ordinal < 12; ordinal++)
        jobs.push({ board, ordinal })
  }
  assert(jobs.length <= 480, "Calibration budget exhausted")
  write(dir + "/jobs.json", jobs)
  const workers = Array.from({ length: 4 }, (_, i) =>
    spawn(
      process.execPath,
      [
        "--import",
        "tsx",
        import.meta.dirname + "/worker.mjs",
        dir,
        String(i),
        "4",
      ],
      { stdio: "inherit" },
    ),
  )
  const codes = await Promise.all(workers.map((w) => once(w, "exit")))
  assert(
    codes.every(([code]) => code === 0),
    "Interrupted calibration. Resume after review.",
  )
  const results = reports(dir, pool)
  assert(results.every(Boolean))
  return results
}

export function freezeInput(
  dir,
  pool,
  { teams, days, cutoff, edition, openingMinutes = 30 },
) {
  validate(pool)
  const rehearsal = days === 2
  if (!rehearsal) {
    const results = reports(dir, pool)
    results.forEach((result, i) => {
      assert(result, "Finish calibration")
      const slot = pool.slots[i]
      assert(
        !result.warnings.length ||
          slot.review?.geometry === current(slot).geometry,
        "Review slot " + (i + 1),
      )
    })
  }
  const boards = pool.slots.map(current)
  const selected = rehearsal
    ? boards.slice(39)
    : [...boards.slice(0, days), ...boards.slice(12, 35)]
  const atlas = seal(
    settings({
      rules,
      practice,
      roster: teams,
      days,
      openingMinutes,
      cutoff,
      edition,
    }),
    selected,
  )
  const input = {
    format,
    rehearsal,
    teams,
    cutoff,
    days,
    openingMinutes,
    ...(edition ? { edition } : {}),
    atlas,
  }
  configuration(input)
  return input
}

export function revise(pool, index, change) {
  const slot = pool.slots[index]
  const { reason, option, review, ...patch } = change
  assert(
    slot &&
      typeof reason === "string" &&
      reason.trim().length >= 5 &&
      reason.length <= 500,
    "Give a reason",
  )
  assert(
    Object.keys(patch).every((k) =>
      ["name", "terrainStones", "atlasStarts", "terrain", "formation"].includes(
        k,
      ),
    ),
  )
  if (review === true) {
    assert(!Object.keys(patch).length && option === undefined)
    slot.review = { reason, geometry: current(slot).geometry }
    ;(slot.reviews ??= []).push(slot.review)
  } else {
    const base = option === undefined ? current(slot) : slot.options[option - 1]
    assert(base)
    const board = layout({ ...base, ...patch })
    // Withdrawn and alternative shapes remain in their original partitions.
    for (const other of pool.slots)
      if (other !== slot) {
        for (const b of [...other.options, ...other.edits.map((e) => e.board)])
          assert.notEqual(
            shape(board.terrainStones),
            shape(b.terrainStones),
            "Shape already reserved",
          )
      }
    slot.edits.push({ reason, board })
    delete slot.review
  }
  validate(pool)
  return pool
}
