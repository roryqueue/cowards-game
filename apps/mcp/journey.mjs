import process from "node:process"
import console from "node:console"
// Explicit, disposable playtest only. Each client owns its own process and cookie.
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { setTimeout as wait } from "node:timers/promises"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js"

const port = process.env.COWARDS_MCP_PORT
assert(
  port && port !== "3000",
  "Choose the disposable playtest port explicitly.",
)
const clients = []
async function player(restore) {
  const handle = restore?.handle ?? "agent" + randomUUID().slice(0, 8)
  const password = restore?.password ?? "Alpha1" + randomUUID()
  const client = new Client({ name: "journey", version: "1" })
  clients.push(client)
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["--import", "tsx", "apps/mcp/main.ts"],
      env: {
        COWARDS_MCP_USERNAME: handle,
        COWARDS_MCP_PASSWORD: password,
        COWARDS_MCP_PORT: port,
      },
    }),
  )
  const { tools } = await client.listTools()
  console.log(tools.length, "tools")
  const call = async (name, args = {}, fail = false) => {
    const r = await client.callTool({ name, arguments: args })
    assert(!JSON.stringify(r).includes(password))
    assert(!JSON.stringify(r).includes("cowards_session="))
    if (!!r.isError !== fail)
      throw Error(
        name + " " + (r.isError ? r.content[0].text : "unexpected success"),
      )
    assert.deepEqual(JSON.parse(r.content[0].text), r.structuredContent)
    return r.structuredContent
  }
  if (!restore) {
    await call("register_account", { handle, displayName: handle })
    await client.close()
    return player({ handle, password })
  }
  assert.equal((await call("game_guide")).handle, handle)
  call.reconnect = () => player({ handle, password })
  return call
}
async function poll(read, ready) {
  for (let i = 0; i < 240; i++) {
    const result = await read()
    if (ready(result)) return result
    await wait(2000)
  }
  throw Error("Timed out")
}
try {
  let [a, b] = await Promise.all([player(), player()])
  const { set } = await a("get_sprite_template")
  assert.equal(
    (await a("submit_sprite_set", { set, validateOnly: true })).valid,
    true,
  )
  const { spriteId } = await a("submit_sprite_set", { set })
  assert.deepEqual((await a("get_sprite_set", { spriteId })).set, set)
  await a("submit_sprite_set", { set }, true)
  await b("get_sprite_set", { spriteId }, true)
  await b("set_default_sprite", { spriteId }, true)
  await a("set_default_sprite", { spriteId })
  assert.equal((await a("list_sprite_sets")).defaultId, spriteId)
  assert.equal((await b("list_sprite_sets")).defaultId, "auto")
  console.log("Sprite ownership and template passed")
  for (const sourceFormat of ["python", "rust", "zig"]) {
    const starter = await a("get_starter", { sourceFormat })
    assert.equal(starter.sourceFormat, sourceFormat)
    assert(starter.source.length)
  }
  const examples = (await a("game_guide")).authoring.examples
  assert.deepEqual(
    examples.map((e) => e.id),
    ["skeleton", "minimal", "objective", "memory", "grid"],
  )
  const sample = await a("get_starter", { example: "objective" })
  const trial = await a("playground", {
    draft: sample,
    setup: {
      method: "soldierBrain",
      side: "top",
      initialInitiative: "second",
      objective: { targetX: 0, targetY: 0, signal: 0 },
    },
  })
  assert.equal(trial.status, "valid")
  assert.equal(trial.raw.soldierMemory, 0)
  assert.equal((await a("list_revisions")).total, 0)
  const fromExample =
    process.argv.includes("--examples") &&
    process.argv.includes("--practice-only")
  const draft = fromExample ? sample : await a("get_starter")
  assert.equal(draft.coordinateMode, "relative-v1")
  assert.equal(
    (await a("validate_strategy", { ...draft, source: "export default {" }))
      .validation.valid,
    false,
  )
  const revised = {
    ...draft,
    source: fromExample
      ? draft.source
          .replace("signal: 0", "signal: 1")
          .replace('type: "WAIT"', 'type: "TURN_TO_STONE"')
      : draft.source.replace("signal: 1", "signal: 2"),
  }
  assert.notEqual(draft.source, revised.source)
  assert.equal((await a("validate_strategy", draft)).validation.valid, true)
  const submit = async (call, body) =>
    (await call("submit_strategy", body)).revision.id
  const one = await submit(a, draft)
  const two = await submit(a, revised)
  const other = await submit(b, {
    ...draft,
    coordinateMode: "global-v1",
    source: draft.source + "\n// Other entrant",
  })
  assert.equal(
    (await a("get_source", { revisionId: one })).source,
    draft.source,
  )
  assert.equal((await a("list_revisions")).total, 2)
  await b("get_source", { revisionId: one }, true)
  const setup = {
    method: "soldierBrain",
    side: "top",
    initialInitiative: "second",
    soldierMemory: false,
    terrainStones: [{ x: 2, y: 1 }],
  }
  const preview = await a("playground", {
    revisionId: one,
    setup,
    preview: true,
  })
  assert.equal(preview.status, "preview")
  assert.equal(preview.input.soldierMemory, false)
  assert(
    preview.input.awarenessGrid.cells.some((c) => c.contents === "UNKNOWN"),
  )
  const evaluated = await a("playground", { revisionId: one, setup })
  assert.deepEqual(evaluated.input, preview.input)
  assert.equal(evaluated.status, "valid")
  assert(evaluated.raw.action)
  await b("playground", { revisionId: one, setup }, true)
  assert.equal((await a("list_revisions")).total, 2)
  console.log("Submissions, private source and playground checks passed")
  const practice = async (revisionId) => {
    const { matchSetId } = await a("launch_practice", {
      revisionId,
      opponent: fromExample ? one : "cautious",
      arena: "standard-cross",
      ...(fromExample
        ? { startingSide: "top", initialInitiative: "second" }
        : {}),
    })
    console.log("Launched", matchSetId)
    await b("get_results", { matchSetId }, true)
    const result = await poll(
      () => a("get_results", { matchSetId }),
      (r) => !["pending", "running"].includes(r.status),
    )
    assert.equal(result.status, "complete")
    assert.equal(
      result.record.wins + result.record.losses + result.record.draws,
      1,
    )
    const matchId = result.matches[0].matchId
    if (revisionId === two) {
      assert.equal(result.comparison.matchId, matchId)
      assert.equal(result.comparison.before, before)
      assert.equal(result.comparison.replays.length, 2)
    } else assert.equal(result.comparison, undefined)
    console.log("Solo complete", matchId)
    const choice = fromExample ? 1 : 8
    await b("inspect_choice", { matchId, choice }, true)
    const decision = await a("inspect_choice", { matchId, choice })
    assert.equal(decision.cells.length, 25)
    const query = {
      matchId,
      phase: decision.phase,
      round: decision.round,
      soldier: decision.soldier,
      cycle: decision.cycle + 1,
    }
    const optIn = { ...query, includeMemory: true, includeObjective: true }
    await b("inspect_activation", optIn, true)
    const limited = await a("inspect_activation", query)
    assert.doesNotMatch(
      JSON.stringify(limited),
      /soldierMemory|strategyMemory|objectivePayload/,
    )
    const trace = await a("inspect_activation", optIn)
    assert.equal(trace.startingSide, fromExample ? "top" : "bottom")
    assert.equal(trace.cycles.length, 1)
    const cycle = trace.cycles[0]
    assert.equal(cycle.observation.cells.length, 25)
    const pick = {
      matchId,
      sequence: cycle.sequence,
      includeObjective: true,
      includeMemory: true,
    }
    await b("practice_setup", pick, true)
    const prepared = await a("practice_setup", pick)
    assert.equal(prepared.revisionId, revisionId)
    assert.equal(prepared.preview, true)
    const replayed = await a("playground", prepared)
    assert.equal(replayed.status, "preview")
    assert.deepEqual(
      replayed.input.awarenessGrid.cells,
      cycle.observation.cells,
    )
    assert.deepEqual(replayed.input.objective, trace.objectivePayload)
    assert.deepEqual(
      replayed.input.soldierMemory,
      cycle.observation.soldierMemory.before,
    )
    assert.deepEqual(cycle.observation.board, decision.board)
    assert.equal(
      trace.objectivePayload.signal,
      (revisionId === one ? 1 : 2) - (fromExample ? 1 : 0),
    )
    assert.equal(trace.selection.strategyMemory.before, null)
    assert(Object.hasOwn(cycle.observation.soldierMemory, "after"))
    const replay = await b("inspect_replay", {
      matchId,
      sequence: cycle.sequence,
    })
    assert.equal(replay.sequence, cycle.sequence)
    assert.doesNotMatch(
      JSON.stringify(replay),
      /soldierMemory|strategyMemory|objectivePayload|acceptedOrderCount/,
    )
    await b("practice_diagnostics", { matchId }, true)
    const report = await a("practice_diagnostics", { matchId })
    assert.equal(report.current.revisionId, revisionId)
    assert(report.current.delivered.count > 0)
    assert.equal(report.current.distinctSignals.count, 1)
    assert.doesNotMatch(
      JSON.stringify(report),
      /strategyMemory|soldierMemory|objectivePayload|awarenessGrid/,
    )
    const filters = { matchId, action: "MOVE", outcome: "failed", limit: 2 }
    const page = await b("query_replay", filters)
    assert.deepEqual(await a("query_replay", filters), page)
    assert.doesNotMatch(
      JSON.stringify(page),
      /signal|objective|memory|awareness|source/i,
    )
    const contractions = await a("query_replay", {
      matchId,
      eventType: "CONTRACTION_RESOLVED",
    })
    for (const e of contractions.events) {
      const at = await a("inspect_replay", { matchId, sequence: e.sequence })
      const prior = await a("inspect_replay", { matchId, sequence: e.before })
      assert.deepEqual(at.before, prior.after)
    }
    console.log(
      "Choice " + choice,
      decision.action,
      "failed MOVEs",
      page.total,
      "contractions",
      contractions.total,
    )
    return matchId
  }
  await a("name_candidate", { revisionId: one, label: "My private A" })
  const before = await practice(one)
  const after = await practice(two)
  const twin = await submit(a, { ...draft, coordinateMode: "global-v1" })
  await a("select_candidate", { revisionId: two })
  a = await a.reconnect()
  await a("name_candidate", { revisionId: one, label: "My renamed A" })
  await b("name_candidate", { revisionId: one, label: "unavailable" }, true)
  await b("select_candidate", { revisionId: one }, true)
  assert(!JSON.stringify(await b("candidate_status")).includes(one))
  const book = await a("candidate_status", { draft: revised.source })
  const byId = (id) => book.candidates.find((c) => c.revisionId === id)
  assert.equal(book.selected, two)
  assert.equal(byId(one).label, "My renamed A")
  assert.equal(byId(one).draftMatches, false)
  assert.equal(byId(two).draftMatches, true)
  assert.equal(byId(twin).tested, false)
  assert.deepEqual(byId(twin).sameSourceIds, [one])
  assert.equal(byId(one).starts[0].matchId, before)
  assert.equal(byId(one).starts[0].available, true)
  assert.equal(byId(one).starts[0].startingSide, fromExample ? "top" : "bottom")
  assert.equal(
    byId(one).starts[0].initialInitiative,
    fromExample ? "second" : "first",
  )
  assert.equal(byId(two).starts[0].matchId, after)
  const { selected } = await a("select_candidate", { revisionId: one })
  assert.equal(selected, one)
  await a("select_candidate", { revisionId: other }, true)
  assert.equal((await a("candidate_status")).selected, one)
  assert.equal((await a("list_revisions")).total, 3)
  console.log("Reconnected and selected tested ID", selected)
  await b("practice_diagnostics", { before, matchId: after }, true)
  const pair = await a("practice_diagnostics", { before, matchId: after })
  assert.equal(pair.comparison.decision.kind, "objective")
  assert.equal(pair.comparison.board.kind, "board")
  for (const key of ["before", "after"]) {
    const matchId = key === "before" ? before : after
    for (const d of [pair.comparison.decision, pair.comparison.board]) {
      const sequence = d[key]
      assert.equal(
        (await b("inspect_replay", { matchId, sequence })).sequence,
        sequence,
      )
    }
  }
  if (process.argv.includes("--practice-only")) {
    assert.equal(
      (await a("compare_solo", { before, after })).firstDifference.choice,
      fromExample ? 1 : 8,
    )
    console.log("Private practice journey passed")
  } else await exhibition()
  async function exhibition() {
    const { id } = await a("create_competition", {
      revisionId: selected,
      arena: "smoke",
      capacity: 2,
      name: "Agent trial",
    })
    assert((await b("list_competitions")).rooms.some((room) => room.id === id))
    await a("set_default_sprite", { spriteId: "auto" })
    await b("join_competition", { id, revisionId: other, spriteId }, true)
    await b("join_competition", { id, revisionId: other, spriteId: "fox" })
    console.log("Started exhibition", id)
    assert.equal((await a("practice_history")).runs.length, 2)
    const diff = (await a("compare_solo", { before, after })).firstDifference
    assert.equal(diff.choice, 8)
    assert.equal(diff.before.action, "MOVE RIGHT")
    assert.equal(diff.after.action, "TURN UP")
    async function checkReplay(matchId, stones) {
      const data = await b("inspect_replay", { matchId })
      assert.equal(data.after.soldiers.length, 16)
      assert.equal(data.perspective, "spectator")
      const rotated = await b("inspect_replay", { matchId, perspective: "top" })
      assert.equal(rotated.perspective, "top")
      assert.deepEqual(
        rotated.after.soldiers.find((s) => s.id === "top-soldier-1").position,
        { x: 9, y: 11 },
      )
      assert(
        !/memory|objective|awareness|source|ownerPrivate/i.test(
          JSON.stringify(rotated),
        ),
      )
      const hits = await b("query_replay", {
        matchId,
        perspective: "top",
        direction: "UP",
        limit: 2,
      })
      assert.equal(hits.perspective, "top")
      assert(hits.total > 0)
      assert(hits.events.every((e) => e.direction === "UP"))
      assert.equal(data.after.terrainStones.length, stones)
      assert(
        !/memory|objective|awareness|source|ownerPrivate/i.test(
          JSON.stringify(data),
        ),
      )
      const next = await b("inspect_replay", {
        matchId,
        sequence: data.nextSequence,
      })
      assert.equal(next.events[0].sequence, data.nextSequence)
      return data.sprites
    }
    assert.equal((await checkReplay(before, 4)).bottom, set.name)
    const result = await poll(
      () => b("get_competition", { id }),
      (r) => r.standings || r.matches.some((m) => m.status === "failed_system"),
    )
    assert.doesNotMatch(JSON.stringify(result), /My renamed A|My private A/)
    assert.equal(result.standings.length, 2)
    assert.equal(result.matches.length, 4)
    assert(result.matches.every((m) => m.status === "complete"))
    console.log("Exhibition complete", result.matches[0].id)
    assert.deepEqual(
      result.players.map((p) => p.spriteName),
      [set.name, "Fox"],
    )
    for (const match of result.matches) {
      const expected =
        match.bottom === result.players[0].handle
          ? [set.name, "Fox"]
          : ["Fox", set.name]
      const sprites = await checkReplay(match.id, 0)
      assert.deepEqual([sprites.bottom, sprites.top], expected)
    }
    console.log("MCP journey passed")
  }
} finally {
  await Promise.all(clients.map((c) => c.close()))
}
