import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import { setTimeout as wait } from "node:timers/promises"
import {
  BOTTOM_STARTING_POSITIONS,
  TOP_STARTING_POSITIONS,
  CANONICAL_ARENA_CATALOG_V1_37,
  INITIAL_BOUNDS,
} from "@cowards/spec"
import { entrantSprite } from "./sprites.mjs"
import { rooms, entry } from "../../apps/mcp/league.mjs"
import {
  seats,
  arenas,
  state,
  statePath,
  lastDay,
  comparisonLabel,
  releasePath,
  read,
  write,
  account,
  turnPath,
  origin,
} from "./store.mjs"
import { rules, replay } from "./actions.mjs"

export function schedule(comparison) {
  return arenas.flatMap((arena) =>
    comparison
      ? seats.flatMap((subject) =>
          seats
            .filter((v) => v !== subject)
            .map((rival) => ({
              arena,
              subject,
              players: [subject, rival].sort(),
            })),
        )
      : [{ arena, players: seats }],
  )
}
export function table(games, players = seats) {
  const rows = players
    .map((team) => {
      const own = games.filter((g) => g.blue === team || g.orange === team)
      const wins = own.filter((g) => g.winner === team).length,
        draws = own.filter((g) => !g.winner).length
      return {
        team,
        wins,
        draws,
        losses: own.length - wins - draws,
        points: wins * 3 + draws,
      }
    })
    .sort((a, b) => b.points - a.points || b.wins - a.wins)
  let rank = 1
  return rows.map((r, i) => {
    if (i && (rows[i - 1].points !== r.points || rows[i - 1].wins !== r.wins))
      rank = i + 1
    return { rank, ...r }
  })
}
export function matrix(room, teams, players) {
  const find = (handle) => players.find((s) => teams[s].handle === handle)
  const games = room.matches.map((m) => {
    const blue = find(m.bottom),
      orange = find(m.top),
      first = find(m.first),
      winner = m.winner ? find(m.winner) : null
    assert(
      blue &&
        orange &&
        blue !== orange &&
        [blue, orange].includes(first) &&
        (!m.winner || [blue, orange].includes(winner)) &&
        m.status === "complete",
      "Bad result",
    )
    return { id: m.id, blue, orange, first, winner, attempt: m.attempt }
  })
  assert.equal(games.length, 2 * players.length * (players.length - 1))
  assert.equal(new Set(games.map((g) => g.id)).size, games.length)
  assert.equal(
    new Set(games.map((g) => g.blue + g.orange + g.first)).size,
    games.length,
    "Duplicate condition",
  )
  assert.equal(room.standings?.length, players.length)
  for (const { team, rank, ...row } of table(games, players)) {
    const handle = teams[team].handle
    assert.deepEqual(
      room.standings.find((r) => r.handle === handle),
      { handle, ...row },
    )
  }
  return games
}
export function verifyOpening(r, arena) {
  const board = r.after
  const canonical = CANONICAL_ARENA_CATALOG_V1_37.arenas.find(
    (a) => a.id === "arena:" + arena + ":v1",
  )
  assert(canonical)
  assert.equal(r.arena, canonical.id)
  assert.deepEqual(board.bounds, INITIAL_BOUNDS)
  const order = (a, b) => a.y - b.y || a.x - b.x
  assert.deepEqual(
    [...board.terrainStones].sort(order),
    [...canonical.terrainStones].sort(order),
  )
  assert.equal(board.soldiers.length, 16)
  for (const [owner, positions, facing] of [
    [r.blue, BOTTOM_STARTING_POSITIONS, "UP"],
    [r.orange, TOP_STARTING_POSITIONS, "DOWN"],
  ]) {
    const units = board.soldiers.filter(
      (u) =>
        u.ownerPlayerId === owner &&
        u.status === "ACTIVE" &&
        u.facing === facing,
    )
    assert.deepEqual(
      units.map((s) => s.position).sort((a, b) => a.x - b.x),
      positions,
    )
  }
}
export function compare(opening, games) {
  assert.equal(opening.length, 48)
  assert.equal(games.length, 96)
  const score = (g, s) => (!g.winner ? 1 : g.winner === s ? 3 : 0)
  return seats.map((team) => {
    const own = games.filter((g) => g.subject === team)
    const rows = opening
      .filter((g) => [g.blue, g.orange].includes(team))
      .map((prev) => {
        const matches = own.filter((g) =>
          ["arena", "blue", "orange", "first"].every((k) => g[k] === prev[k]),
        )
        assert.equal(matches.length, 1)
        const next = matches[0]
        return {
          rival: prev.blue === team ? prev.orange : prev.blue,
          before: score(prev, team),
          after: score(next, team),
          opening: prev.id,
          final: next.id,
        }
      })
    assert.equal(own.length, 24)
    assert.equal(rows.length, 24)
    const totals = (arr) => ({
      before: arr.reduce((a, r) => a + r.before, 0),
      after: arr.reduce((a, r) => a + r.after, 0),
      improved: arr.filter((r) => r.after > r.before).length,
      regressed: arr.filter((r) => r.after < r.before).length,
    })
    return {
      team,
      ...totals(rows),
      byOpponent: seats
        .filter((s) => s !== team)
        .map((rival) => ({
          rival,
          ...totals(rows.filter((r) => r.rival === rival)),
        })),
      rows,
    }
  })
}
const path = "local-competitions"
async function enter(dir, st, plan, clients, rec, save) {
  const { players, arena, subject } = plan
  const api = clients[players[0]]
  const arenaId = "arena:" + arena + ":v1"
  const entries = players.map(
    (s) =>
      read(turnPath(dir, subject && subject !== s ? 1 : st.day, s)).entry.id,
  )
  if (rec.entries) assert.deepEqual(entries, rec.entries, "Changed entry")
  else {
    rec.entries = entries
    save()
  }
  if (!rec.id && !rec.creating && !rec.sprites && st.modelSprites) {
    rec.sprites = await Promise.all(
      players.map((s) =>
        entrantSprite(clients[s], st.teams[s]).then((id) => id ?? null),
      ),
    )
    save()
  }
  if (!rec.id) {
    const found = (await api.requestData(path, rooms)).filter(
      (r) => r.name === rec.name,
    )
    assert(found.length <= 1, "Ambiguous room")
    if (found.length) rec.id = found[0].id
    else {
      assert(!rec.creating, "Unresolved room creation. Check server history.")
      rec.creating = true
      save()
      try {
        rec.id = (
          await api.requestData(path, entry, {
            action: "create",
            arena: arenaId,
            name: rec.name,
            capacity: players.length,
            revision: entries[0],
            spriteId: rec.sprites?.[0] ?? undefined,
          })
        ).id
      } catch (e) {
        if ([400, 409, 429].includes(e.details?.status)) {
          delete rec.creating
          save()
        }
        throw e
      }
    }
    save()
  }
  const fetchRoom = async () => {
    const rows = await api.requestData(path + "?id=" + rec.id, rooms)
    const room = rows[0]
    assert(
      rows.length === 1 &&
        room.id === rec.id &&
        room.name === rec.name &&
        room.capacity === players.length &&
        room.arena === arenaId &&
        room.orderContract === rules.orderContract &&
        room.visibility === rules.visibility,
    )
    assert(room.players.length > 0 && room.players.length <= players.length)
    assert.deepEqual(
      room.players.map((p) => p.handle),
      players.slice(0, room.players.length).map((s) => st.teams[s].handle),
    )
    return room
  }
  let room = await fetchRoom()
  while (room.players.length < players.length) {
    const i = room.players.length
    const joined = await clients[players[i]].requestData(path, entry, {
      action: "join",
      id: rec.id,
      revision: entries[i],
      spriteId: rec.sprites?.[i] ?? undefined,
    })
    assert.equal(joined.id, rec.id)
    room = await fetchRoom()
    assert.equal(room.players.length, i + 1)
  }
  return fetchRoom
}
export async function run(dir, comparison = false, retry = false) {
  const st = state(dir)
  assert(
    comparison
      ? st.day === lastDay(st) && st.stage === "released"
      : st.stage === "locked",
    "Lock all teams first, or check status for completed play.",
  )
  const clients = Object.fromEntries(seats.map((s) => [s, account(dir, s)]))
  const label = comparison ? comparisonLabel(st.day) : "day-" + st.day
  const file = dir + "/private/" + label + "-runs.json"
  const records = existsSync(file) ? read(file) : {}
  const save = () => write(file, records)
  const games = []
  const end = Date.now() + 45 * 60000
  for (const [i, plan] of schedule(comparison).entries()) {
    const rec = (records[i] ??= {
      name: "League " + st.tag + " " + label + " " + plan.arena + " " + (i + 1),
      evidence: {},
    })
    const fetchRoom = await enter(dir, st, plan, clients, rec, save)
    let retried = false
    let room
    for (;;) {
      assert(
        Date.now() < end,
        "Polling timebox reached. Resume with the same command.",
      )
      room = await fetchRoom()
      if (room.standings) break
      if (room.matches.some((m) => m.status === "failed_system")) {
        assert(
          retry && !retried,
          "System failure in " + rec.id + ". Fix and use retry.",
        )
        retried = true
        await clients[plan.players[0]].requestData(path, entry, {
          action: "retry",
          id: rec.id,
        })
      } else
        assert(
          room.matches.some((m) => ["running", "pending"].includes(m.status)),
          "No complete standings",
        )
      await wait(3000)
    }
    const results = matrix(room, st.teams, plan.players)
    for (const g of results) {
      if (!rec.evidence[g.id]) {
        const r = await replay(clients.a, g.id, 0, true)
        verifyOpening(r, plan.arena)
        assert.equal(
          r.result,
          !g.winner
            ? "Draw"
            : g.winner === g.blue
              ? "Blue wins"
              : "Orange wins",
        )
        for (const side of ["Blue", "Orange"])
          assert.equal(
            Object.values(r.scouting.sides[side].losses).reduce(
              (a, b) => a + b,
              0,
            ) + r.finalActive[side],
            8,
          )
        rec.evidence[g.id] = {
          ...r.scouting,
          perspective: r.perspective,
          coordinateModes: r.coordinateModes,
          finalActive: r.finalActive,
          stats: r.stats,
        }
        save()
      }
      games.push({
        ...g,
        subject: plan.subject,
        arena: plan.arena,
        url: origin + "/matches/" + encodeURIComponent(g.id) + "/replay",
        ...rec.evidence[g.id],
      })
    }
    console.log(rec.name, games.length, "verified Matches")
  }
  assert.equal(new Set(games.map((g) => g.id)).size, comparison ? 96 : 48)
  if (comparison) {
    write(dir + "/public/" + label + ".json", {
      fixtures: st.fixtures,
      games,
      changes: compare(read(releasePath(dir, 1)).games, games),
    })
    st.stage = "complete"
  } else {
    const past = Array.from(
      { length: st.day - 1 },
      (_, i) => read(releasePath(dir, i + 1)).games,
    ).flat()
    const statements = seats.map((team) => {
      const { statement, carried } = read(turnPath(dir, st.day, team)).entry
      return { team, statement, carried }
    })
    write(releasePath(dir, st.day), {
      fixtures: st.fixtures,
      day: st.day,
      teams: st.teams,
      table: table(games),
      standings: table([...past, ...games]),
      statements,
      games,
    })
    st.stage = "released"
  }
  write(statePath(dir), st)
}
