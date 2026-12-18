import assert from "node:assert/strict"
import process from "node:process"
import console from "node:console"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js"
import { directory, read, state } from "../../scripts/league/store.mjs"

const dir = directory(process.argv[2])
const st = state(dir)
assert(
  st.fixtures && st.day === 2 && st.stage === "open",
  "Only for day 2 of a scripted rehearsal",
)
const client = new Client({ name: "league-check", version: "1" })
try {
  const config = read(dir + "/connect/2-a.json").mcpServers.cowards_league
  await client.connect(new StdioClientTransport(config))
  const tools = (await client.listTools()).tools
  assert.equal(tools.length, 20)
  for (const name of [
    "name_candidate",
    "save_candidate",
    "select_candidate",
    "read_packet",
    "practice_setup",
  ])
    assert(tools.some((t) => t.name === name))
  const call = async (name, args = {}) => {
    const r = await client.callTool({ name, arguments: args })
    if (r.isError) throw Error(r.content[0].text)
    return r.structuredContent
  }
  assert.equal((await call("start")).notebook, undefined)
  assert.equal(
    (await call("read_packet", { section: "notebook" })).text,
    "private fixture",
  )
  await assert.rejects(call("standings", { day: 2 }))
  await assert.rejects(call("get_source"))
  const report = await call("standings", { day: 1 })
  assert.equal(report.standings.length, 4)
  assert(!JSON.stringify(report).includes("private fixture"))
  const { games, total } = await call("scout", { day: 1, team: "b" })
  assert.equal(total, 24)
  assert.equal(games.length, 8)
  assert.equal(
    (await call("replay", { matchId: games[0].id })).after.soldiers.length,
    16,
  )
  await assert.rejects(
    call("inspect_activation", { matchId: games[0].id, includeMemory: true }),
  )
  await assert.rejects(call("practice_diagnostics", { matchId: games[0].id }))
  assert.equal(
    (
      await call("query_replay", {
        matchId: games[0].id,
        eventType: "MATCH_STARTED",
      })
    ).total,
    1,
  )
  assert.equal((await call("finish")).locked, true)
  await assert.rejects(
    call("submit", { source: "test", statement: "", notebook: "" }),
  )
  console.log("League MCP turn passed")
} finally {
  await client.close()
}
