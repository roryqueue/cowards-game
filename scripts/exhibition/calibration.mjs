// Frozen inputs from two separate development sessions. No author prompts.
import assert from "node:assert/strict"
import { mkdirSync, readFileSync } from "node:fs"
import { validatePracticeSource } from "../../apps/runtime-service/src/local-provider.ts"
import { checkOpening } from "../../apps/runtime-service/src/local.ts"
import { digest, identity, schedule } from "../balance/counterplay/schedule.mjs"
import {
  hash,
  images,
  protocol,
  settings,
  pairsBrief,
  brief,
  rivals,
} from "./design.mjs"
import { ensure, load, read, save, sourcePath, write } from "./session.mjs"
import { rawBytes, rawPath, verify } from "./evidence.mjs"

export const probes = ["alpha", "beta"]
export const candidates = ["pincer", "a1", "b1", "a2", "b2"]
export const opponents = ["cautious", ...candidates]
export const names = {
  alpha: "Astra 25",
  beta: "Sol 25",
  cautious: "Cautious",
  pincer: "Pincer",
  a1: "Astra 1",
  b1: "Sol 1",
  a2: "Astra 2",
  b2: "Sol 2",
}
export const rule = {
  minimum: 2,
  maximum: 6,
  opponentMin: 1,
  opponentMax: 7,
  disagreements: 2,
  pairs: [
    ["a1", "b1"],
    ["a1", "b2"],
    ["a2", "b1"],
    ["a2", "b2"],
  ],
  order: [
    "different outcomes descending",
    "absolute deviation ascending",
    "schedule order",
  ],
}
export function calibrationRows(entries) {
  const hashes = Object.fromEntries(
    Object.keys(names).map((id) => [id, entries[id].sha]),
  )
  assert.equal(
    new Set(Object.values(hashes)).size,
    8,
    "Duplicate calibration Strategy",
  )
  const games = opponents.flatMap((b) => probes.map((a) => a + "-" + b))
  return schedule(games, ["E"])
    .filter((r) => r.arena === "smoke")
    .map((row) => ({
      ...row,
      stage: "calibration",
      key: "calibration-" + row.group,
      match: identity(row, { [settings.orders]: hashes }),
    }))
}
function manifest(entries, imageIds, provenance, controls) {
  const rows = calibrationRows(entries)
  const { versions, tuple, runtime, lock, node, limit, soldiers } = protocol()
  return {
    version: "2.7.0",
    images: imageIds,
    versions,
    tuple,
    runtime,
    lock,
    node,
    limit,
    soldiers,
    settings,
    rule,
    provenance,
    entries,
    controls,
    rows,
    repeats: [rows[8].key, rows.at(-1).key],
  }
}
export function prepareCalibration(dir, previous, current) {
  const old = load(previous),
    recent = load(current)
  assert(
    !old.stop &&
      !recent.stop &&
      !old.running &&
      !recent.running &&
      old.initial &&
      recent.revision,
  )
  assert.equal(read(previous + "/protocol.json").brief, brief)
  assert.equal(read(current + "/protocol.json").brief, pairsBrief)
  const inputs = rivals(true),
    entries = {}
  for (const id of [...probes, "a1", "b1", "a2", "b2"]) {
    const probe = probes.includes(id)
    const stage = probe ? "initial" : "revision"
    const entry = (probe ? old : recent).entries[stage][id]
    assert(entry.status === "accepted" && entry.track === "model-only")
    assert.equal(
      entry.model,
      id.startsWith("a") ? "gpt-6.3-astra" : "gpt-6.2-sol",
    )
    inputs[id] = readFileSync(
      sourcePath(probe ? previous : current, id, stage),
      "utf8",
    )
    assert.equal(digest(inputs[id]), entry.sha)
    entries[id] = { alias: names[id], sha: entry.sha, artifact: entry.artifact }
  }
  for (const id of ["cautious", "pincer"]) {
    const checked = validatePracticeSource(
      {
        source: inputs[id],
        sourceFormat: "typescript",
        includePrivateArtifact: true,
      },
      (r) => checkOpening(r, settings.orders, settings.visibility),
    )
    assert(checked.ok, "Fixed opponent failed validation")
    entries[id] = {
      alias: names[id],
      sha: digest(inputs[id]),
      artifact: checked.metadata.sourceArtifact.hash,
    }
  }
  const controls = {},
    archives = {}
  for (const row of calibrationRows(entries).filter(
    (r) => r.b === "cautious",
  )) {
    const key = "initial-" + row.a + "-smoke-" + row.slot.ordinal
    const record = verify(row, rawBytes(previous, key)).record
    assert.deepEqual(record, old.attempts[key])
    assert.equal(record.status, "ok")
    controls[row.key] = record
    archives[row.key] = readFileSync(rawPath(previous, key))
  }
  const base = manifest(
    entries,
    images(),
    { initial: old.initial, revision: recent.revision },
    controls,
  )
  mkdirSync(dir, { mode: 0o700 })
  for (const sub of ["private", "report", "raw"]) ensure(dir + "/" + sub)
  for (const id of Object.keys(inputs)) {
    ensure(dir + "/private/" + id)
    write(sourcePath(dir, id, "calibration"), inputs[id])
  }
  for (const [key, data] of Object.entries(archives))
    write(rawPath(dir, key), data)
  write(dir + "/calibration.json", base)
  save(dir, {
    calibration: hash(base),
    entries: { calibration: entries },
    attempts: controls,
    repeats: base.repeats,
    elapsed: 0,
  })
}
export function loadCalibration(dir, live = true) {
  const state = read(dir + "/state.json"),
    base = read(dir + "/calibration.json")
  assert.equal(state.calibration, hash(base), "Changed calibration manifest")
  assert.equal(
    hash(
      manifest(
        state.entries.calibration,
        live ? images() : base.images,
        base.provenance,
        base.controls,
      ),
    ),
    state.calibration,
    "Changed schedule or environment",
  )
  assert.deepEqual(state.repeats, base.repeats)
  for (const id of Object.keys(names)) {
    const entry = base.entries[id]
    assert.equal(entry.alias, names[id])
    assert.equal(
      digest(readFileSync(sourcePath(dir, id, "calibration"))),
      entry.sha,
      "Changed calibration Strategy",
    )
  }
  for (const row of base.rows.filter((r) => r.b === "cautious")) {
    assert.equal(base.controls[row.key]?.status, "ok")
    assert.deepEqual(state.attempts[row.key], base.controls[row.key])
  }
  if (live) {
    for (const [key, record] of Object.entries(state.attempts)) {
      if (record.sha)
        assert.equal(
          digest(rawBytes(dir, key)),
          record.sha,
          "Changed Chronicle",
        )
    }
  }
  return state
}
