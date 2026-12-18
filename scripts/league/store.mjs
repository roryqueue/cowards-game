import { exampleMenu, exampleSource } from "@cowards/spec/examples"
import process from "node:process"
import { setTimeout as wait } from "node:timers/promises"
import { geometry } from "@cowards/spec/local-settings"
import assert from "node:assert/strict"
import { randomBytes, randomUUID } from "node:crypto"
import {
  existsSync,
  readFileSync,
  writeFileSync,
  renameSync,
  mkdirSync,
  unlinkSync,
} from "node:fs"
import { resolve } from "node:path"
import { Workshop, Problem } from "../../apps/mcp/workshop.ts"
import { guide } from "../../apps/mcp/contracts.ts"
import { metrics } from "./metrics.mjs"
import { roster } from "../../apps/mcp/league.mjs"

export const seats = ["a", "b", "c", "d"]
export const arenas = ["smoke", "standard-cross"]
export const origin = "http://127.0.0.1:3230"
export const read = (path) => JSON.parse(readFileSync(path, "utf8"))
export function write(path, value) {
  const tmp = path + "." + randomUUID()
  writeFileSync(
    tmp,
    typeof value === "string" ? value : JSON.stringify(value, null, 2) + "\n",
    { flag: "wx", mode: 0o600 },
  )
  renameSync(tmp, path)
}
export function directory(id) {
  assert(
    /^[a-z0-9][a-z0-9_-]{0,31}$/.test(id) && id,
    "Choose a lowercase season ID",
  )
  return resolve(".strategy-lab/model-league", id)
}
export async function locked(path, action, waitForRead = false) {
  // Wait only for acquisition. Never re-run a dispatched operation or steal a lock.
  for (let attempt = 0; ; attempt++) {
    try {
      writeFileSync(path + ".lock", String(process.pid), { flag: "wx" })
      break
    } catch (e) {
      if (e.code !== "EEXIST") throw e
      if (!waitForRead || attempt >= 60)
        throw new Problem(
          "Seat busy. Check status. This lock attempt did not run.",
          { code: "contention" },
        )
      await wait(50)
    }
  }
  try {
    return await action()
  } finally {
    unlinkSync(path + ".lock")
  }
}
export const turnPath = (dir, n, s) => dir + "/private/" + n + "-" + s + ".json"
export const releasePath = (dir, n) => dir + "/public/day-" + n + ".json"
export const statePath = (dir) => dir + "/private/season.json"
export const state = (dir) => read(statePath(dir))
export function account(dir, s) {
  const { handle, password } = read(dir + "/private/" + s + ".json")
  return new Workshop({
    COWARDS_MCP_PORT: "3230",
    COWARDS_MCP_USERNAME: handle,
    COWARDS_MCP_PASSWORD: password,
  })
}
export function prepare(
  dir,
  fixtures = false,
  challenge = false,
  training = false,
) {
  const playgroundLimit = Number(
    process.env.COWARDS_LEAGUE_PLAYGROUND_LIMIT ?? 12,
  )
  assert(
    Number.isSafeInteger(playgroundLimit) && playgroundLimit >= 0,
    "Use a nonnegative playground limit.",
  )
  if (training) challenge = true
  mkdirSync(resolve(dir, ".."), { recursive: true })
  mkdirSync(dir)
  for (const folder of ["private", "public", "connect", "brief"])
    mkdirSync(dir + "/" + folder)
  const tag = randomBytes(4).toString("hex")
  mkdirSync(dir + "/work")
  const teams = {}
  for (const s of seats) {
    mkdirSync(dir + "/work/" + s)
    const handle = "cg" + tag + s
    write(dir + "/private/" + s + ".json", {
      handle,
      password: "A1" + randomBytes(24).toString("hex"),
    })
    teams[s] = {
      handle,
      name: fixtures ? "Fixture " + s.toUpperCase() : "Team " + s.toUpperCase(),
      family: fixtures ? "script " + s : "",
      model: fixtures ? "scripted" : "",
      settings: fixtures ? "fixture" : "",
    }
  }
  write(dir + "/roster.json", teams)
  const types = readFileSync("packages/spec/src/types.ts", "utf8")
  const part = (a, b) => {
    assert(types.indexOf(a) >= 0 && types.indexOf(b) > types.indexOf(a))
    return types.slice(types.indexOf(a), types.indexOf(b))
  }
  const declarations =
    part("export type JsonPrimitive", "export interface Soldier {") +
    part("export type AwarenessCellContents", "export type StrategyInput =") +
    part(
      "export interface ActivationOrder",
      "export type SoldierBrainInput =",
    ) +
    part(
      "export interface SoldierBrainResult",
      "export const RUNTIME_VIOLATION_TYPES",
    )
  write(
    dir + "/brief/interface.d.ts",
    declarations
      .replace(
        "interface StrategyInputV119 extends StrategyInputV117 {",
        `interface StrategyInputV119 extends StrategyInputV117 {
  activeSoldiers:number
  activeEnemies:number
  requiredActivations:number
  activationSchedule:{team:"you"|"enemy";slot:number}[]`,
      )
      .replace(
        "interface SoldierBrainInputV119 extends SoldierBrainInputV117 {",
        `interface SoldierBrainInputV119 extends SoldierBrainInputV117 {
  phaseNumber:number
  roundNumber:1|2|3|4
  boardBounds:BoardBounds
  cyclesRemaining:number
  contractsAfterRound:boolean
  activationMemory:JsonValue
  lastAction:null|{action:Action;result:"BLOCKED"|"ADVANCED"|"PUSHED"|"TURNED"|"WAITED"}`,
      )
      .replace("export type Action =", 'export type Action = {type:"WAIT"} |')
      .replace(
        "interface SoldierBrainResult {",
        "interface SoldierBrainResult {\n  activationMemory?:JsonValue",
      )
      .replaceAll(
        "objective?: JsonValue",
        "objective?: {targetX:number;targetY:number;signal:number}",
      ),
  )
  const rules = readFileSync("docs/exhibition-brief.md", "utf8")
  const details = readFileSync("docs/exhibition-author.md", "utf8")
  const brief =
    readFileSync("docs/league-author.md", "utf8") +
    "\n" +
    rules
      .slice(rules.indexOf("## Play"), rules.indexOf("Invalid files consume"))
      .replace(
        /Blue starts facing UP.*?Play both sides/,
        "Your eight Soldiers face UP on y 11 at x 2–9. Smoke is empty. In Standard Cross the terrain STONE cells in Position A are (3,2), (2,3), (4,3), (3,4). In Position B they are (8,9), (9,8), (7,8), (8,7). Play both sides",
      )
      .replace(/^Both the Commander and SoldierBrain receive .*$/m, "")
      .replace(
        /A win earns 1,.*$/m,
        "A win earns 3 points, a draw 1 and a loss 0.",
      )
      .replace(
        "See the attached declarations and complete example.",
        "Read the interface section. Source limit is 65,536 UTF-8 bytes.",
      ) +
    details
      .slice(details.indexOf("## Input details"))
      .replace(/ Use `input.startingSide.*$/m, "")
      .replace("The example illustrates the contract. ", "") +
    "\n\n## Optional playground\n\nOmit board fields for Smoke. Preview with preview:true. Positions are physical. Delivered objectives and synthetic cell edits are in your callback frame. Clock runs throughout. After setup checks each evaluation request costs one even on failure.\n" +
    "\n\n## Optional editable geometry\n\n" +
    geometry
  assert(!brief.includes("Cautious, then"))
  if (challenge && !training) {
    const assignment = readFileSync("scripts/league/author-turn.txt", "utf8")
      .replaceAll("pilot", dir.split("/").at(-1))
      .replace(
        "\nfinish\n",
        `\nfinish (day 1 only)
finish '{"weakness":"...","test":"...","decision":"...","keepPrevious":false}' (days 2–6 only, use true to restore yesterday's entry)

Follow Compete for the title in reference. Days 2–6 require prior standings, replay of two distinct own Matches from yesterday, a completed practice with changed source and the private finish review. Use yesterday's actual day number in scout and standings. If finish fails, address the missing requirement before your deadline.\n`,
      )
    write(dir + "/brief/assignment.txt", assignment)
  }
  if (!training)
    write(
      dir + "/brief/brief.md",
      challenge
        ? brief.replace("over three matchdays.", "over six matchdays.") +
            "\n" +
            readFileSync("docs/league-challenge.md", "utf8")
        : brief,
    )
  if (training) {
    const id = dir.split("/").at(-1)
    const instructions = readFileSync("scripts/league/author-turn.txt", "utf8")
      .replaceAll("pilot", id)
      .replace(
        "600 seconds",
        "900 seconds excluding isolated practice execution",
      )
      .replaceAll("public statement", "")
      .replace(
        "\nfinish\n",
        `\nfinish (day 1)\nfinish '{"weakness":"...","test":"...","decision":"...","keepPrevious":false}' (days 2–6)\n`,
      )
    write(dir + "/brief/assignment.txt", instructions)
    write(
      dir + "/brief/brief.md",
      brief
        .replace("over three matchdays.", "over six matchdays.")
        .replace("600 seconds", "900 seconds")
        .replace(
          "including reads, validation, practice and submission",
          "excluding isolated practice time",
        )
        .replace(
          "opponent cautious or reckless",
          "an opponent from start.opponents",
        )
        .replace(
          /Include a public statement.*$/m,
          "Include an empty public statement and a private notebook (4,000 characters).",
        ) +
        "\n" +
        readFileSync("docs/league-strategy.md", "utf8"),
    )
  }
  // Freeze the menu and its sources with the rest of a new packet.
  for (const { id } of exampleMenu)
    write(dir + "/brief/" + id + ".ts", exampleSource(id, "typescript"))
  write(statePath(dir), {
    tag,
    modelSprites: !fixtures,
    examples: exampleMenu,
    playgroundLimit,
    callbacks: "author-v1",
    coordinateMode: "relative-v1",
    fixtures,
    challenge,
    training,
    day: 0,
    stage: "prepared",
    connected: [],
  })
  connections(dir, [1, 2, 3])
}
function connections(dir, days) {
  for (const n of days)
    for (const s of seats) {
      const args = [
        "--import",
        import.meta.resolve("tsx"),
        resolve("scripts/league/agent.mjs"),
        dir.split("/").at(-1),
        s,
        String(n),
      ]
      write(dir + "/connect/" + n + "-" + s + ".json", {
        mcpServers: { cowards_league: { command: process.execPath, args } },
      })
    }
}
// Keep the original public comparison and private room journal unchanged.
export const lastDay = (st) => (st.extended ? 6 : 3)
export const comparisonLabel = (n) =>
  n === 3 ? "comparison" : "comparison-" + n
export function extend(dir) {
  const st = state(dir)
  assert(
    st.stage === "complete" && st.day === 3 && !st.extended,
    "Only a completed three-day season can extend",
  )
  assert.deepEqual(
    roster.parse(read(dir + "/roster.json")),
    st.teams,
    "Roster locked",
  )
  for (const n of [1, 2, 3]) {
    const d = read(releasePath(dir, n))
    assert(d.day === n && d.games.length === 48)
    assert.deepEqual(d.teams, st.teams)
    for (const s of seats) {
      const t = read(turnPath(dir, n, s))
      assert(t.finished && t.entry?.id)
    }
  }
  assert.equal(read(dir + "/public/comparison.json").games.length, 96)
  for (const n of [4, 5, 6]) {
    assert(
      !existsSync(releasePath(dir, n)) &&
        !existsSync(dir + "/private/day-" + n + "-runs.json"),
    )
    for (const s of seats) assert(!existsSync(turnPath(dir, n, s)))
  }
  connections(dir, [4, 5, 6])
  write(statePath(dir), { ...st, extended: true, stage: "released" })
}
export async function provision(dir) {
  const st = state(dir)
  assert.equal(st.day, 0)
  for (const s of seats) {
    const api = account(dir, s)
    const { handle } = read(dir + "/private/" + s + ".json")
    if (!st.connected.includes(s)) {
      try {
        await api.connect({ handle, displayName: handle })
      } catch (e) {
        if (e.details?.status !== 409) throw e
      }
    }
    assert.equal(
      (await api.requestData("workshop/guide", guide)).handle,
      handle,
    )
    if (!st.connected.includes(s)) st.connected.push(s)
    write(statePath(dir), st)
  }
}
export function open(dir) {
  const st = state(dir)
  assert(
    ["prepared", "released"].includes(st.stage) &&
      st.day < lastDay(st) &&
      st.connected.length === 4,
    "Provision teams or finish the current day first",
  )
  const teams = roster.parse(read(dir + "/roster.json"))
  if (st.teams) assert.deepEqual(teams, st.teams, "Roster locked")
  for (const key of ["name", "family", "handle"])
    assert.equal(
      new Set(Object.values(teams).map((t) => t[key].toLowerCase())).size,
      4,
      "Use four distinct " + key + " values",
    )
  for (const s of seats)
    assert.equal(teams[s].handle, read(dir + "/private/" + s + ".json").handle)
  st.teams = teams
  st.day++
  for (const s of seats) {
    const previous =
      st.day === 1 ? null : read(turnPath(dir, st.day - 1, s)).entry
    write(turnPath(dir, st.day, s), {
      ...(st.training ? { allowance: 900000, paused: 0 } : {}),
      started: null,
      finished: null,
      calls: 0,
      practice: [],
      entry: previous ? { ...previous, statement: "", carried: true } : null,
    })
  }
  st.stage = "open"
  write(statePath(dir), st)
}
export const budget = 600000
export const allowance = (turn) =>
  (turn.allowance ?? budget) + (turn.paused ?? 0)
export function closeTurn(turn, now) {
  if (turn.finished) return
  if (turn.started === null || now < turn.started + allowance(turn))
    throw new Problem("An author window is still open or unstarted.")
  if (!turn.entry)
    throw new Problem("No valid opening entry at deadline. Stop this pilot.")
  turn.finished = turn.started + allowance(turn)
}
export async function freeze(dir) {
  const st = state(dir)
  assert.equal(st.stage, "open")
  for (const s of seats) {
    const path = turnPath(dir, st.day, s)
    await locked(path, async () => {
      const turn = read(path)
      closeTurn(turn, Date.now())
      assert(turn.entry && turn.finished)
      write(path, turn)
    })
  }
  st.stage = "locked"
  write(statePath(dir), st)
}
export function summary(dir) {
  const st = state(dir)
  const turns = st.day
    ? seats.map((s) => {
        const t = read(turnPath(dir, st.day, s))
        return {
          seat: s,
          started: t.started !== null,
          secondsLeft: t.finished
            ? 0
            : t.started === null
              ? allowance(t) / 1000
              : Math.max(
                  0,
                  Math.ceil((t.started + allowance(t) - Date.now()) / 1000),
                ),
          saved: !!t.entry,
          carried: t.entry?.carried ?? false,
          locked: !!t.finished,
          practice: t.practice.length,
          calls: metrics(turnPath(dir, st.day, s))?.calls ?? t.calls,
        }
      })
    : []
  return {
    stage: st.stage,
    fixtures: st.fixtures,
    day: st.day,
    scheduledDays: st.challenge ? 6 : lastDay(st),
    accounts: st.connected.length,
    turns,
    report: existsSync(dir + "/public/index.html")
      ? dir + "/public/index.html"
      : null,
  }
}
