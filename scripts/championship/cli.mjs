import assert from "node:assert/strict"
import process from "node:process"
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from "node:fs"
import { json } from "node:stream/consumers"
import { resolve } from "node:path"
import { fixture, slug } from "./format.mjs"
import { build, write, publicReplay, viewer } from "./runner.mjs"
import { split, compare } from "./authors/comparison.mjs"
import { wave } from "./authors/loop.mjs"
import { estimate, balance } from "./authors/providers.mjs"
import { reconcileHold } from "./authors/window-budget.mjs"
import { cleanup } from "./authors/workspace.mjs"
import { parallel } from "./parallel.mjs"
import { prepare, Season } from "./season.mjs"

const root = resolve(".strategy-lab/championship")
const [id, command, ...args] = process.argv.slice(2)
assert(slug(id), "Choose a new lowercase championship ID")
const dir = root + "/" + id
const input = () => json(process.stdin)
process.umask(0o077)
async function commandLine() {
  if (command === "estimate") return estimate(await input())
  if (command === "fixture") return fixture(...args.map(Number))
  if (command === "prepare") {
    mkdirSync(root, { recursive: true, mode: 0o700 })
    prepare(dir, await input())
  }
  const lock = dir + "/operator.lock"
  writeFileSync(lock, String(process.pid), { flag: "wx" })
  try {
    const season = new Season(dir)
    const [a, b, c] = args
    switch (command) {
      case "prepare":
      case "status":
        break
      case "build":
        build(dir)
        break
      case "cup":
        season.cup()
        break
      case "open":
        season.open()
        break
      case "split":
        split(season)
        break
      case "compare":
        return compare(dir)
      case "wave":
        return await wave(season, await input(), { width: Number(a ?? 1) })
      case "settle":
        return reconcileHold(season, await input())
      case "balance":
        return balance(season.s)
      case "remedy":
        season.remedy(a, Number(b))
        break
      case "author":
        assert(
          !season.s.authors && !season.config.edition,
          "Use wave for this field",
        )
        return season.author(
          a,
          Number(b),
          c,
          [
            "submit",
            "candidate",
            "select",
            "practice",
            "replay",
            "source",
            "notes",
            "review",
            "workspace",
          ].includes(c)
            ? await input()
            : {},
        )
      case "freeze":
        season.freeze()
        break
      case "play":
        await parallel(season, Number(a ?? 1))
        break
      case "release":
        season.release()
        break
      case "tiebreak":
        season.tiebreak()
        break
      case "feed":
        return season.feed(a, b)
      case "reconcile":
        if (season.s.authors && season.teams.includes(a))
          await cleanup(season.current[a].session)
        season.reconcile(a)
        break
      case "intervene":
        season.intervene(a)
        break
      case "usage":
        assert(!season.s.authors)
        season.observe(a, await input())
        break
      case "audit":
        write(dir + "/audit.json", season.audit())
        break
      case "watch": {
        const row = season.releasedRow(a)
        const file = dir + "/" + row.key + ".html"
        write(file, viewer(publicReplay(dir, row)))
        return file
      }
      default:
        throw Error("See docs/championship.md")
    }
    return season.status()
  } finally {
    unlinkSync(lock)
  }
}
try {
  const output = await commandLine()
  process.stdout.write(JSON.stringify(output, null, 2) + "\n")
} catch (e) {
  // Provider diagnostics, raw input and private paths must not enter seat logs.
  process.stderr.write(
    (e.code === "ERR_ASSERTION" && !e.generatedMessage
      ? e.message
      : existsSync(dir + "/operator.lock")
        ? "Operator busy. Inspect operator.lock."
        : "Command failed. Check the stage, inputs and private evidence.") +
      "\n",
  )
  process.exitCode = 1
}
