// Latch · Structured orders and Stone cover. Paste this file into the Workshop.
// A guard stops one step short of the crossing. A second Soldier can then
// attack an intruder from the side without opening the guard's square.
const axes = { UP: [0, -1], DOWN: [0, 1], RIGHT: [1, 0], LEFT: [-1, 0] }
const steps = Object.entries(axes)
const dist = (x, y) => Math.abs(x) + Math.abs(y)
const ring = (x, y, m) => Math.min(x - m, y - m, 11 - m - x, 11 - m - y)
const behind = (cell, x, y) => {
  const [i, j] = axes[cell.facing]
  return cell.x - i === x && cell.y - j === y
}

// Score the same four moves twice, at selection and from fresh local sight.
// Occupied squares with team 0 include stones and unknown landing cells.
function choose(me, cells, order, advanced, urgent) {
  const { x, y } = me.position
  const { targetX, targetY, signal } = order
  const inset = signal >> 1
  const at = (u, v) => cells.find((c) => c.x === u && c.y === v)
  const foes = cells.filter((c) => c.team === -1)
  const allies = cells.filter((c) => c.team === 1)
  const [a, b] = axes[me.lastSuccessfulMoveDirection] || [0, 0]
  const position = (u, v) => {
    const depth = ring(u, v, inset)
    const edge = depth === 0 ? (signal & 1 ? 280 : 90) : 0
    return 6 * depth - 14 * dist(u - targetX, v - targetY) - edge
  }
  let guard = -Infinity,
    face = me.facing,
    gain = -Infinity,
    move
  for (const [dir, [i, j]] of steps) {
    const u = x + i,
      v = y + j
    const front = at(u, v),
      back = at(x - i, y - j)
    if (back?.team !== -1) {
      const covered = back || ring(x - i, y - j, inset) < 0
      const exposed = foes.some((e) => dist(e.x - x + i, e.y - y + j) === 1)
      const score =
        (front?.team === -1 ? 40 : 0) +
        (covered ? 9 : exposed ? -180 : 0) +
        Number(dir === me.facing)
      if (score > guard) {
        guard = score
        face = dir
      }
    }
    if (i * a + j * b < 0 || ring(u, v, inset) < 0) continue
    let score = position(u, v) - position(x, y)
    if (front) {
      if (front.team !== -1 || at(u + i, v + j)) continue
      const [p, q] = axes[front.facing]
      if (p * i + q * j) continue
      const landing = ring(u + i, v + j, inset)
      score += landing < 0 ? 720 : landing === 0 ? 200 : 114
      if (landing >= 0) {
        if (at(u + i - p, v + j - q)?.team === 1) score += 420
        if (allies.some((t) => behind(t, u + i, v + j))) score -= 520
      }
    }
    // A foe who survives and can enter our old square gets our back.
    for (const e of foes) {
      if (e === front) continue
      if (behind(e, u, v)) {
        score += 480
        continue
      }
      if (dist(e.x - x, e.y - y) === 1) score -= 325
      const dx = e.x - u,
        dy = e.y - v
      if (dist(dx, dy) === 1) {
        if (dx === i && dy === j) score += 16
        else if (!at(u - dx, v - dy)) score -= 85
      }
    }
    if (allies.some((t) => behind(t, u, v))) score += 11
    if (score > gain) {
      gain = score
      move = dir
    }
  }
  const wait = guard - (advanced ? 0 : urgent ? 2000 : 55)
  const action =
    move && gain > wait
      ? { type: "MOVE", direction: move }
      : { type: "TURN", direction: face }
  return { gain, action }
}

export default {
  selectActivations(input) {
    const m = input.board.bounds.minX
    const signal = 2 * m + Number(input.roundNumber === 4)
    const cells = input.board.terrainStones.map((p) => ({ ...p, team: 0 }))
    for (const [team, units] of [
      [1, input.mySoldiers],
      [-1, input.enemySoldiers],
    ]) {
      for (const s of units)
        if (s.position)
          cells.push({
            ...s.position,
            team: s.status === "ACTIVE" ? team : 0,
            facing: s.facing,
          })
    }
    const lanes = []
    for (let x = m; x <= 11 - m; x++) {
      if (!cells.some((c) => !c.team && c.x === x && (c.y === 5 || c.y === 6)))
        lanes.push(x)
    }
    const bids = []
    for (const me of input.mySoldiers) {
      if (me.status !== "ACTIVE") continue
      const { x, y } = me.position
      const nearby = cells.filter(
        (c) =>
          (c.x !== x || c.y !== y) &&
          Math.abs(c.x - x) <= 2 &&
          Math.abs(c.y - y) <= 2,
      )
      const post = Math.min(7, 11 - m)
      const targetY = y >= 6 ? post : 11 - post
      // After a seal, stay inside the next ring instead of pursuing a dead lane.
      for (const targetX of lanes.length ? lanes : [5, 6]) {
        const objective = { targetX, targetY, signal }
        const { gain, action } = choose(me, nearby, objective, false, false)
        if (gain <= 0 || action.type !== "MOVE") continue
        const busy = cells.some((c) => c.x === targetX && c.y === targetY)
        const rank = gain - 5 * dist(x - targetX, y - targetY) - (busy ? 28 : 0)
        bids.push({ rank, soldierId: me.id, objective })
      }
    }
    const activationOrders = []
    const claimed = new Set()
    while (activationOrders.length < input.activationCount) {
      let best,
        score = -Infinity
      for (const bid of bids) {
        if (activationOrders.some((o) => o.soldierId === bid.soldierId))
          continue
        const value = bid.rank - (claimed.has(bid.objective.targetX) ? 62 : 0)
        if (value > score) {
          score = value
          best = bid
        }
      }
      if (!best) break
      claimed.add(best.objective.targetX)
      activationOrders.push({
        soldierId: best.soldierId,
        objective: best.objective,
      })
    }
    return { activationOrders, strategyMemory: {} }
  },
  soldierBrain(input) {
    const cells = []
    for (const c of input.awarenessGrid.cells) {
      if ((!c.dx && !c.dy) || c.contents === "EMPTY" || c.contents === "WALL")
        continue
      const team =
        c.contents === "ENEMY_ACTIVE"
          ? -1
          : c.contents === "FRIENDLY_ACTIVE"
            ? 1
            : 0
      cells.push({ x: c.absoluteX, y: c.absoluteY, team, facing: c.facing })
    }
    const { action } = choose(
      input.self,
      cells,
      input.objective,
      input.hasAdvancedThisActivation,
      input.cycleIndex + 1 === input.maxCycles,
    )
    return { action, soldierMemory: {} }
  },
}
