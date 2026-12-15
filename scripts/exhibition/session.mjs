import assert from "node:assert/strict"
import { gunzipSync } from "node:zlib"
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  statSync,
  renameSync,
  unlinkSync,
} from "node:fs"
import { validatePracticeSource } from "../../apps/runtime-service/src/local-provider.ts"
import { checkOpening } from "../../apps/runtime-service/src/local.ts"
import { digest } from "../balance/counterplay/schedule.mjs"
import {
  protocol,
  packet,
  pairsBrief,
  calibratedBrief,
  rivalIds,
  authors,
  rivals,
  pairPlan,
  settings,
  images,
  fixture,
  plan,
  hash,
  brief,
} from "./design.mjs"

export const read = (path) => JSON.parse(readFileSync(path))
export const write = (path, data) =>
  writeFileSync(
    path,
    typeof data === "string" || Buffer.isBuffer(data)
      ? data
      : JSON.stringify(data, null, 2),
    { flag: "wx", mode: 0o600 },
  )
export const ensure = (path) =>
  mkdirSync(path, { recursive: true, mode: 0o700 })
export function save(dir, state) {
  const tmp = dir + "/state." + process.pid
  write(tmp, state)
  renameSync(tmp, dir + "/state.json")
}
export function locked(dir, work) {
  const lock = dir + "/operator.lock"
  write(lock, String(process.pid))
  try {
    return work()
  } finally {
    unlinkSync(lock)
  }
}
export function prepare(dir, kind, selection) {
  assert(["files", "fixtures", "pairs"].includes(kind))
  const paired = kind === "pairs"
  const roster = selection?.roster
  if (selection) assert(paired && roster)
  const version = roster ? calibratedBrief : paired ? pairsBrief : brief
  const base = {
    ...protocol(version, roster),
    images: images(),
    kind,
  }
  ensure(dir.slice(0, dir.lastIndexOf("/")))
  mkdirSync(dir, { mode: 0o700 })
  for (const sub of [
    "brief",
    "private",
    "raw",
    ...authors({ paired }).map((seat) => "private/" + seat),
    "feedback",
    "report",
  ])
    ensure(dir + "/" + sub)
  for (const [file, data] of Object.entries(packet(base.brief)))
    write(dir + "/brief/" + file, data)
  for (const [name, source] of Object.entries(
    selection?.sources ?? rivals(paired),
  ))
    write(dir + "/private/" + name + ".ts", source)
  write(dir + "/protocol.json", base)
  save(dir, {
    ...(paired ? { paired: true } : {}),
    ...(roster ? { roster } : {}),
    protocol: hash(base),
    entries: { initial: {}, revision: {} },
    attempts: {},
    elapsed: 0,
  })
}
export function load(dir, live = true) {
  const state = read(dir + "/state.json")
  const base = read(dir + "/protocol.json")
  assert.equal(
    !!state.paired,
    [pairsBrief, calibratedBrief].includes(base.brief),
  )
  assert.equal(!!state.roster, base.brief === calibratedBrief)
  assert.equal(!!state.paired, base.kind === "pairs")
  assert.equal(hash(base), state.protocol, "Changed protocol")
  assert.equal(
    hash({
      ...protocol(base.brief, state.roster),
      images: live ? images() : base.images,
      kind: base.kind,
    }),
    state.protocol,
    "Runtime, brief or protocol mismatch",
  )
  for (const [file, data] of Object.entries(packet(base.brief)))
    assert.equal(
      digest(readFileSync(dir + "/brief/" + file)),
      digest(data),
      "Brief mismatch",
    )
  if (state.roster) {
    for (const id of rivalIds(true)) {
      assert.equal(
        digest(readFileSync(dir + "/private/" + id + ".ts")),
        state.roster[id].sha,
        "Opponent mismatch",
      )
    }
  } else
    for (const [name, source] of Object.entries(rivals(state.paired)))
      assert.equal(
        digest(readFileSync(dir + "/private/" + name + ".ts")),
        digest(source),
        "Opponent mismatch",
      )
  for (const stage of ["initial", "revision"])
    for (const [seat, entry] of Object.entries(state.entries[stage])) {
      assert(authors(state).includes(seat))
      if (entry.noteHash)
        assert.equal(
          digest(readFileSync(dir + "/private/" + seat + "/" + stage + ".txt")),
          entry.noteHash,
          "Changed private note",
        )
      assert.equal(
        digest(readFileSync(sourcePath(dir, seat, stage))),
        entry.sha,
        "Changed submission",
      )
    }
  for (const stage of ["initial", "revision"])
    if (state[stage]) {
      const stored = read(dir + "/" + stage + ".json")
      assert.equal(hash(stored), state[stage], "Changed manifest")
      assert.equal(
        hash(manifest(state, stage)),
        state[stage],
        "Schedule or entrant mismatch",
      )
    }
  // Refuse to launch against a damaged earlier stage. Offline reports can
  // still diagnose the missing condition and show unrelated groups.
  if (live)
    for (const [key, attempt] of Object.entries(state.attempts)) {
      if (!attempt.sha) continue
      const bytes = gunzipSync(readFileSync(dir + "/raw/" + key + ".gz"))
      assert.equal(digest(bytes), attempt.sha, "Changed Chronicle")
    }
  if (state.feedback && live)
    for (const seat of authors(state)) {
      const path =
        dir + (state.revision ? "/private/issued/" : "/feedback/") + seat + "/"
      assert.equal(
        state.paired
          ? hash(readFileSync(path + "results.json", "utf8"))
          : hash({
              "watch.html": readFileSync(path + "watch.html", "utf8"),
              "results.json": read(path + "results.json"),
              "index.html": readFileSync(path + "index.html", "utf8"),
            }),
        state.feedback[seat],
        "Feedback mismatch",
      )
    }
  return state
}
export const sourcePath = (dir, seat, stage) =>
  dir + "/private/" + seat + "/" + stage + ".ts"
export const template = {
  alias: "",
  track: "model-only",
  model: "unavailable",
  settings: "unavailable",
  tools: "unavailable",
  usage: "unavailable",
  intervention: "none",
}
export function metadata(meta, kind) {
  assert.deepEqual(
    Object.keys(meta).sort(),
    Object.keys(template).sort(),
    "Expected attribution fields",
  )
  for (const value of Object.values(meta))
    assert(
      typeof value === "string" && value.trim() && value.length <= 500,
      "Invalid attribution",
    )
  assert(
    /^[a-zA-Z0-9][a-zA-Z0-9 _]{0,23}$/.test(meta.alias) &&
      !/^cautious$/i.test(meta.alias),
    "Invalid alias",
  )
  if (kind === "fixtures")
    assert(meta.track === "fixture" && meta.model === "n/a")
  else assert(["model-only", "human-assisted"].includes(meta.track))
  if (meta.track === "model-only")
    assert.equal(meta.intervention, "none", "Declare assistance")
  return {
    ...meta,
    brief,
    provenance: kind === "fixtures" ? "scripted" : "self-reported",
  }
}
export function submit(dir, state, stage, seat, file, info, notePath) {
  assert(
    ["initial", "revision"].includes(stage) && authors(state).includes(seat),
  )
  const { kind, brief: version } = read(dir + "/protocol.json")
  assert(
    kind === "fixtures" ? !file && !info : file && info,
    "Use files only in a file session",
  )
  if (stage === "revision")
    assert(state.feedback, "First issue both feedback packets")
  if (file)
    assert(
      statSync(file).isFile() &&
        statSync(file).size <= 65536 &&
        statSync(info).isFile() &&
        statSync(info).size <= 8192,
      "Invalid file or size",
    )
  const input = file
    ? { source: readFileSync(file, "utf8"), meta: read(info) }
    : fixture(seat, stage)
  const { source } = input
  if (file)
    assert.equal(digest(source), digest(readFileSync(file)), "UTF-8 required")
  const meta = { ...metadata(input.meta, kind), brief: version }
  const initial = state.entries.initial[seat]
  if (stage === "revision") {
    assert.equal(meta.alias, initial.alias)
    assert.equal(meta.model, initial.model)
    if (initial.track === "human-assisted")
      assert.equal(meta.track, initial.track)
  }
  if (state.paired) {
    const peer = state.entries[stage][seat[0] + (seat[1] === "1" ? "2" : "1")]
    if (peer) assert.equal(peer.model, meta.model, "Mismatched replicate model")
    const rival = state.entries[stage][(seat[0] === "a" ? "b" : "a") + seat[1]]
    if (rival)
      assert.notEqual(rival.model, meta.model, "Same model across finalists")
    assert(
      meta.model !== "unavailable" && notePath,
      "Named model and private note required",
    )
  }
  const record = { ...meta, sha: digest(source) }
  let note
  if (notePath) {
    assert(
      file && statSync(notePath).isFile() && statSync(notePath).size <= 4096,
      "Invalid private note",
    )
    note = readFileSync(notePath)
    if (state.paired)
      assert(
        [...new TextDecoder("utf-8", { fatal: true }).decode(note).trim()]
          .length <= 500 && note.toString().trim(),
        "Expected a short note",
      )
    record.noteHash = digest(note)
  }
  const old = state.entries[stage][seat]
  if (old) {
    assert.equal(hash(record), old.receipt, "Submission already consumed")
    return old
  }
  assert(!state.stop && !state[stage], "Session closed")
  write(sourcePath(dir, seat, stage), source)
  if (note) write(dir + "/private/" + seat + "/" + stage + ".txt", note)
  const entry = { ...record, receipt: hash(record), status: "system failure" }
  state.entries[stage][seat] = entry
  try {
    const result = validatePracticeSource(
      { source, sourceFormat: "typescript", includePrivateArtifact: true },
      (r) => checkOpening(r, settings.orders, settings.visibility),
    )
    if (result.ok) {
      assert.equal(result.sourceHash, record.sha)
      entry.artifact = result.metadata.sourceArtifact.hash
      entry.status = "accepted"
    } else {
      entry.status = "validation failure"
      write(
        dir + "/private/" + seat + "/" + stage + ".errors.json",
        result.validation?.errors ?? [result.error],
      )
    }
  } finally {
    if (entry.status !== "accepted")
      state.stop = seat + " " + stage + " " + entry.status
    save(dir, state)
  }
  return entry
}
function manifest(state, stage) {
  const entries = state.entries[stage]
  assert(
    authors(state).every((s) => entries[s]?.status === "accepted"),
    "All accepted submissions required",
  )
  const schedule = state.paired
    ? (stage, entries) => pairPlan(stage, entries, state.roster)
    : plan
  const rows = schedule(stage, entries)
  if (stage === "revision") rows.push(...schedule("final", entries))
  return {
    protocol: state.protocol,
    entries,
    rows,
    ...(stage === "revision"
      ? { initial: state.initial, feedback: state.feedback }
      : {}),
  }
}
export function freeze(dir, state, stage) {
  assert(!state.stop && ["initial", "revision"].includes(stage))
  if (state[stage]) return
  const data = manifest(state, stage)
  // Preserve the issued packet verbatim even if the viewer is rebuilt later.
  if (stage === "revision") {
    assert(state.feedback)
    for (const seat of authors(state)) {
      const path = dir + "/private/issued/" + seat + "/"
      ensure(path)
      for (const file of state.paired
        ? ["results.json"]
        : ["index.html", "watch.html", "results.json"])
        write(path + file, readFileSync(dir + "/feedback/" + seat + "/" + file))
    }
  }
  write(dir + "/" + stage + ".json", data)
  state[stage] = hash(data)
  save(dir, state)
}
