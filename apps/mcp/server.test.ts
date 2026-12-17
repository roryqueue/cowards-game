import { readFileSync } from "node:fs"
import type { SpriteSet } from "@cowards/spec/local-sprites"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js"
import { afterEach, expect, it, vi } from "vitest"
import { createServer } from "./server.js"
import { Workshop } from "./workshop.js"

const credentials = {
  COWARDS_MCP_USERNAME: "user",
  COWARDS_MCP_PASSWORD: "secret-password",
}
const login = () =>
  Response.json(
    { user: { handle: "owner" } },
    { headers: { "set-cookie": "cowards_session=private; HttpOnly" } },
  )
const revisionId = "strategy-revision:workshop:typescript:" + "a".repeat(64)
const matchId =
  "match:match-set:workshop:practice:18cbb861-9f8e-412e-a283-7e43f378bcf1:0"
const clients: Client[] = []
async function setup() {
  const api = new Workshop(credentials)
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(login())
  vi.stubGlobal("fetch", fetch)
  const [a, b] = InMemoryTransport.createLinkedPair()
  const server = createServer(api)
  const client = new Client({ name: "test", version: "1" })
  clients.push(client)
  await server.connect(a)
  await client.connect(b)
  const call = (name: string, args = {}) =>
    client.callTool({ name, arguments: args })
  return { client, call, fetch }
}
afterEach(async () => {
  await Promise.all(clients.splice(0).map((c) => c.close()))
  vi.unstubAllGlobals()
})

it("discovers tools offline and rejects unknown fields, nonlocal ports and malformed IDs before login", async () => {
  const { client, call, fetch } = await setup()
  const product = JSON.parse(
    readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
  )
  expect(client.getServerVersion()?.version).toBe(product.version)
  const { tools } = await client.listTools()
  expect(
    tools.find((t) => t.name === "submit_strategy")?.annotations?.readOnlyHint,
  ).toBe(false)
  expect(
    tools.find((t) => t.name === "get_results")?.annotations?.readOnlyHint,
  ).toBe(true)
  expect(JSON.stringify(tools)).not.toContain("secret-password")
  expect((await call("get_source", { revisionId: "../admin" })).isError).toBe(
    true,
  )
  expect(
    (await call("get_starter", { url: "https://example.org" })).isError,
  ).toBe(true)
  expect(
    (
      await call("launch_series", {
        revisionId: revisionId.replace(
          "typescript:",
          "typescript:structured-v1:",
        ),
        arena: "smoke",
        opponent: "all",
      })
    ).isError,
  ).toBe(true)
  expect(fetch).not.toHaveBeenCalled()
  expect(() => new Workshop({ COWARDS_MCP_PORT: "3000@remote" })).toThrow()
})
it("shares one login, forwards the account cookie only to loopback, and keeps the new defaults", async () => {
  const { call, fetch } = await setup()
  fetch.mockImplementation(async () =>
    Response.json({
      source: "example",
      label: "Scout",
      callbacks: "author-v1",
      coordinateMode: "relative-v1",
      sourceFormat: "typescript",
      orderContract: "structured-v1",
      visibility: "stone-cover-v1",
      secret: "private",
    }),
  )
  const results = await Promise.all([call("get_starter"), call("get_starter")])
  expect(fetch).toHaveBeenCalledTimes(3)
  expect(fetch.mock.calls[1]?.[0]).toBe(
    "http://127.0.0.1:3000/api/workshop/guide?callbacks=author-v1&coordinateMode=relative-v1&sourceFormat=typescript&orderContract=structured-v1&visibility=stone-cover-v1",
  )
  expect(fetch.mock.calls[1]?.[1]).toMatchObject({
    redirect: "manual",
    headers: {
      cookie: "cowards_session=private",
      "x-workshop-account": "owner",
    },
  })
  expect(results[0]?.structuredContent).toMatchObject({ source: "example" })
  expect(JSON.stringify(results)).not.toMatch(/private|secret-password/)
})
it("reports admission limits without leaking response text, following redirects or retrying writes", async () => {
  const { call, fetch } = await setup()
  fetch.mockResolvedValueOnce(
    new Response("secret-password", {
      status: 429,
      headers: { "retry-after": "60" },
    }),
  )
  const result = await call("launch_practice", {
    revisionId,
    opponent: revisionId,
    arena: "smoke",
    startingSide: "top",
    initialInitiative: "second",
  })
  expect(JSON.parse(String(fetch.mock.calls.at(-1)?.[1]?.body))).toMatchObject({
    startingSide: "top",
    initialInitiative: "second",
    opponentId: revisionId,
    revisionId,
  })
  expect(result.isError).toBe(true)
  expect(result.structuredContent).toMatchObject({
    status: 429,
    retryAfter: "60",
  })
  expect(JSON.stringify(result)).not.toContain("secret-password")
  expect(fetch).toHaveBeenCalledTimes(2)
  fetch.mockResolvedValueOnce(
    new Response(null, {
      status: 307,
      headers: { location: "https://example.org/" },
    }),
  )
  expect((await call("submit_strategy", { source: "test" })).isError).toBe(true)
  expect(fetch).toHaveBeenCalledTimes(3)
})
it("submits the selected fixed opponent and keeps legacy settings on source retrieval", async () => {
  const { call, fetch } = await setup()
  fetch.mockResolvedValueOnce(
    new Response("example", { headers: { "content-type": "text/plain" } }),
  )
  expect(
    (await call("get_source", { revisionId })).structuredContent,
  ).toMatchObject({
    orderContract: "json-v1",
    visibility: "clear-v1",
    coordinateMode: "global-v1",
  })
  fetch.mockResolvedValueOnce(
    Response.json({
      matchSetId: "test",
      matchCount: 4,
      status: "pending",
      matches: [],
      scoring: { complete: false, degraded: false, rankings: [] },
    }),
  )
  const r = await call("launch_series", {
    revisionId,
    opponent: "corner-lurker",
    arena: "standard-cross",
  })
  expect(r.structuredContent).toMatchObject({ matchCount: 4 })
  expect(JSON.parse(String(fetch.mock.calls.at(-1)?.[1]?.body))).toMatchObject({
    practiceSeries: true,
    rematchOpponent: "corner-lurker",
    presetId: "standard-v1",
  })
})
it("refuses incompatible solo comparisons and strips private data from errors", async () => {
  const { call, fetch } = await setup()
  for (const opponentRevision of ["old", "new"]) {
    fetch.mockResolvedValueOnce(
      Response.json({
        opening: {
          id: matchId,
          revision:
            opponentRevision === "old"
              ? revisionId
              : revisionId.replaceAll("aaaa", "bbbb"),
          arena: "Smoke",
          opponent: "cautious",
          opponentRevision,
          side: "blue",
          coordinateMode: "global-v1",
          perspective: "spectator",
          seed: "same",
        },
        actions: [],
        measures: [],
        result: "Draw",
        active: { Blue: 0, Orange: 0 },
        source: "secret-password",
      }),
    )
  }
  const result = await call("compare_solo", {
    before: matchId,
    after: matchId.replace("18cb", "28cb"),
  })
  expect(result.isError).toBe(true)
  expect(JSON.stringify(result)).toContain("identical")
  expect(JSON.stringify(result)).not.toContain("secret-password")
})

it("counts complete results from both seats and gives system failures no record", async () => {
  const { call, fetch } = await setup()
  const matchSetId = matchId.slice(6, -2)
  const local = "player:workshop-local"
  const opponent = "player:opponent:cautious"
  const match = {
    matchId,
    bottomPlayerId: local,
    topPlayerId: opponent,
    status: "complete",
    hasReplay: true,
    outcome: { type: "WIN", winnerPlayerId: local },
  }
  const run = {
    matchSetId,
    matchCount: 1,
    status: "complete",
    matches: [match],
    scoring: { complete: true, rankings: [], degraded: false },
  }
  fetch.mockResolvedValueOnce(Response.json(run))
  expect(
    (await call("get_results", { matchSetId })).structuredContent,
  ).toMatchObject({ record: { wins: 1, losses: 0, draws: 0 } })
  fetch.mockResolvedValueOnce(
    Response.json({
      ...run,
      matches: [
        {
          ...match,
          bottomPlayerId: opponent,
          topPlayerId: local,
          outcome: { type: "WIN", winnerPlayerId: opponent },
        },
      ],
    }),
  )
  expect(
    (await call("get_results", { matchSetId })).structuredContent,
  ).toMatchObject({ record: { wins: 0, losses: 1, draws: 0 } })
  fetch.mockResolvedValueOnce(
    Response.json({
      ...run,
      status: "failed_system",
      scoring: { complete: false, rankings: [], degraded: true },
      matches: [
        {
          ...match,
          status: "failed_system",
          hasReplay: false,
          outcome: undefined,
        },
      ],
    }),
  )
  expect(
    (await call("get_results", { matchSetId })).structuredContent,
  ).toMatchObject({ record: null })
})

it("requires a fresh session after a 401 and keeps invalid code distinct from an unavailable checker", async () => {
  const { call, fetch } = await setup()
  fetch.mockResolvedValueOnce(new Response(null, { status: 401 }))
  const args = { source: "export default {" }
  expect(
    (await call("validate_strategy", args)).structuredContent,
  ).toMatchObject({ status: 401 })
  expect(fetch).toHaveBeenCalledTimes(2)
  fetch.mockResolvedValueOnce(login())
  const validation = {
    valid: false,
    errors: [
      { code: "TRANSPILE_FAILED", severity: "error", message: "Bad syntax" },
    ],
    warnings: [],
    sourceBytes: 16,
    forbiddenPatterns: [],
    sourceHash: "hash",
    runtimeVersion: "test",
    engineCompatibility: { spec: "test", engine: "test" },
  }
  fetch.mockResolvedValueOnce(
    Response.json({ checker: { status: "invalid" }, validation }),
  )
  expect(
    (await call("validate_strategy", args)).structuredContent,
  ).toMatchObject({ validation: { valid: false } })
  expect(fetch.mock.calls[2]?.[0]).toMatch(/sign-in$/)
  fetch.mockResolvedValueOnce(
    Response.json({
      checker: { status: "runtime_service_unavailable" },
      validation,
    }),
  )
  const result = await call("validate_strategy", args)
  expect(result.isError).toBe(true)
  expect(result.structuredContent).toMatchObject({
    checker: { status: "runtime_service_unavailable" },
  })
  expect(result.structuredContent).not.toHaveProperty("validation")
})

it("checks editable sprite masks offline, including team marks and mirrored facing", async () => {
  const { call, fetch } = await setup()
  const { set } = (await call("get_sprite_template")).structuredContent as {
    set: SpriteSet
  }
  expect(
    (await call("submit_sprite_set", { set, validateOnly: true }))
      .structuredContent,
  ).toEqual({ valid: true })
  for (const change of [
    { front: set.front.slice(1) },
    { front: set.front.map((row) => row.slice(1)) },
    { right: set.right.map((row) => row.replaceAll("t", ".")) },
    { palette: ["url(https://example.com)"] },
    { palette: ["#ffffff"] },
    { name: "fox" },
    { back: set.front },
    { right: set.front },
    { unknown: "ignored" },
  ]) {
    expect(
      (await call("submit_sprite_set", { set: { ...set, ...change } })).isError,
    ).toBe(true)
  }
  expect(fetch).not.toHaveBeenCalled()
})
