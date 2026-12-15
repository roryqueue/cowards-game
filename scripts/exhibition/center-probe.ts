// Local TypeScript submission template. Compiled only in the practice sandbox.
// Signal 15 is reserved for this controller in the delayed composite.
const contestCenter = true

function core(x: number, y: number) {
  return x >= 5 && x <= 6 && y >= 5 && y <= 6
}

export default {
  selectActivations(input) {
    const { soldiers, bounds } = input.board
    const dirs = ["UP", "RIGHT", "DOWN", "LEFT"]
    const dx = [0, 1, 0, -1]
    const dy = [-1, 0, 1, 0]
    const at = (x, y) =>
      soldiers.find(
        (s) => s.position && s.position.x === x && s.position.y === y,
      )
    const inside = (x, y) =>
      x >= bounds.minX &&
      y >= bounds.minY &&
      x <= bounds.maxX &&
      y <= bounds.maxY
    const goals = []
    for (let x = 4; x <= 7; x++) {
      for (let y = 4; y <= 7; y++) {
        if (inside(x, y) && !at(x, y))
          goals.push({ x, y, weight: core(x, y) ? 160 : 28 })
      }
    }
    const orders = []
    const choices = []
    if (contestCenter) {
      for (const e of input.enemySoldiers) {
        if (e.status !== "ACTIVE" || !core(e.position.x, e.position.y)) continue
        const d = dirs.indexOf(e.facing)
        const rear = goals.find(
          (g) => g.x === e.position.x - dx[d] && g.y === e.position.y - dy[d],
        )
        if (rear) rear.weight += 180
      }
    }
    for (const s of input.mySoldiers) {
      if (s.status !== "ACTIVE") continue
      const { x, y } = s.position
      if (core(x, y)) {
        // Leave a central Soldier alone unless it can replace a defender.
        if (contestCenter)
          for (let d = 0; d < 4; d++) {
            const u = x + dx[d],
              v = y + dy[d]
            const enemy = at(u, v)
            if (
              core(u, v) &&
              enemy &&
              enemy.status === "ACTIVE" &&
              enemy.ownerPlayerId !== s.ownerPlayerId &&
              dirs.indexOf(enemy.facing) % 2 !== d % 2 &&
              s.lastSuccessfulMoveDirection !== dirs[(d + 2) % 4] &&
              !at(u + dx[d], v + dy[d])
            )
              choices.push({ id: s.id, x: u, y: v, score: 400 })
          }
        continue
      }
      const edge = Math.min(x, y, 11 - x, 11 - y) === bounds.minX
      for (const g of goals) {
        const dist = Math.abs(g.x - x) + Math.abs(g.y - y)
        if (dist > 12 || (!edge && g.weight === 28)) continue
        const score =
          g.weight -
          7 * dist +
          (x === g.x ? 4 : 0) +
          (g.x === 6 ? 1 : 0) +
          (edge ? input.roundNumber * 5 : 0)
        choices.push({ id: s.id, x: g.x, y: g.y, score })
      }
    }
    choices.sort((a, b) => b.score - a.score)
    for (const c of choices) {
      if (orders.length >= input.activationCount) break
      if (
        orders.some(
          (o) =>
            o.soldierId === c.id ||
            (o.objective.targetX === c.x && o.objective.targetY === c.y),
        )
      )
        continue
      orders.push({
        soldierId: c.id,
        objective: { targetX: c.x, targetY: c.y, signal: 15 },
      })
    }
    return { activationOrders: orders, strategyMemory: null }
  },

  soldierBrain(input) {
    const { x, y } = input.self.position
    const { targetX: tx, targetY: ty } = input.objective
    const dirs = ["UP", "RIGHT", "DOWN", "LEFT"]
    const dx = [0, 1, 0, -1],
      dy = [-1, 0, 1, 0]
    const cell = (u, v) => input.awarenessGrid.cells[12 + 5 * (v - y) + (u - x)]
    const state = (u, v) => cell(u, v).contents
    const rearHit = (u, v) => {
      if (!contestCenter) return false
      for (let d = 0; d < 4; d++) {
        const a = u + dx[d],
          b = v + dy[d]
        if (
          core(a, b) &&
          state(a, b) === "ENEMY_ACTIVE" &&
          cell(a, b).facing === dirs[d]
        )
          return true
      }
      return false
    }
    const history =
      input.cycleIndex && Array.isArray(input.soldierMemory)
        ? input.soldierMemory
        : []
    const action = (type, d) => ({
      action: { type, direction: dirs[d] },
      soldierMemory: [...history, 12 * y + x],
    })
    let best = -1000,
      face = 0
    for (let d = 0; d < 4; d++) {
      const a = x - dx[d],
        b = y - dy[d]
      const s = state(a, b)
      const guard = s === "ENEMY_ACTIVE" ? -100 : s === "EMPTY" ? 0 : 30
      const value =
        guard +
        (core(a, b) ? 10 : 0) +
        (core(x, y) ? 0 : (a - 5.5) ** 2 + (b - 5.5) ** 2)
      if (value > best) {
        best = value
        face = d
      }
    }
    let move = -1
    best = -1000
    for (let d = 0; d < 4; d++) {
      if (input.self.lastSuccessfulMoveDirection === dirs[(d + 2) % 4]) continue
      const a = x + dx[d],
        b = y + dy[d],
        next = cell(a, b)
      const pushing =
        contestCenter &&
        core(a, b) &&
        next.contents === "ENEMY_ACTIVE" &&
        dirs.indexOf(next.facing) % 2 !== d % 2 &&
        ["EMPTY", "WALL"].includes(state(a + dx[d], b + dy[d]))
      if (!pushing && next.contents !== "EMPTY") continue
      const strike = rearHit(a, b)
      if (
        !pushing &&
        input.hasAdvancedThisActivation &&
        (core(x, y) || (x === tx && y === ty) || rearHit(x, y))
      )
        continue
      const dist = Math.abs(tx - a) + Math.abs(ty - b)
      const score =
        (pushing ? 300 : 0) +
        (strike ? 200 : 0) +
        (core(a, b) ? 80 : 0) -
        dist * 9 -
        (history.includes(b * 12 + a) ? 45 : 0) +
        (a === tx ? 2 : 0) +
        (d % 2 === 0 ? 1 : 0)
      if (score > best) {
        best = score
        move = d
      }
    }
    if (move === -1 || (input.hasAdvancedThisActivation && best < -90))
      return action("TURN", face)
    return action("MOVE", move)
  },
}
