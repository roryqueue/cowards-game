// Appended to a private copy of the frozen defender, bound as "original".
// The only Action override is a facing choice on an existing TURN.
const early = false
export default {
  selectActivations(input) {
    return original.selectActivations(input)
  },
  soldierBrain(input) {
    const previous = input.cycleIndex ? input.soldierMemory : null
    const decision = original.soldierBrain({
      ...input,
      soldierMemory: previous ? previous.inner : null,
    })
    const { x, y } = input.self.position
    const cells = input.awarenessGrid.cells
    const directions = ["UP", "RIGHT", "DOWN", "LEFT"]
    const steps = [-5, 1, 5, -1]
    const middle = (u, v) => (u === 5 || u === 6) && (v === 5 || v === 6)
    const central = (c) => middle(c.absoluteX, c.absoluteY)
    // A legal MOVE between central squares onto a perpendicular enemy
    // with a free landing is an outward Push. Remember the return lane
    // only until this Soldier moves again or the Activation ends.
    let lane = previous ? previous.lane : -1
    let action = decision.action
    if (action.type === "MOVE") {
      lane = -1
      if (middle(x, y)) {
        const d = directions.indexOf(action.direction)
        const target = cells[12 + steps[d]]
        const landing = cells[12 + 2 * steps[d]]
        if (
          central(target) &&
          target.contents === "ENEMY_ACTIVE" &&
          directions.indexOf(target.facing) % 2 !== d % 2 &&
          input.self.lastSuccessfulMoveDirection !== directions[(d + 2) % 4] &&
          (landing.contents === "EMPTY" || landing.contents === "WALL")
        )
          lane = (d + 2) % 4
      }
    }
    if (
      action.type === "TURN" &&
      input.hasAdvancedThisActivation &&
      middle(x, y)
    ) {
      let best = Infinity
      for (let d = 0; d < 4; d++) {
        if (!early && d !== lane) continue
        const front = cells[12 + steps[d]],
          rear = cells[12 - steps[d]]
        if (
          !central(front) ||
          !["EMPTY", "ENEMY_ACTIVE"].includes(front.contents)
        )
          continue
        if (!["EMPTY", "WALL"].includes(rear.contents)) continue
        let distance = 10
        for (const c of cells)
          if (c.contents === "ENEMY_ACTIVE")
            distance = Math.min(
              distance,
              Math.abs(c.dx - front.dx) + Math.abs(c.dy - front.dy),
            )
        if (distance < best) {
          best = distance
          action = { type: "TURN", direction: directions[d] }
        }
      }
    }
    return { action, soldierMemory: { inner: decision.soldierMemory, lane } }
  },
}
