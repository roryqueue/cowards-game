export const fields = [
  ["mySoldiers", "Your Soldiers at selection. Check status before choosing."],
  [
    "startingSide",
    "Fixed in your program’s frame. In player coordinates this is always bottom. Use UP to move forward from the opening row.",
  ],
  ["enemySoldiers", "Enemy Soldiers at selection. Check facing and position."],
  [
    "objective",
    "Optional advice for this Activation. Structured orders use targetX, targetY and signal (0–15). Check for omission first.",
  ],
  [
    "activationCount",
    "Round quota (1, 2, 3 or 4). Activate that many distinct ACTIVE Soldiers or all of them if fewer remain. The engine fills gaps in Soldier number order with no objective.",
  ],
  [
    "board.bounds",
    "Current edges at selection. Check minX, maxX, minY and maxY.",
  ],
  [
    "activeSoldiers",
    "Author v1 · ACTIVE friendly count, including pinned Soldiers.",
  ],
  ["activeEnemies", "Author v1 · ACTIVE enemy count at Round start."],
  ["requiredActivations", "Author v1 · Friendly slots this Round."],
  [
    "activationSchedule",
    "Author v1 · Opening team and slot order. Later Cycles skip closed slots.",
  ],
  ["boardBounds", "Author v1 · Inclusive board edges for this Soldier."],
  ["phaseNumber", "Phase from 1. Available to Soldiers with Author v1."],
  ["roundNumber", "Round 1–4. Available to Soldiers with Author v1."],
  ["cyclesRemaining", "Author v1 · Includes this Cycle."],
  ["contractsAfterRound", "Author v1 · True in Round 4."],
  [
    "lastAction",
    "Author v1 · Previous action and immediate result, initially null.",
  ],
  [
    "activationMemory",
    "Author v1 · Private until slot closure. Omit on return to retain.",
  ],
  ["self.facing", "Current Soldier’s direction in the brain."],
  [
    "awarenessGrid.cells",
    "Fresh 5×5 view each Cycle. A cell with UNKNOWN contents may be occupied.",
  ],
  [
    "self.lastSuccessfulMoveDirection",
    "Last successful MOVE. Returning earns no credit. Being pushed clears this direction.",
  ],
] as const
export function suggestions(language: string) {
  return fields.map(([field, help]) => {
    const expression =
      language === "python"
        ? "input" +
          field
            .split(".")
            .map((k) => '["' + k + '"]')
            .join("")
        : language === "typescript"
          ? "input." + field
          : JSON.stringify(field.split(".").at(-1))
    return { expression, help }
  })
}

export function changedLines(before: string, after: string) {
  const a = before.split("\n"),
    b = after.split("\n")
  let start = 0,
    end = 0
  while (start < a.length && a[start] === b[start]) start++
  while (
    end < Math.min(a.length, b.length) - start &&
    a[a.length - end - 1] === b[b.length - end - 1]
  )
    end++
  return {
    start,
    removed: a.slice(start, a.length - end),
    added: b.slice(start, b.length - end),
  }
}

// A learning sequence, not a difficulty ranking. Each goal can be checked in
// the series condition rows or by opening a matching public Chronicle.
export const challenges = [
  [
    "cautious",
    "Movement",
    "Cautious turns its own Soldiers to STONE. Finish a Match without losing a Soldier to no Advance.",
  ],
  [
    "reckless",
    "Resist Pushes",
    "Reckless walks straight ahead. Keep every Soldier on the board against a Push in one Match. Check the falls in replay.",
  ],
  [
    "centerline-bully",
    "Survive contraction",
    "Centerline Bully contests the middle. Reach the first contraction with at least two Soldiers still ACTIVE after it.",
  ],
  [
    "corner-lurker",
    "Flank",
    "Corner Lurker defends near corners. Get behind one defender for a Backstab. Step back before impact. Check the victim’s pose in Arcade or the arrow in Classic.",
  ],
  [
    "backstab-hunter",
    "Protect your facing",
    "Backstab Hunter looks for exposed backs. Finish one Match without suffering a Backstab.",
  ],
  [
    "",
    "Adapt",
    "Face all five styles. Win at least once from the top and once from the bottom with the same revision.",
  ],
] as const
