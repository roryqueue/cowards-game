import assert from "node:assert/strict"
import console from "node:console"
import { mkdirSync, existsSync, unlinkSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"
import process from "node:process"
import { json } from "node:stream/consumers"
import { slug } from "../format.mjs"
import { read, write } from "../runner.mjs"
import { gallery, preview } from "./gallery.mjs"
import { validate } from "./generate.mjs"
import {
  init,
  forkPool,
  calibrate,
  reports,
  freezeInput,
  requireCurrentRules,
  revise,
} from "./pool.mjs"
import { verifyOpening } from "./commit.mjs"

process.umask(0o077)
const [id, command, arg] = process.argv.slice(2)
const base = resolve(".strategy-lab/atlas")
async function run() {
  if (id === "verify") {
    const { commitment, opening } = await json(process.stdin)
    return verifyOpening(command, commitment, opening)
  }
  mkdirSync(base, { recursive: true })
  if (id === "gallery") {
    const file = base + "/gallery.html"
    write(file, gallery())
    return file
  }
  assert(slug(id), "Use a lowercase pool ID")
  const dir = base + "/" + id
  if (command === "init") init(dir, arg)
  if (command === "fork") {
    assert(slug(arg), "Use a lowercase source pool ID")
    forkPool(base + "/" + arg, dir)
  }
  const lock = dir + "/operator.lock"
  writeFileSync(lock, String(process.pid), { flag: "wx" })
  try {
    const pool = read(dir + "/pool.json")
    const frozen = dir + "/frozen.json"
    const index = Number(arg) - 1
    validate(pool)
    if (command === "show") {
      assert(pool.slots[index])
      return { ...pool.slots[index], calibration: reports(dir, pool)[index] }
    }
    if (command === "freeze" || command === "edit" || command === "calibrate") {
      assert(!existsSync(frozen), "Already frozen. Keep the original files.")
      if (command === "freeze") {
        const input = await json(process.stdin)
        assert([10, 12].includes(input.days) && [4, 8].includes(input.cutoff))
        write(frozen, freezeInput(dir, pool, input))
      } else if (command === "calibrate") await calibrate(dir, pool)
      else {
        requireCurrentRules(dir)
        const patch = await json(process.stdin)
        if (patch.review)
          assert(reports(dir, pool)[index], "Review after calibration")
        revise(pool, index, patch)
        write(dir + "/pool.json", pool)
      }
    } else
      assert(
        ["init", "fork", "preview"].includes(command),
        "Use init, fork, preview, show, edit, calibrate or freeze",
      )
    const results = reports(dir, pool)
    write(dir + "/preview.html", preview(pool, results))
    if (existsSync(frozen)) {
      const { root, commitment } = read(frozen).atlas
      write(dir + "/commitment.json", { root, commitment })
      return { root, dir }
    }
    return {
      dir,
      screened: 64 * pool.slots.length,
      excluded: pool.excluded,
      calibrated: results.filter(Boolean).length,
      review: results.flatMap((r, i) =>
        r?.warnings.length && !pool.slots[i].review ? [i + 1] : [],
      ),
    }
  } finally {
    unlinkSync(lock)
  }
}
console.log(JSON.stringify(await run(), null, 2))
