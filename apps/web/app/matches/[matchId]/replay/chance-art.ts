import type { Mark } from "./last-chance.js"

// The same 24-pixel cel is used by Pixi and baked into portable viewers.
// Only the costume moves. Counters stay attached to the square.
type Ink = [number, number, number, number, string]
const ink = "#110e27",
  gold = "#ffe180",
  ice = "#62eaff"
export const digits = [
  [7, 5, 5, 5, 7],
  [2, 6, 2, 2, 7],
  [7, 1, 7, 4, 7],
  [7, 1, 7, 1, 7],
  [5, 5, 7, 1, 1],
  [7, 4, 7, 1, 7],
  [7, 4, 7, 5, 7],
  [7, 1, 2, 2, 2],
  [7, 5, 7, 5, 7],
  [7, 5, 7, 1, 7],
]
function cel(mark: Mark, t: number) {
  const pixels: Ink[] = []
  function rect(x: number, y: number, w: number, h: number, color: string) {
    pixels.push([x, y, w, h, color])
  }
  const escape = mark === "escape"
  const expired = mark === "expired"
  const anxious = mark === 1 || mark === 3
  const tremble = expired ? t < 5 : anxious && t > 0 && t < (mark === 3 ? 4 : 9)
  const dx = tremble ? (t % 2 ? 1 : -1) : 0
  const dy =
    escape && t > 0 && t < 12
      ? -Math.round(3 * Math.sin((t * Math.PI) / 12))
      : expired && t < 5
        ? [0, 1, -1, -2, -1][t]!
        : 0
  // A double take, then an abrupt stop as the boots set.
  const rows = expired ? Math.min(16, Math.max(0, (t - 3) * 3)) : 0
  if (mark === "advanced" || escape) {
    const c = escape && t < 9 ? "#fff5ba" : "#72efbd"
    for (const [size, color] of [
      [4, ink],
      [2, c],
    ] as const)
      for (const [x, y] of [
        [1, 3],
        [2, 4],
        [3, 3],
        [4, 2],
        [5, 1],
      ] as const)
        rect(x + 1 - size / 2, y + 1 - size / 2, size, size, color)
  } else if (!expired || t < 5) {
    const number = String(expired ? 0 : mark)
    const urgent = expired || mark === 1 || mark === 0
    const width = number.length * 4 + 1
    rect(0, 0, width + 2, 9, ink)
    rect(1, 1, width, 7, urgent ? "#ff7457" : gold)
    for (let i = 0; i < number.length; i++)
      digits[Number(number[i])]!.forEach((row, y) => {
        for (let x = 0; x < 3; x++)
          if (row & (4 >> x)) rect(2 + i * 4 + x, 2 + y, 1, 1, ink)
      })
  }
  // One bead grows, flies free on an escape, or turns to gravel and drops.
  if ((typeof mark === "number" && mark <= 5) || escape || expired) {
    const small = typeof mark === "number" && mark > 3
    const stone = expired && t >= 7
    const x = 20
    const y =
      (escape ? 6 - Math.min(t, 3) : 4) +
      (stone ? [0, 1, 5, 11, 15, 16][t - 7]! : 0) +
      (tremble && t % 2 ? 1 : 0)
    if (escape && t >= 6) {
      if (t < 11) {
        const r = t < 9 ? 2 : 1
        rect(21, 0, r, 6, "#fcfff5")
        rect(19, 2, 5, r, ice)
      }
    } else if (expired && t >= 11) {
      if (t === 11) {
        rect(18, 18, 2, 2, "#d5d1dc")
        rect(22, 17, 2, 2, "#b6aeca")
      }
    } else {
      const r = small ? 1 : 2
      rect(x - r - 1, y - 1, 2 * r + 3, 4, ink)
      rect(x - r, y - 2, 2 * r + 1, 6, ink)
      rect(x - 1, y - 3, 3, 2, ink)
      rect(x - r, y, 2 * r + 1, 2, stone ? "#9491ac" : "#259de4")
      rect(x - r + 1, y - 1, 2 * r - 1, 4, stone ? "#c5c4d0" : ice)
      rect(x, y - 2, 1, 2, stone ? "#dddde6" : ice)
      rect(x - r + 1, y, 1, 2, "#ffffff")
    }
  }
  return { dx, dy, rows, pixels }
}

function animation(mark: Mark) {
  return mark === 1 || mark === 3 || mark === "escape" || mark === "expired"
    ? Array.from({ length: 13 }, (_, t) => cel(mark, t))
    : [cel(mark, 12)]
}
export const chanceArt = Object.fromEntries(
  [
    ...Array.from({ length: 13 }, (_, i) => i),
    "advanced",
    "escape",
    "expired",
  ].map((mark) => [mark, animation(mark as Mark)]),
)
