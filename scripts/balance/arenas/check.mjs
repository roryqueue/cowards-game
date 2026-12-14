import assert from "node:assert/strict"
import test from "node:test"
import {
  findBackstabPairs,
  isWithinBounds,
  resolveBackstabBoundary,
  resolveMove,
  resolveTurn,
} from "@cowards/engine"
import { CANONICAL_ARENA_CATALOG_V1_37 as official } from "@cowards/spec"
import { admitPractice } from "../../../apps/runtime-service/src/local.ts"
const { createCandidateInitialGameStateV119: create } = await import(
  snapshot + "packages/engine/src/kernel/create-initial-state.ts"
)
const { validateCanonicalArena } = await import(
  snapshot + "packages/spec/src/semantic-integrity.ts"
)
import {
  groups,
  matrix,
  setups,
  original,
  study,
  turns,
  followup,
  snapshot,
  stemFor,
  checkControls,
} from "./design.mjs"
import { checkOpening, verify } from "./verify.mjs"

import { readFileSync, existsSync } from "node:fs"
import { gunzipSync } from "node:zlib"
import { game } from "./frames.mjs"
import { pocketEntries } from "./pockets.mjs"
import { openFiles, passage } from "./passage.mjs"
import { laneChange } from "./lanes.mjs"
import { parsePracticeChronicle } from "../../../apps/web/app/matches/replay-ready.ts"
import { publicReplay } from "../counterplay/evidence.mjs"
import { digest } from "../counterplay/schedule.mjs"
import { createCandidateInitialGameStateV119 as ordinary } from "../../../packages/engine/src/kernel/create-initial-state.ts"
const { resolveContraction } = await import(
  snapshot + "packages/engine/src/contraction.ts"
)

test("matched conditions, identities and geometry", () => {
  assert.equal(groups.length, turns ? 40 : 24)
  assert.equal(
    new Set(matrix.map((r) => r.match.matchId)).size,
    turns ? 80 : 96,
  )
  assert.equal(new Set(setups.map((s) => s.hash)).size, turns ? 2 : 4)
  for (const group of groups) {
    for (const row of group) {
      const { match, slot, setup } = row
      assert.deepEqual(slot, group[0].slot)
      assert.equal(
        match.bottomStrategyRevisionId,
        group[0].match.bottomStrategyRevisionId,
      )
      assert.equal(
        match.topStrategyRevisionId,
        group[0].match.topStrategyRevisionId,
      )
      const { state } = create({
        ...match,
        initialInitiativePlayerId: slot.initialInitiativePlayerId,
      })
      checkOpening(state, row)
      assert.equal(state.initiativePlayerId, slot.initialInitiativePlayerId)
      const rotated = (p) => ({ x: 11 - p.x, y: 11 - p.y })
      for (const p of setup.terrainStones)
        assert(
          setup.terrainStones.some((q) => q.x === 11 - p.x && q.y === 11 - p.y),
        )
      for (const [i, s] of state.soldiers.entries()) {
        assert.deepEqual(rotated(s.position), state.soldiers[15 - i].position)
        // Unobstructed inward step, then an open rank to enter either center file.
        const next = s.position.y === 0 ? 1 : 10
        for (const x of [5, 6, s.position.x])
          assert(!setup.terrainStones.some((p) => p.y === next && p.x === x))
      }
    }
  }
  if (turns) {
    const [four, pockets] = setups
    assert.deepEqual(pockets.soldiers, four.soldiers)
    assert.equal(pockets.terrainStones.length, 14)
    assert.deepEqual(
      four.terrainStones.filter((p) => !pockets.terrainStones.includes(p)),
      [
        { x: 3, y: 5 },
        { x: 8, y: 6 },
      ],
    )
    for (const layout of setups)
      assert.deepEqual(
        openFiles({ ...layout, bounds: layout.initialBounds }),
        [4, 5, 6, 7],
      )
    assert.equal(matrix.filter((r) => !r.reused).length, 56)
    assert.equal(matrix.filter((r) => r.a === "latch" && !r.reused).length, 32)
    for (const name of ["haven", "scout", "local", "pincer"]) {
      const series = groups
        .map((g) => g[0])
        .filter((r) => r.a === "latch" && r.b === name)
      assert.deepEqual(
        series.map((r) => r.slot.ordinal),
        [0, 1, 2, 3],
      )
    }
    return
  }
  if (study === "wall") {
    const [empty, posts, two, four] = setups
    for (const arm of setups) assert.deepEqual(arm.soldiers, empty.soldiers)
    for (const [arm, open] of [
      [two, [5, 6]],
      [four, [4, 5, 6, 7]],
    ]) {
      assert.equal(arm.terrainStones.length, 2 * (12 - open.length))
      for (const y of [5, 6]) {
        const blocked = arm.terrainStones
          .filter((p) => p.y === y)
          .map((p) => p.x)
        assert.deepEqual(
          Array.from({ length: 12 }, (_, x) => x).filter(
            (x) => !blocked.includes(x),
          ),
          open,
        )
      }
    }
    assert.deepEqual(
      two.terrainStones.filter((p) => p.x === 4 || p.x === 7),
      posts.terrainStones,
    )
    assert.deepEqual(
      groups[0].map((row) => row.reused),
      ["arenas", "passages", undefined, undefined],
    )
    return
  }
  if (study === "flanks") {
    const [empty, originalPosts, split, deep] = setups
    assert.deepEqual(empty.terrainStones, [])
    for (const [layout, y] of [
      [originalPosts, 5],
      [split, 4],
      [deep, 3],
    ]) {
      assert.deepEqual(layout.soldiers, empty.soldiers)
      assert.deepEqual(layout.terrainStones, [
        { x: 4, y },
        { x: 7, y },
        { x: 4, y: 11 - y },
        { x: 7, y: 11 - y },
      ])
    }
    assert.deepEqual(
      groups[0].map((row) => row.reused),
      ["arenas", "passages", undefined, undefined],
    )
    return
  }
  if (study === "passages") {
    const [wings, both, center, flanks] = setups
    for (const arm of setups) assert.deepEqual(arm.soldiers, wings.soldiers)
    assert.deepEqual(
      center.terrainStones.map((p) => p.x),
      [3, 8, 3, 8],
    )
    assert.deepEqual(
      flanks.terrainStones.map((p) => p.x),
      [4, 7, 4, 7],
    )
    assert.deepEqual(
      [...center.terrainStones, ...flanks.terrainStones].sort(
        (a, b) => a.y - b.y || a.x - b.x,
      ),
      both.terrainStones,
    )
    assert.equal(matrix.filter((r) => !r.reused).length, 48)
    return
  }
  const [smoke, gates, wings, both] = setups
  assert.deepEqual(gates.soldiers, smoke.soldiers)
  assert.deepEqual(both.soldiers, wings.soldiers)
  assert.deepEqual(gates.terrainStones, both.terrainStones)
  assert.deepEqual(
    gates.terrainStones.map(({ x, y }) => 1 + Math.min(x, y, 11 - x, 11 - y)),
    [4, 5, 5, 4, 4, 5, 5, 4],
  )
})
test("reject bad positions, swapped identities and ordinary admission", () => {
  for (const row of groups[0].filter((r) => r.setup.key !== "smoke")) {
    const { match, slot } = row
    for (const p of [row.setup.soldiers[0].position, { x: 12, y: 1 }]) {
      assert(
        !validateCanonicalArena({ ...match.arenaVariant, terrainStones: [p] })
          .ok,
      )
    }
    const { state } = create({
      ...match,
      initialInitiativePlayerId: slot.initialInitiativePlayerId,
    })
    const [a, b] = state.soldiers
    ;[a.id, b.id] = [b.id, a.id]
    assert.throws(() => checkOpening(state, row))
    assert(!official.arenas.some((a) => a.id === match.arenaVariant.id))
    assert.throws(
      () =>
        admitPractice({
          contractVersion: "local-workshop-v1",
          requestId: "test",
          match,
          strategies: {},
        }),
      /Arena mismatch/,
    )
  }
})

test("both canonical openings are unchanged", () => {
  for (const arena of official.arenas.filter((a) => a.schedulable)) {
    const { id, name, initialBounds, terrainStones } = arena
    const input = {
      ...matrix[0].match,
      initialInitiativePlayerId: matrix[0].slot.initialInitiativePlayerId,
      arenaVariant: { id, name, initialBounds, terrainStones },
    }
    assert.deepEqual(create(input), ordinary(input))
    assert(create(input).ok)
  }
})
if (followup)
  test("original control recordings match the frozen manifest", checkControls)
for (const row of groups[0].filter((r) => r.setup.terrainStones.length))
  test(row.setup.key + " erodes on the expected contractions", () => {
    const rings = {
      gates: [8, 8, 8, 4, 0],
      both: [8, 8, 8, 4, 0],
      center: [4, 4, 4, 0, 0],
      flanks: [4, 4, 4, 4, 0],
      split: [4, 4, 4, 4, 0],
      deep: [4, 4, 4, 0, 0],
      gap2: [16, 12, 8, 4, 0],
      gap4: [12, 8, 4, 0, 0],
      pockets: [10, 6, 2, 0, 0],
    }
    let { state } = create({
      ...row.match,
      initialInitiativePlayerId: row.slot.initialInitiativePlayerId,
    })
    // Keep one Soldier of each side on the final two files to reach every ring.
    state.soldiers[0].position = { x: 5, y: 6 }
    state.soldiers[8].position = { x: 6, y: 5 }
    for (const count of rings[row.setup.key]) {
      state = resolveContraction(state).state
      assert.equal(state.terrainStones.length, count)
    }
  })
if (study === "wall") {
  test("only immovable occupants close a column on either middle row", () => {
    const board = setups[2]
    const soldiers = [
      { position: { x: 5, y: 5 }, status: "STONE" },
      { position: { x: 6, y: 6 }, status: "ACTIVE" },
      { position: { x: 6, y: 7 }, status: "STONE" },
    ]
    const count = (list) =>
      openFiles({
        bounds: board.initialBounds,
        terrainStones: board.terrainStones,
        soldiers: list,
      })
    assert.deepEqual(count([]), [5, 6])
    assert.deepEqual(count(soldiers), [6])
    assert.deepEqual(
      count(soldiers.map((s) => ({ ...s, status: "STONE" }))),
      [],
    )
  })
}
if (study === "flanks") {
  test("lane switches require an adjacent lateral Advance through the midline opening", () => {
    for (const y of [5, 6]) {
      for (const [outer, inner] of [
        [3, 4],
        [8, 7],
      ]) {
        assert.equal(laneChange(1, outer, y, inner), "center")
        assert.equal(laneChange(1, inner, y, outer), "flank")
        assert.equal(laneChange(2, outer, y, inner), null)
      }
    }
    for (const [x, y, to] of [
      [3, 4, 4],
      [8, 7, 7],
      [3, 5, 3],
      [3, 5, 5],
      [4, 6, 5],
    ]) {
      assert.equal(laneChange(1, x, y, to), null)
    }
  })
}
if (process.argv.includes("--recordings")) {
  for (const row of groups[0])
    test(
      row.key + " reconstructs identically and keeps observations private",
      () => {
        const { c, replay } = verify(row)
        if (study === "wall") {
          const { crossed, through, changes } = passage(replay)
          if (row.setup.key === "gap2") {
            assert.equal(crossed.get("bottom-soldier-4").sequence, 79)
            assert.equal(crossed.has("top-soldier-1"), false)
            assert.equal(through.size, 5)
          }
          if (row.setup.key === "gap4") {
            assert.deepEqual(changes, [
              [754, 3],
              [1252, 2],
              [1393, 1],
              [1653, 0],
            ])
            assert.equal(openFiles(replay.states.at(-1).board).length, 0)
          }
          const initial = openFiles(replay.states[0].board)
          let width = initial.length
          for (const [, next] of changes) {
            assert(next < width)
            width = next
          }
          for (const { x } of crossed.values()) assert(initial.includes(x))
        }
        const mark = study === "flanks"
        const first = game(row, replay, mark)
        assert.deepEqual(first, game(row, verify(row).replay, mark))
        if (mark) {
          const lanes = first.frames.filter((frame) => frame[8] === 2)
          assert.equal(new Set(lanes.map((f) => f[7])).size, lanes.length)
          if (row.setup.key === "flanks") assert.equal(lanes.length, 0)
          if (row.setup.key === "split")
            assert.deepEqual(
              lanes.map((f) => f[0]),
              [59, 419, 657, 675, 752, 1053],
            )
        }
        assert.doesNotMatch(
          JSON.stringify(first),
          /objective|memory|awareness|private|source|unknown/i,
        )
        if (row.setup.key === "smoke") assert.deepEqual(replay, publicReplay(c))
        else
          assert.throws(
            () => parsePracticeChronicle(row.match.matchId, c),
            /Mismatched/,
          )
        assert.throws(() =>
          verify(
            matrix[(matrix.indexOf(row) + 1) % setups.length],
            Buffer.from(JSON.stringify(c)),
          ),
        )
      },
    )
  if (turns) {
    test("only the pocket permits Haven's Push and Latch's immediate reply", () => {
      const [straight, pockets] = groups[0].map((row) => verify(row).replay)
      const before = straight.states[2037].board
      const revised = pockets.states[2037].board
      // Blue 7 faces differently. Test the landing on both recorded
      // positions by toggling only the terrain, keeping facing fixed.
      assert.deepEqual(
        before.soldiers.map((s) => s.position),
        revised.soldiers.map((s) => s.position),
      )
      assert.deepEqual(
        before.soldiers
          .filter((s, i) => s.facing !== revised.soldiers[i].facing)
          .map((s) => s.id),
        ["bottom-soldier-7"],
      )
      assert.deepEqual(before.bounds, revised.bounds)
      assert.deepEqual(pocketEntries(straight), [])
      assert.deepEqual(pocketEntries(pockets), [
        { sequence: 2038, id: "bottom-soldier-5", pushed: true },
      ])
      const push = (board) => resolveMove(board, "top-soldier-7", "RIGHT")
      for (const board of [before, revised]) {
        const without = { ...board, terrainStones: revised.terrainStones }
        const withStone = {
          ...without,
          terrainStones: [...without.terrainStones, { x: 8, y: 6 }],
        }
        assert.equal(push(withStone).events[0].type, "PUSH_BLOCKED")
        assert.equal(push(without).events[0].type, "PUSH_RESOLVED")
      }
      assert.equal(straight.projection.events[2038].type, "TURN_RESOLVED")
      const first = push(revised)
      assert.equal(first.events[0].type, "PUSH_RESOLVED")
      assert.deepEqual(findBackstabPairs(first.state), [
        { attackerId: "top-soldier-7", victimId: "bottom-soldier-8" },
      ])
      const after = resolveBackstabBoundary(first.state, "cycle-end").state
      assert.deepEqual(after.soldiers, pockets.states[2041].board.soldiers)
      const reply = resolveMove(after, "bottom-soldier-2", "UP")
      assert(reply.advanced)
      assert.deepEqual(findBackstabPairs(reply.state), [
        { attackerId: "bottom-soldier-2", victimId: "top-soldier-7" },
      ])
      assert.deepEqual(
        resolveBackstabBoundary(reply.state, "cycle-end").state.soldiers,
        pockets.states[2048].board.soldiers,
      )
    })
    const breach = matrix.find((r) => r.key === "latch-scout-1-pockets")
    test(
      "Latch's safe-looking step opens the landing for a double Backstab",
      { skip: !existsSync(stemFor(breach) + ".ok") },
      () => {
        const { replay } = verify(breach)
        const initial = replay.states[1911].board
        const guard = "bottom-soldier-8"
        const choice = (d) => resolveMove(initial, guard, d)
        const advance = choice("LEFT")
        assert(advance.advanced)
        assert.deepEqual(findBackstabPairs(advance.state), [])
        assert(!choice("RIGHT").advanced && !choice("DOWN").advanced)
        assert(choice("UP").advanced)
        assert.deepEqual(findBackstabPairs(choice("UP").state), [
          { attackerId: "top-soldier-1", victimId: "bottom-soldier-3" },
        ])
        // Leave Blue 8 in place for one Cycle. Keep the four intervening
        // Advances and Blue 8's next TURN fixed. No further play is projected.
        function reply(board) {
          for (const [n, d] of [
            [1, "LEFT"],
            [2, "DOWN"],
            [3, "DOWN"],
            [6, "DOWN"],
          ]) {
            const step = resolveMove(board, "top-soldier-" + n, d)
            assert(step.advanced)
            board = step.state
            assert.deepEqual(findBackstabPairs(board), [])
          }
          board = resolveTurn(board, guard, "DOWN").state
          assert.deepEqual(findBackstabPairs(board), [])
          return resolveMove(board, "top-soldier-1", "DOWN")
        }
        const attack = reply(advance.state)
        assert(attack.advanced)
        assert.deepEqual(
          attack.state.soldiers,
          replay.states[1943].board.soldiers,
        )
        assert.deepEqual(
          findBackstabPairs(attack.state).map((p) => p.victimId),
          ["bottom-soldier-2", "bottom-soldier-7"],
        )
        assert.equal(
          reply(resolveTurn(initial, guard, "DOWN").state).events[0].type,
          "PUSH_BLOCKED",
        )
      },
    )
  }
  const wallTrade = matrix.find((r) => r.key === "scout-local-1-gap4")
  if (wallTrade)
    test(
      "Orange 7 can punish every immediate Advance at both openings",
      { skip: !existsSync(stemFor(wallTrade) + ".ok") },
      () => {
        const { replay } = verify(wallTrade)
        const attackerId = "top-soldier-7"
        // Keep the intervening moves and Orange's reply fixed. These are
        // movement probes only. No Strategy runs and no later score is inferred.
        for (const [n, victimId, options, other, dir] of [
          [1393, "bottom-soldier-3", ["RIGHT"], "top-soldier-1", "DOWN"],
          [
            1615,
            "bottom-soldier-2",
            ["RIGHT", "DOWN"],
            "bottom-soldier-7",
            "RIGHT",
          ],
        ]) {
          const board = replay.states[n - 1].board
          assert(!resolveMove(board, attackerId, "DOWN").advanced)
          const step = (b, id, d) => {
            const move = resolveMove(b, id, d)
            assert(move.advanced)
            return resolveBackstabBoundary(move.state, "cycle-end").state
          }
          assert.deepEqual(
            ["LEFT", "RIGHT", "UP", "DOWN"].filter(
              (d) => resolveMove(board, victimId, d).advanced,
            ),
            options,
          )
          for (const d of options) {
            const next = step(step(board, victimId, d), other, dir)
            if (d === "RIGHT") {
              const seq = n === 1393 ? 1405 : 1626
              assert.deepEqual(next.soldiers, replay.states[seq].board.soldiers)
            }
            const reply = resolveMove(next, attackerId, "DOWN")
            assert(reply.advanced)
            assert.deepEqual(findBackstabPairs(reply.state), [
              { attackerId, victimId },
            ])
          }
        }
      },
    )
  // Hold the reconstructed position fixed and substitute only the original
  // posts for a single Action. Neither probe runs an alternative Match.
  if (study === "flanks")
    for (const [key, n, target] of [
      ["pincer-haven-2-split", 275, "top-soldier-4"],
      ["pincer-haven-1-deep", 2597, "top-soldier-8"],
    ]) {
      const row = matrix.find((r) => r.key === key)
      test(
        key + " opens a Push landing at #" + n,
        { skip: !existsSync(stemFor(row) + ".ok") },
        () => {
          const { replay } = verify(row)
          const board = replay.states[n - 1].board
          const event = replay.projection.events[n]
          assert.equal(event.type, "PUSH_RESOLVED")
          assert.equal(event.payload.soldierId, "bottom-soldier-3")
          assert.equal(event.payload.targetSoldierId, target)
          const terrainStones = setups.find(
            (s) => s.key === "flanks",
          ).terrainStones
          for (const p of terrainStones) {
            assert(isWithinBounds(p, board.bounds))
            assert(
              !board.soldiers.some(
                (s) => s.position?.x === p.x && s.position.y === p.y,
              ),
            )
          }
          const push = (terrain) =>
            resolveMove(
              { ...board, terrainStones: terrain },
              event.payload.soldierId,
              "RIGHT",
            )
          const actual = push(board.terrainStones)
          assert(actual.advanced)
          assert.equal(actual.events[0].payload.targetSoldierId, target)
          assert.equal(push(terrainStones).events[0].type, "PUSH_BLOCKED")
        },
      )
    }
  const chase = matrix.find((r) => r.key === "pincer-haven-1-center")
  if (chase)
    test(
      "Pincer's last Soldier could reach the next ring in the five remaining Cycles",
      { skip: !existsSync(".strategy-lab/passages/" + chase.key + ".ok") },
      () => {
        const { c, replay } = verify(chase)
        const actor = "bottom-soldier-7"
        const choices = c.events
          .slice(1738, 1771)
          .filter((e) => e.type === "ACTION_EMITTED")
        assert.equal(choices.length, 5)
        for (const e of choices) {
          assert.equal(e.context.soldierId, actor)
          assert.equal(e.payload.action.type, "TURN")
        }
        assert.equal(c.events[1771].type, "CONTRACTION_RESOLVED")
        assert.equal(c.events[1773].payload.soldierId, actor)
        assert.equal(c.events[1773].payload.reason, "BOARD_CONTRACTION")
        let board = replay.states[1737].board
        assert.equal(
          resolveMove(board, actor, "LEFT").events[0].payload.reason,
          "IMMEDIATE_REVERSAL",
        )
        // Check only geometry and Backstabs. No new Strategy call or Match.
        for (const direction of ["DOWN", "DOWN", "DOWN", "DOWN", "LEFT"]) {
          const step = resolveMove(board, actor, direction)
          assert(step.advanced)
          board = step.state
          assert.deepEqual(findBackstabPairs(board), [])
        }
        const end = board.soldiers.find((s) => s.id === actor)
        assert.deepEqual(end.position, { x: 9, y: 6 })
        assert(isWithinBounds(end.position, replay.states[1771].board.bounds))
      },
    )
  // Counterfactual for the report. No guest call, follow-on Cycle or payoff.
  const pin = matrix.find((r) => r.key === "local-haven-0-gates")
  if (pin)
    test(
      "Local can Advance only by pushing Blue 4 at #1138",
      { skip: !existsSync(".strategy-lab/arenas/" + pin.key + ".ok") },
      () => {
        const { replay } = verify(pin)
        const board = replay.states[1137].board
        const tryMove = (dir) => resolveMove(board, "bottom-soldier-1", dir)
        const up = tryMove("UP")
        assert(up.advanced)
        assert.equal(up.events[0].payload.targetSoldierId, "bottom-soldier-4")
        for (const dir of ["LEFT", "RIGHT", "DOWN"])
          assert(!tryMove(dir).advanced)
        const loss = replay.projection.events[1250]
        assert.equal(loss.payload.reason, "NO_ADVANCE")
        assert.equal(loss.payload.soldierId, "bottom-soldier-1")
      },
    )
  for (const key of ["smoke", "standard-cross"]) {
    const file = ".strategy-lab/counterplay/E-scout-local-" + key + "-0.gz"
    test(
      "original " + key + " public replay",
      { skip: !existsSync(file) },
      () => {
        const raw = gunzipSync(readFileSync(file))
        assert.equal(
          digest(raw),
          original.attempts.find(
            (a) => a[0] === "E-scout-local-" + key + "-0",
          )[5],
        )
        const c = JSON.parse(raw)
        const r = publicReplay(c)
        assert.deepEqual(r.states.at(-1).board, c.snapshots.at(-1).board)
        assert.equal(r.metadata.arenaVariantId, "arena:" + key + ":v1")
      },
    )
  }
}
