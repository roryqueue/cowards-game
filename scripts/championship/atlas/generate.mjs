import assert from "node:assert/strict"
import { createHash, randomBytes } from "node:crypto"
import {
  layout,
  turn,
  shape,
  released,
  screen,
  checkUnique,
} from "./geometry.mjs"
import practice from "./practice.json" with { type: "json" }

const problems = [
  ["pass", "split", "Compete for a central passage with separated groups"],
  ["open", "arc", "Choose between open lateral space and a direct race"],
  ["shelter", "echelon", "Dislodge a protected line before the ring closes"],
  ["trap", "arc", "Enter the center without losing an exit"],
  ["flanks", "forward", "Answer immediate pressure on the outside lanes"],
  ["tide", "split", "Cross by the edges before contraction removes the bypass"],
  ["crowd", "compact", "Unpack a congested group without blocking its rear"],
  ["divide", "echelon", "Coordinate attacks on opposite sides of a spine"],
  ["open", "forward", "Rescue exposed scouts on a broad front"],
  ["pass", "arc", "Approach a choke point in waves"],
  ["trap", "split", "Reunite separated groups around a trapped center"],
  ["flanks", "compact", "Protect the outer files from a compact base"],
]
function draw(seed, index, attempt, asymmetric) {
  let counter = 0
  const pick = (n) =>
    createHash("sha256")
      .update(JSON.stringify([seed, index, attempt, counter++]))
      .digest()
      .readUInt32BE() % n
  const [terrain, formation] = problems[index % problems.length]
  const half = []
  const add = (x, y) => half.push({ x, y })
  const row = (xs, y) => xs.forEach((x) => add(x, y))
  switch (terrain) {
    case "pass":
      row([0, 1, 2, 9, 10, 11], 5)
      add(pick(2) ? 3 : 8, 5)
      break
    case "divide":
      for (let y = 2; y <= 4; y++) add(5, y)
      add(3, 5)
      break
    case "tide":
      row([1, 2, 3, 4, 7, 8, 9, 10], 5)
      break
    case "trap":
      row([4, 7], 5)
      add(4 + 3 * pick(2), 4)
      add(3 + 5 * pick(2), 3)
      break
    case "flanks":
      row([3, 8], 4)
      add(1 + 9 * pick(2), 3)
      break
    case "shelter":
      row([1, 2, 3, 7, 8, 9], 3 + pick(2))
      break
    case "crowd":
      row([2, 4, 7, 9], 4)
      break
    case "open":
      add(1 + pick(10), 2 + pick(3))
      break
  }
  const extras = 1 + pick(terrain === "open" ? 2 : 3)
  for (let i = 0; i < extras; i++) add(pick(12), 1 + pick(4))
  const stones = [...half, ...half.map(turn)]
  const flank = pick(2)
  function group(style) {
    const cols = {
      split: [0, 1, 2, 3, 8, 9, 10, 11],
      arc: [1, 2, 3, 5, 6, 8, 9, 10],
      compact: [4, 5, 6, 7, 4, 5, 6, 7],
      forward: [0, 1, 2, 4, 7, 9, 10, 11],
      echelon: [2, 3, 4, 5, 6, 7, 8, 9],
    }[style]
    const depth = style === "compact" ? 1 : pick(2)
    return cols.map((x, i) => {
      let y = depth
      if (style === "split") y += pick(2)
      if (style === "arc") y += Math.min(i, 7 - i, 2)
      if (style === "compact") y += i < 4 ? 0 : 1
      if (style === "forward")
        y = [1, 6].includes(i)
          ? terrain === "tide" || terrain === "pass"
            ? 4
            : 5
          : pick(2)
      if (style === "echelon") y += Math.floor(i / 3)
      return { x: flank ? 11 - x : x, y }
    })
  }
  const top = group(formation)
  const bottom = (
    asymmetric ? group(formation === "forward" ? "split" : "forward") : top
  ).map(turn)
  const order = (a, b) => a.x - b.x || a.y - b.y
  return layout({
    name: "Field " + (index + 1),
    terrain,
    formation: asymmetric ? formation + "-mixed" : formation,
    atlasStarts: [...bottom.sort(order), ...top.sort(order)],
    terrainStones: stones,
  })
}
export function generate(seed = randomBytes(32).toString("hex")) {
  assert(/^[0-9a-f]{64}$/.test(seed))
  const seen = released(),
    excluded = {},
    slots = []
  for (const b of practice) seen.add(shape(b.terrainStones))
  for (let i = 0; i < 43; i++) {
    const partition =
      i < 35 ? "championship" : i < 39 ? "research" : "rehearsal"
    const asymmetric = i < 12 ? [2, 5, 8].includes(i) : i % 4 === 0
    const options = []
    for (let attempt = 0; attempt < 64; attempt++) {
      let b
      try {
        b = draw(seed, i, attempt, asymmetric)
      } catch (e) {
        if (!e.message.startsWith("Invalid Atlas")) throw e
        excluded.collision = (excluded.collision ?? 0) + 1
        continue
      }
      const key = shape(b.terrainStones)
      try {
        assert(!seen.has(key), "duplicate")
        const info = screen(b)
        assert(info.symmetric !== asymmetric, "symmetry")
      } catch (e) {
        if (e.code !== "ERR_ASSERTION") throw e
        excluded[e.message] = (excluded[e.message] ?? 0) + 1
        continue
      }
      if (options.length < 3) {
        options.push(b)
        seen.add(key)
      } else excluded.surplus = (excluded.surplus ?? 0) + 1
    }
    assert(options.length, "No eligible draw in " + i)
    slots.push({ partition, reason: problems[i % 12][2], options, edits: [] })
  }
  const pool = { seed, excluded, slots }
  // Shuffle within the two season-length constraints and across Cup slots.
  for (const group of [
    [0, 9],
    [1, 4],
    [3, 6, 7],
    [2, 5],
    [8],
    [10, 11],
    Array.from({ length: 23 }, (_, i) => i + 12),
  ]) {
    const shuffled = group
      .map((i) => slots[i])
      .sort((a, b) =>
        createHash("sha256")
          .update(seed + a.options[0].id)
          .digest("hex")
          .localeCompare(
            createHash("sha256")
              .update(seed + b.options[0].id)
              .digest("hex"),
          ),
      )
    group.forEach((index, k) => (slots[index] = shuffled[k]))
  }
  validate(pool)
  return pool
}
export const current = (s) => s.edits.at(-1)?.board ?? s.options[0]
export function validate(pool) {
  const boards = pool.slots.map(current)
  assert.equal(boards.length, 43)
  checkUnique([...practice, ...boards])
  pool.slots.forEach((slot, i) => {
    assert.equal(
      slot.partition,
      i < 35 ? "championship" : i < 39 ? "research" : "rehearsal",
    )
  })
  const info = boards.map(screen)
  for (const n of [10, 12]) {
    const season = boards.slice(0, n)
    assert.equal(
      info.slice(0, n).filter((x) => x.symmetric).length,
      n - 3,
      "Symmetry quota",
    )
    assert(new Set(season.map((b) => b.terrain)).size >= 8, "Problem coverage")
    assert(
      new Set(season.map((b) => b.formation.split("-")[0])).size >= 4,
      "Formation coverage",
    )
    for (const half of [season.slice(0, n / 2), season.slice(n / 2)]) {
      const density = half.map((b) => b.terrainStones.length)
      assert(
        Math.min(...density) <= 8 && Math.max(...density) >= 14,
        "Mix light and dense terrain",
      )
    }
  }
  assert(
    boards[0].terrainStones.length >= 6 &&
      boards[0].atlasStarts.some((p) => p.y > 0 && p.y < 11),
    "Change the opener",
  )
  return info
}

// A separate draw domain for a complete two-day rehearsal with a Cup.
// Exclude private pool shapes locally. No selected board or seed is copied.
export function disposableBoards(
  count,
  exclusions = [],
  seed = randomBytes(32).toString("hex"),
) {
  const seen = released()
  for (const b of [...practice, ...exclusions]) seen.add(shape(b.terrainStones))
  return Array.from({ length: count }, (_, i) => {
    for (let attempt = 0; attempt < 64; attempt++) {
      try {
        const b = draw("demo-" + seed, 48 + i, attempt, i % 4 === 1)
        const key = shape(b.terrainStones)
        if (seen.has(key)) continue
        screen(b)
        seen.add(key)
        return { ...b, name: "Trial " + (i + 1) }
      } catch (e) {
        if (
          e.code !== "ERR_ASSERTION" &&
          !e.message.startsWith("Invalid Atlas")
        )
          throw e
      }
    }
    throw Error("No eligible disposable board")
  })
}
