import assert from "node:assert/strict"
import test from "node:test"
import { CANONICAL_ARENA_CATALOG_V1_37 as official } from "@cowards/spec"
import { admitPractice } from "../../../apps/runtime-service/src/local.ts"
import { createCandidateInitialGameStateV119 as create } from "../../../.strategy-lab/arenas/snapshot/packages/engine/src/kernel/create-initial-state.ts"
import { validateCanonicalArena } from "../../../.strategy-lab/arenas/snapshot/packages/spec/src/semantic-integrity.ts"
import { groups, matrix, setups } from "./design.mjs"
import { checkOpening } from "./verify.mjs"

test("matched conditions, identities and geometry", () => {
  assert.equal(groups.length, 24)
  assert.equal(new Set(matrix.map((r) => r.match.matchId)).size, 96)
  assert.equal(new Set(setups.map((s) => s.hash)).size, 4)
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
  for (const row of groups[0].slice(1)) {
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
