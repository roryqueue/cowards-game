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
  counterLimit,
  calibratedBrief,
} from "./design.mjs"
import { ensure, load, read, save, sourcePath, write } from "./session.mjs"
import { rawBytes, rawPath, verify } from "./evidence.mjs"
import { repeats } from "./results.mjs"
import {
  defenseLabels,
  defenseSources,
  defenders,
  archiveHash,
} from "./defense.mjs"

export const labels = {
  a1: "Astra 1",
  a2: "Astra 2",
  b1: "Sol 1",
  b2: "Sol 2",
  race: "Race",
  contest: "Contest",
  late1: "Late 1",
  late2: "Late 2",
}
export const groups = [
  ["b1", "b2"],
  ["race", "race"],
  ["contest", "contest"],
  ["late1", "late2"],
]
export const archived = (r) => r.b === "b1" || r.b === "b2"

function compose(old, probe) {
  const bind = (source, name) => {
    assert.equal(source.split("export default").length, 2)
    return source.replace("export default", "const " + name + " =")
  }
  // The two frozen early controllers use signals 0–9 during Phases 1–2.
  return (
    bind(old, "openingPolicy") +
    "\n" +
    bind(probe, "contestPolicy") +
    `
export default {
  selectActivations(input) {
    return input.phaseNumber <= 2 ? openingPolicy.selectActivations(input) : contestPolicy.selectActivations(input)
  },
  soldierBrain(input) {
    return input.objective?.signal === 15 ? contestPolicy.soldierBrain(input) : openingPolicy.soldierBrain(input)
  }
}`
  )
}

export function probes(sources) {
  const contest = readFileSync(
    new URL("center-probe.ts", import.meta.url),
    "utf8",
  )
  const race = contest.replace(
    "const contestCenter = true",
    "const contestCenter = false",
  )
  assert.notEqual(race, contest)
  return {
    race,
    contest,
    late1: compose(sources.b1, contest),
    late2: compose(sources.b2, contest),
  }
}

export function counterRows(entries, defense = false) {
  const names = defense ? defenseLabels : labels
  const hashes = Object.fromEntries(
    Object.keys(names).map((id) => [id, entries[id].sha]),
  )
  assert.equal(new Set(Object.values(hashes)).size, Object.keys(names).length)
  return schedule(
    defense
      ? defenders.flat().map((a) => a + "-contest")
      : groups.flatMap(([b, c]) => ["a1-" + b, "a2-" + c]),
    ["E"],
  )
    .filter((r) => r.arena === "smoke")
    .map((r) => ({
      ...r,
      stage: "counter",
      key: "counter-" + r.group,
      match: identity(r, { [settings.orders]: hashes }),
    }))
}

function manifest(entries, imageIds, source, controls, defense) {
  const rows = counterRows(entries, defense)
  const { versions, tuple, runtime, lock, node, soldiers } = protocol()
  return {
    ...(defense ? { defense: true } : {}),
    source,
    controls,
    entries,
    images: imageIds,
    versions,
    tuple,
    runtime,
    lock,
    node,
    soldiers,
    settings,
    limit: counterLimit,
    rows,
    repeats: [rows[8].key, rows.at(-1).key],
  }
}

export function prepareCounter(dir, previous) {
  const prior = load(previous)
  assert(prior.roster && prior.revision && !prior.stop && !prior.running)
  assert.equal(read(previous + "/protocol.json").brief, calibratedBrief)
  assert.deepEqual(repeats(previous, prior), ["identical", "identical"])
  const entries = {},
    sources = {}
  for (const id of ["a1", "a2", "b1", "b2"]) {
    const entry = prior.entries.revision[id]
    assert.equal(entry.status, "accepted")
    assert.equal(entry.alias, labels[id])
    sources[id] = readFileSync(sourcePath(previous, id, "revision"), "utf8")
    entries[id] = {
      alias: labels[id],
      sha: entry.sha,
      artifact: entry.artifact,
    }
  }
  freeze(dir, previous, prior, entries, sources, false)
}

export function prepareDefense(dir, previous) {
  const prior = loadCounter(previous)
  assert.equal(prior.counter, archiveHash)
  assert(!prior.running && !prior.stop)
  assert.deepEqual(repeats(previous, prior), ["identical", "identical"])
  const entries = {},
    sources = {}
  for (const id of ["a1", "a2", "contest"]) {
    entries[id] = prior.entries.counter[id]
    sources[id] = readFileSync(sourcePath(previous, id, "counter"), "utf8")
  }
  freeze(dir, previous, prior, entries, sources, true)
}

function freeze(dir, previous, prior, entries, sources, defense) {
  const generated = defense ? defenseSources(sources) : probes(sources)
  for (const [id, source] of Object.entries(generated)) {
    const checked = validatePracticeSource(
      { source, sourceFormat: "typescript", includePrivateArtifact: true },
      (r) => checkOpening(r, settings.orders, settings.visibility),
    )
    assert(
      checked.ok,
      id +
        " failed isolated validation: " +
        JSON.stringify(checked.validation?.errors ?? checked.error),
    )
    entries[id] = {
      alias: (defense ? defenseLabels : labels)[id],
      sha: digest(source),
      artifact: checked.metadata.sourceArtifact.hash,
    }
    sources[id] = source
  }
  const controls = {},
    raw = {}
  for (const r of counterRows(entries, defense).slice(0, 8)) {
    const key = defense ? r.key : "final-" + r.group
    const { record } = verify(r, rawBytes(previous, key))
    assert.deepEqual(record, prior.attempts[key])
    assert.equal(record.status, "ok")
    controls[r.key] = record
    raw[r.key] = readFileSync(rawPath(previous, key))
  }
  const base = manifest(
    entries,
    images(),
    defense ? prior.counter : prior.revision,
    controls,
    defense,
  )
  mkdirSync(dir, { mode: 0o700 })
  for (const sub of ["report", "raw", "private"]) ensure(dir + "/" + sub)
  for (const [id, source] of Object.entries(sources)) {
    ensure(dir + "/private/" + id)
    write(sourcePath(dir, id, "counter"), source)
  }
  for (const [key, bytes] of Object.entries(raw))
    write(rawPath(dir, key), bytes)
  write(dir + "/counter.json", base)
  save(dir, {
    ...(defense ? { defense: true } : {}),
    counter: hash(base),
    entries: { counter: entries },
    attempts: controls,
    repeats: base.repeats,
    elapsed: 0,
  })
}
export function loadCounter(dir, live = true) {
  const state = read(dir + "/state.json"),
    base = read(dir + "/counter.json")
  assert.equal(hash(base), state.counter, "Changed counterplay manifest")
  if (state.defense) assert.equal(base.source, archiveHash)
  assert.equal(
    hash(
      manifest(
        state.entries.counter,
        live ? images() : base.images,
        base.source,
        base.controls,
        state.defense,
      ),
    ),
    state.counter,
    "Changed schedule or environment",
  )
  assert.deepEqual(state.repeats, base.repeats)
  for (const [id, label] of Object.entries(
    state.defense ? defenseLabels : labels,
  )) {
    assert.equal(base.entries[id].alias, label)
    assert.equal(
      digest(readFileSync(sourcePath(dir, id, "counter"))),
      base.entries[id].sha,
      "Changed Strategy",
    )
  }
  for (const r of base.rows.slice(0, 8)) {
    assert.equal(base.controls[r.key]?.status, "ok")
    assert.deepEqual(state.attempts[r.key], base.controls[r.key])
  }
  if (live)
    for (const [key, r] of Object.entries(state.attempts))
      if (r.sha)
        assert.equal(digest(rawBytes(dir, key)), r.sha, "Changed Chronicle")
  return state
}
