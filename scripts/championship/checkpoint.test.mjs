import test from "node:test"
import assert from "node:assert/strict"
import {
  mkdtempSync,
  rmSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  symlinkSync,
  existsSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { fixture } from "./format.mjs"
import { prepare, Season } from "./season.mjs"
import { checkpoint, restore, requireSpace } from "./checkpoint.mjs"
import { read } from "./runner.mjs"

test("private compressed checkpoints deduplicate, restore separately and reject corrupt or unexpected evidence", (t) => {
  const root = mkdtempSync(tmpdir() + "/checkpoint-")
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = root + "/original",
    store = root + "/copies",
    target = root + "/restored"
  prepare(dir, fixture(2, 2))
  const s = new Season(dir)
  const blob = s.blob("NOT-A-REAL-STRATEGY".repeat(4096))
  writeFileSync(dir + "/runner", "never restore")
  const first = checkpoint(s, store, { fixture: true })
  const again = checkpoint(s, store, { fixture: true })
  assert.equal(again.id, first.id)
  assert.equal(again.added, 0)
  assert(first.storedBytes < first.sourceBytes)
  const restored = restore(store, first.id, target)
  assert(!existsSync(restored.dir + "/runner"))
  assert.equal(new Season(restored.dir).load(blob), s.load(blob))
  for (const entry of read(store + "/" + first.id + ".json").files)
    assert.deepEqual(
      readFileSync(restored.dir + "/" + entry.name),
      readFileSync(dir + "/" + entry.name),
    )
  assert.throws(
    () => requireSpace(dir, Number.MAX_SAFE_INTEGER),
    /Insufficient/,
  )
  assert.throws(() => restore(store, "../file", target))
  const prior = readdirSync(target)
  writeFileSync(store + "/blobs/" + blob, "broken")
  assert.throws(() => restore(store, first.id, target))
  assert.deepEqual(readdirSync(target), prior)
  assert.throws(() => checkpoint(s, store, { fixture: true }))
  symlinkSync(dir + "/runner", dir + "/objects/" + "a".repeat(64))
  assert.throws(() => checkpoint(s, store, { fixture: true }), /regular file/)
  s.open()
  assert.throws(
    () => checkpoint(s, store, { fixture: true }),
    /between windows/,
  )
})
