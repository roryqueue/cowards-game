// Integer pixel cels shared by the Arcade renderer and portable canvas.
// Curl inward from both sides so the gust never implies a Push direction.
type Pixel = [number, number, number, number, string]
const ink = "#161129",
  foam = "#fff8dd",
  spark = "#ffda58"
const shout: Pixel[] = [
  [1, 2, 43, 9, ink],
  [3, 1, 39, 11, ink],
  [2, 2, 41, 8, "#fa5042"],
  [3, 1, 39, 1, spark],
  [19, 10, 6, 2, ink],
  [20, 12, 3, 1, ink],
  [20, 10, 3, 1, "#fa5042"],
]
const letters = [
  [15, 16, 16, 16, 15],
  [14, 17, 17, 17, 14],
  [17, 17, 21, 21, 10],
  [14, 17, 31, 17, 17],
  [30, 17, 30, 20, 18],
  [30, 17, 17, 17, 30],
  [16, 16, 16, 0, 16],
]
for (const shadow of [1, 0])
  letters.forEach((rows, i) =>
    rows.forEach((bits, y) => {
      for (let x = 0; x < 5; x++)
        if (bits & (16 >> x))
          shout.push([4 + i * 6 + x, 3 + y + shadow, 1, 1, shadow ? ink : foam])
    }),
  )
function cel(t: number) {
  const pixels: Pixel[] = []
  const put = (x: number, y: number, w: number, h: number, color: string) =>
    pixels.push([x, y, w, h, color])
  if (t < 5) {
    // Helmet pop, with the eyes fixed on the Commander.
    put(9, 0, 6, 10, ink)
    put(11, 1, 2, 5, spark)
    put(11, 7, 2, 2, spark)
    for (const x of [6, 13]) {
      put(x, 10, 6, 6, ink)
      put(x + 1, 10, 4, 5, foam)
      put(x + 2, 10, 2, 3, ink)
    }
  } else if (t < 9) {
    for (const sign of [-1, 1]) {
      const r = t - 5,
        left = sign < 0
      for (let i = 0; i < 3; i++) {
        const y = left ? 6 + i * 3 : 17 - i * 3
        const w = 12 - i * 3 + r
        put(left ? r : 24 - r - w, y, w, 2, i === 1 ? foam : "#8ef5ff")
        put(left ? r + w - 2 : 24 - r - w, y + sign * 2, 2, 2, foam)
      }
    }
  }
  if (t >= 7 && t < 12) {
    const age = t - 7
    for (const [x, y] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [-1, -1],
      [1, -1],
      [0, 1],
    ] as const) {
      const size = age < 2 ? 6 : 6 - age
      const u = 12 + x * (3 + age * 1.5) - Math.floor(size / 2),
        v = 13 + y * (3 + age) - age - Math.floor(size / 2)
      put(u, v + 1, size, size, "#be8a64")
      put(u, v, size, size, "#ffdc9c")
      put(u + 1, v, size - 1, 1, foam)
    }
  }
  return {
    pixels,
    dx: [0, -1, 1, -1, 0, 0, 0, 0][t] ?? 0,
    dy: [0, 1, -1, -2, -1, 0, 1, 2][t] ?? 0,
    scale: [1, 0.93, 1.1, 1.12, 1, 1, 0.76, 0.4][t] ?? 0,
  }
}
export const sweepArt = {
  shout,
  cels: Array.from({ length: 13 }, (_, t) => cel(t)),
}
