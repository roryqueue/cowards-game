// No objective required. The same source can play either order format.
export const peekSource = `export default {
  selectActivations(input) {
    const active = input.mySoldiers.filter(s => s.status === "ACTIVE")
    const scout = active.find(s => s.position.x === 3) ?? active[0]
    return {
      activationOrders: scout ? [{ soldierId: scout.id }] : [],
      strategyMemory: null
    }
  },
  soldierBrain(input) {
    const cells = input.awarenessGrid.cells
    const north = input.self.id.startsWith("bottom-")
    const forward = north ? "UP" : "DOWN"
    const ahead = north ? 7 : 17
    const beyond = north ? 2 : 22
    // A sideways Push might fail. Spend a Cycle looking around cover.
    const blind = cells[beyond].contents === "UNKNOWN"
    const step = cells[13].contents === "EMPTY" ? "RIGHT" :
      cells[11].contents === "EMPTY" ? "LEFT" : null
    const peek = blind && step && input.self.lastSuccessfulMoveDirection !==
      (step === "RIGHT" ? "LEFT" : "RIGHT")
    const wall = cells[ahead].contents === "WALL"
    const action = peek ? { type: "MOVE", direction: step } :
      { type: wall ? "TURN" : "MOVE", direction: forward }
    return { action, soldierMemory: null }
  }
}`
