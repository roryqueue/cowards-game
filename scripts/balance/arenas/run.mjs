// One reservation per start, including failures. Parallel lanes own whole groups.
import assert from "node:assert/strict"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { gzipSync, gunzipSync } from "node:zlib"
import {
  dir,
  groups,
  matrix,
  hashes,
  sources,
  snapshot,
  checkControls,
  followup,
} from "./design.mjs"
// This study loads a separately installed snapshot. Never resume an old
// simulation under a different execution contract.
const { COMPATIBILITY_VERSIONS: installed } = await import(
  snapshot + "packages/spec/src/versions.ts"
)
assert.equal(
  installed.spec,
  "cowards-rules-v4.0.0",
  "Install a fresh v4 study snapshot before playing.",
)
const { admitPractice, executePractice, verifyPractice } = await import(
  snapshot + "apps/runtime-service/src/local.ts"
)
const { validatePracticeSource } = await import(
  snapshot + "apps/runtime-service/src/local-provider.ts"
)
import { verify } from "./verify.mjs"

const [mode, lane = "0", lanes = "1"] = process.argv.slice(2)
const pilot = mode === "pilot",
  repeat = mode === "repeat",
  single = mode === "play"
assert(
  pilot || repeat || single || mode === "study",
  "Expected pilot, study [lane count], repeat or play KEY",
)
if (mode === "study") {
  assert(
    Number.isInteger(+lane) &&
      Number.isInteger(+lanes) &&
      +lane >= 0 &&
      +lane < +lanes,
  )
  for (const row of groups[0].filter((row) => !row.reused))
    assert(existsSync(dir + "/" + row.key + ".ok"), "Complete pilot first")
}
const scheduled = groups.map((group) => group.filter((row) => !row.reused))
if (!single) checkControls()
const selected = single
  ? [matrix.find((r) => r.key === lane)]
  : pilot
    ? scheduled[0]
    : repeat
      ? followup
        ? scheduled[0]
        : [groups[0][1], groups[0][3]]
      : scheduled
          .slice(1)
          .filter((_, i) => i % lanes === +lane)
          .flat()
assert(selected.every(Boolean), "Unknown key")
const write = (file, data) =>
  writeFileSync(file, data, { flag: "wx", mode: 0o600 })
const start = dir + "/start"
const stop = dir + "/stop"
const target = single ? dir + "/demo-" : dir + "/"
if (!single && !existsSync(start)) {
  assert(pilot)
  write(start, String(Date.now()))
}
const cutoff = single ? Infinity : Number(readFileSync(start, "utf8")) + 3600000
const ready = () => !existsSync(stop) && Date.now() + 90000 < cutoff
if (!ready()) throw Error("Study stopped or within 90 seconds of cutoff")
const revisions = {}
for (const [name, source] of Object.entries(sources)) {
  const checked = validatePracticeSource({
    source,
    sourceFormat: "typescript",
    includePrivateArtifact: true,
  })
  assert(checked.ok, "Compilation failed for " + name)
  assert.equal(checked.sourceHash, hashes[name])
  revisions[name] = { ...checked, source }
  console.log(name, checked.sourceHash)
}
for (const row of selected) {
  if (!ready()) break
  const file = target + row.key
  const reservation = file + (repeat ? ".repeat" : ".json")
  if (existsSync(reservation)) continue
  const { match, key } = row
  const now = Date.now()
  write(reservation, JSON.stringify({ now, match, setupHash: row.setup.hash }))
  try {
    const strategies = {
      bottom: { ...revisions[row.bottom], id: match.bottomStrategyRevisionId },
      top: { ...revisions[row.top], id: match.topStrategyRevisionId },
    }
    const admitted = admitPractice({
      contractVersion: "local-workshop-v4",
      requestId: key,
      match,
      strategies,
    })
    assert.equal(
      admitted.match.initialInitiativePlayerId,
      row.slot.initialInitiativePlayerId,
    )
    if (row.setup.key !== "smoke")
      assert.equal(
        admitted.match.candidateMatch.arenaSemanticGeometryHash,
        "sha256:" + row.setup.hash,
      )
    const { chronicle } = executePractice(verifyPractice(admitted))
    const raw = Buffer.from(JSON.stringify(chronicle))
    if (!repeat) write(file + ".gz", gzipSync(raw))
    const { hash, violations } = verify(row, raw)
    if (repeat)
      assert(
        raw.equals(gunzipSync(readFileSync(file + ".gz"))),
        "Chronicle mismatch",
      )
    assert(Date.now() <= cutoff, "Budget exceeded")
    write(
      file + (repeat ? ".identical" : violations ? ".violation" : ".ok"),
      JSON.stringify({ hash, violations, end: Date.now() }),
    )
    console.log(
      key,
      Date.now() - now,
      violations,
      repeat ? "identical" : "checked",
    )
    if (pilot && violations) break
  } catch (error) {
    write(reservation + ".error", String(error))
    if (!single) writeFileSync(stop, key)
    throw error
  }
}
