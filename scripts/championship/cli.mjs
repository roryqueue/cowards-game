import assert from "node:assert/strict"
import process from "node:process"
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from "node:fs"
import { json } from "node:stream/consumers"
import { resolve } from "node:path"
import { fixture, slug } from "./format.mjs"
import { build, write, publicReplay, viewer } from "./runner.mjs"
import { prepare, Season } from "./season.mjs"

const root = resolve(".strategy-lab/championship")
const [id, command, ...args] = process.argv.slice(2)
assert(slug(id), "Choose a new lowercase championship ID")
const dir = root + "/" + id
const input = () => json(process.stdin)
process.umask(0o077)
async function commandLine() {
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
      case "open":
        season.open()
        break
      case "author":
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
        season.play()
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
        season.reconcile(a)
        break
      case "intervene":
        season.intervene(a)
        break
      case "usage":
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
