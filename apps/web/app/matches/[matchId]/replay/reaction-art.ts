// Shared pixel cels. Actor offsets are in 24px squares, with (0,0) at the
// original centre. The bubble stays upright through every camera change.
type Pixel = [number, number, number, number, string]
const ink = "#100e23",
  cream = "#fff8d9",
  gold = "#ffda58",
  red = "#fa5042",
  mint = "#8ef5ff"
const glyphs: Record<string, number[]> = {
  A: [14, 17, 31, 17, 17],
  C: [15, 16, 16, 16, 15],
  D: [30, 17, 17, 17, 30],
  H: [17, 17, 31, 17, 17],
  O: [14, 17, 17, 17, 14],
  P: [30, 17, 30, 16, 16],
  R: [30, 17, 30, 20, 18],
  S: [15, 16, 14, 1, 30],
  T: [31, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 14],
  W: [17, 17, 21, 21, 10],
  Y: [17, 10, 4, 4, 4],
  "'": [2, 2, 4, 0, 0],
  "-": [0, 0, 14, 0, 0],
  ".": [0, 0, 0, 0, 2],
  " ": [],
}

function bubble(text: string, color: string, rim: string, until: number) {
  const step = (c: string) => (" .'".includes(c) ? 3 : 6)
  const width = [...text].reduce((n, c) => n + step(c), 7)
  const pixels: Pixel[] = [
    [0, 2, width, 9, ink],
    [2, 0, width - 4, 12, ink],
    [1, 2, width - 2, 8, color],
    [2, 1, width - 4, 1, rim],
  ]
  let offset = 4
  for (const c of text) {
    glyphs[c]!.forEach((bits, y) => {
      for (let i = 0; i < 5; i++)
        if (bits & (16 >> i)) {
          const x = offset + i - (step(c) === 3 ? 2 : 0)
          pixels.push([x, y + 4, 1, 1, ink], [x, y + 3, 1, 1, cream])
        }
    })
    offset += step(c)
  }
  return { width, pixels, until }
}

type Role = "shove" | "edge" | "voluntary" | "backstab"
function cel(role: Role, direction: number, t: number) {
  const fx = [0, 1, 0, -1][direction]!,
    fy = [-1, 0, 1, 0][direction]!
  const pixels: Pixel[] = []
  const put = (...p: Pixel) => pixels.push(p)
  function star(x: number, y: number, r: number, color = gold) {
    put(x - r, y, 2 * r + 1, 1, color)
    put(x, y - r, 1, 2 * r + 1, color)
    put(x - 1, y - 1, 3, 3, cream)
    put(x, y, 1, 1, "#ffffff")
  }
  let dx = 0,
    dy = 0,
    scale = 1,
    angle = 0,
    rows = 0
  if (role === "shove") {
    const reach = [-1, -3, 5, 4, 2][t] ?? 0
    dx = reach * fx
    dy = reach * fy
    if (t === 2 || t === 3) star(10 * fx, 10 * fy, 7 - t)
  } else if (role === "edge") {
    const travel = [0, 0, 4, 10, 16][t] ?? 18
    dx = fx * travel
    dy = fy * travel
    if (t >= 3 && t < 9) {
      const drift = t % 2 ? 1 : -1
      dx += fy * drift
      dy -= fx * drift
      // The boots keep running after the floor runs out.
      for (const side of [-1, 1]) {
        const x = side * 5 - 3,
          y = 7 + side * (t % 2 ? 1 : -1)
        put(x, y, 6, 3, ink)
        put(x + 1, y, 4, 1, cream)
        put(x + 1, y + 4, 4, 1, gold)
        put(x - 1, -4, 7, 7, ink)
        put(x, -3, 5, 5, cream)
        put(x + 1, t < 6 ? -2 : 0, 2, 2, ink)
      }
    }
    if (t >= 9) {
      scale = [0.69, 0.38, 0][t - 9]!
      angle = (t - 8) * 0.9 * (fx || fy)
      dy += 3 * (t - 8)
      if (t === 11) star(0, 0, 3)
    }
  } else if (role === "backstab") {
    if (t === 3 || t === 4) star(-11 * fx, -11 * fy, t - 1)
    if (t >= 5 && t <= 7) {
      dx = fx * (8 - t)
      dy = fy * (8 - t) - 1
      for (let i = -9 + (t - 5) * 5; i <= 9; i++) {
        const u = Math.floor(i / 2) - 9,
          x = u * fx + i * fy,
          y = u * fy - i * fx
        put(x - 2, y - 2, 5, 5, red)
        put(x - 1, y - 1, 3, 3, gold)
        put(x, y, 1, 1, cream)
      }
      star(-9 * fx, -9 * fy, 11 - t)
    }
    rows = Math.max(0, Math.min(16, (t - 6) * 5))
    if (t >= 8)
      for (const side of [-1, 1]) {
        const k = t - 8
        put(side * (9 + k), k * k - 3, 2, 2, "#d4d4e1")
        put(side * (7 + k * 2), k * k - 6, 1, 1, cream)
      }
  } else {
    // The surrender flag turns to granite too, then drops out of sight.
    rows = Math.max(0, Math.min(16, (t - 3) * 3))
    if (t >= 1 && t <= 9) {
      const y = t === 1 ? -6 : -14 + Math.max(0, t - 7) * 5
      put(fx * 8 - 1, y, 2, 9 - y, ink)
      put(fx * 8, y, 1, 8 - y, t < 7 ? gold : "#9396ae")
      for (let i = 1; i <= 11; i++) {
        const top = y + (Math.floor((i + t) / 4) % 2)
        put(fx * (8 + i), top, 1, 9, ink)
        if (i < 11) {
          put(fx * (8 + i), top + 1, 1, 6, t < 7 ? cream : "#9396ae")
          put(fx * (8 + i), top + 6, 1, 2, t < 7 ? "#d4d4e1" : "#52536e")
        }
      }
    }
    if (t >= 9) star(5, -7, t === 10 ? 4 : 2, mint)
  }
  const eyes =
    role === "backstab" && t >= 2 && t <= 6
      ? "glance"
      : role === "voluntary" && t >= 2 && t <= 5
        ? "closed"
        : undefined
  return { dx, dy, scale, angle, rows, pixels, eyes } as const
}
const poses = (role: Role) =>
  Array.from({ length: 4 }, (_, d) =>
    Array.from({ length: 12 }, (_, t) => cel(role, d, t)),
  )
// Front and profile masks only. Keep the backs and custom costumes intact.
function eyes(sign: number, closed: boolean) {
  const pixels: Pixel[] = []
  if (closed) {
    for (const x of sign ? [sign * 4] : [-2, 3])
      pixels.push([x - 2, -1, 5, 4, ink], [x - 1, 1, 3, 1, cream])
  } else {
    for (const x of sign ? [sign * 4] : [-3, 3])
      pixels.push(
        [x - 3, -3, 7, 6, ink],
        [x - 2, -2, 5, 4, cream],
        [x - (sign === 1 ? 2 : -1), -1, 2, 2, ink],
      )
  }
  return pixels
}
export const reactionArt = {
  glance: [[], eyes(1, false), eyes(0, false), eyes(-1, false)],
  closed: [[], eyes(1, true), eyes(0, true), eyes(-1, true)],
  signs: {
    edge: bubble("UH-OH.", red, gold, 10),
    backstab: bubble("PSST.", "#206e98", mint, 6),
    voluntary: bubble("COWARD'S WAY OUT", "#67409d", "#e2adff", 11),
  },
  cels: {
    edge: poses("edge"),
    shove: poses("shove"),
    backstab: poses("backstab"),
    voluntary: poses("voluntary"),
  },
}
