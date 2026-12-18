// No provider, season data or actual submissions. Run from the repository root.
import { Buffer } from "node:buffer"
import { performance } from "node:perf_hooks"
import { URL } from "node:url"
import { setTimeout } from "node:timers"
import console from "node:console"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { setTimeout as wait } from "node:timers/promises"
import { author } from "./actions.mjs"
import {
  prepare,
  state,
  statePath,
  turnPath,
  open,
  write,
  seats,
  releasePath,
} from "./store.mjs"
const parent = mkdtempSync(join(tmpdir(), "league-profile-"))
const dir = parent + "/fixture"
const bytes = (value) => Buffer.byteLength(JSON.stringify(value))
const revision = (i) =>
  "strategy-revision:workshop:typescript:author-v1:relative-v1:structured-v1:stone-cover-v1:" +
  i.toString(16).padStart(64, "0")
const games = Array.from({ length: 4 }, (_, i) => ({
  id: "match:match-set:workshop:practice:league:" + i,
  blue: "a",
  orange: "b",
}))
try {
  prepare(dir, true, true)
  write(statePath(dir), { ...state(dir), connected: seats, extended: true })
  open(dir)
  const first = await author(dir, "a", 1)("start")
  for (let d = 1; d <= 5; d++) {
    const submissions = Array.from({ length: 5 }, (_, i) => ({
      id: revision(d * 5 + i),
      source: ("// " + d + " " + i).padEnd(16000, "x"),
      notebook: "n".repeat(2000),
    }))
    const practice = submissions.slice(0, 4).map(({ id: revisionId }, i) => {
      const id = "match-set:workshop:practice:solo-" + d + "-" + i
      return {
        id,
        matchId: "match:" + id + ":0",
        revision: revisionId,
        arena: "smoke",
        opponent: "reckless",
        opponentRevisionId: revision(0),
        seed: "seed:smoke:001:practice",
        startingSide: "bottom",
        initialInitiative: "first",
      }
    })
    for (const seat of seats)
      write(turnPath(dir, d, seat), {
        entry: submissions[3],
        submissions,
        practice,
        review: {
          weakness: "w".repeat(300),
          test: "t".repeat(300),
          decision: "d".repeat(300),
        },
      })
    write(releasePath(dir, d), { games })
    write(statePath(dir), { ...state(dir), stage: "released" })
    open(dir)
  }
  const call = author(dir, "a", 6, {
    async requestData(url) {
      await wait(75)
      return {
        matchId: new URL(url, "http://localhost").searchParams.get("match"),
        sequence: 0,
      }
    },
  })
  const start = await call("start")
  const status = await call("status")
  let calls = 1,
    total = bytes(start)
  for (const section of start.sections
    ? ["reference", "entry"]
    : ["brief", "interface", "source", "notebook", "priorReview"]) {
    let offset = 0
    do {
      const page = await call("read_packet", { section, offset })
      offset = page.nextOffset
      total += bytes(page)
      calls++
    } while (offset !== null)
  }
  const times = []
  for (let i = 0; i < 5; i++) {
    const begin = performance.now()
    await Promise.all(games.map(({ id }) => call("replay", { matchId: id })))
    times.push(Math.round(performance.now() - begin))
  }
  const fullPacket = start.sections
    ? bytes(await call("start", { full: true }))
    : bytes(start)
  const release = new Promise((resolve) => setTimeout(resolve, 3250))
  const { locked } = await import("./store.mjs")
  const held = locked(turnPath(dir, 6, "a"), () => release)
  const begin = performance.now()
  const results = await Promise.allSettled([
    call("status"),
    call("read_packet", { section: "brief" }),
    call("scout", { day: 5 }),
  ])
  console.log({
    opening: bytes(first),
    lateStart: bytes(start),
    lateStatus: bytes(status),
    fullPacket,
    tested: status.selectedTested,
    calls,
    total,
    times,
    readFailures: results.filter((r) => r.status === "rejected").length,
    readMs: Math.round(performance.now() - begin),
  })
  await held
} finally {
  rmSync(parent, { recursive: true, force: true })
}
