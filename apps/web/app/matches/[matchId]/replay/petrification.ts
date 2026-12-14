import type { BoardSoldierDescriptor } from "./replay-board-model.js"
import type { Pose } from "./pixel-art.js"
import type { Graphics } from "pixi.js"

const clamp = (n: number) => Math.min(1, Math.max(0, n))

// One clock for every victim. A Backstab spends its first third on impact.
// Quantise the stone front to texture rows so the cache never keys on time.
export function soldierFrame(s: BoardSoldierDescriptor, progress: number) {
  const hit = s.motion === "backstab"
  const changing = hit || s.motion === "stone"
  const fall = s.motion === "fall"
  const strike = hit ? clamp(progress / 0.42) : 1
  const freeze = changing
    ? clamp((progress - (hit ? 0.32 : 0.06)) / (hit ? 0.48 : 0.72))
    : 0
  const statue = fall ? s.previousStatus === "STONE" : s.status === "STONE"
  const pose: Pose = {
    facing: (changing || fall ? s.previousFacing : s.facing) ?? "DOWN",
    shock: hit
      ? progress < 0.57
      : (s.motion === "pushed" || fall) && progress < 0.58,
    stoneRows: changing ? Math.floor(freeze * 16) : statue ? 16 : 0,
  }
  const jump = strike < 1 ? Math.sin(strike * Math.PI) : 0
  const land =
    changing && progress > 0.8 && progress < 1
      ? Math.sin((progress - 0.8) * 5 * Math.PI)
      : 0
  return { pose, strike, freeze, jump, land, progress }
}

const forward = {
  RIGHT: [1, 0],
  DOWN: [0, 1],
  LEFT: [-1, 0],
  UP: [0, -1],
} as const

// Coordinates are in sprite pixels with the origin at the Soldier's centre.
export function drawPetrification(
  g: Graphics,
  cx: number,
  cy: number,
  width: number,
  frame: ReturnType<typeof soldierFrame>,
) {
  const unit = width / 16
  const rect = (x: number, y: number, w: number, h: number, color: number) =>
    g
      .rect(
        Math.round(cx + x * unit),
        Math.round(cy + y * unit),
        Math.max(1, Math.ceil(w * unit)),
        Math.max(1, Math.ceil(h * unit)),
      )
      .fill(color)

  const { strike, freeze, pose } = frame
  if (strike < 1) {
    // Sweep in from the exposed back. Each victim has its own orientation.
    const [fx, fy] = forward[pose.facing]
    const slash = (u: number, v: number, size: number, color: number) =>
      rect(
        fx * u - fy * v - size / 2,
        fy * u + fx * v - size / 2,
        size,
        size,
        color,
      )
    const tip = Math.min(16, Math.floor(strike * 32))
    const tail = Math.max(0, Math.floor(strike * 32) - 15)
    for (const [offset, size, color] of [
      [-1, 3, 0xeb305d],
      [0, 2.5, 0xff9b45],
      [0, 1.4, 0xfffee2],
    ] as const) {
      for (let i = tail; i <= tip; i++) {
        const u = i - 9,
          v = 6 - i + (i * i) / 64
        slash(u + offset, v + offset, size, color)
      }
    }
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4
      const r = 2 + strike * (i % 2 ? 12 : 9)
      slash(
        -3 + r * Math.cos(angle),
        r * Math.sin(angle),
        2.5 - 2 * strike,
        i % 2 ? 0xffed84 : 0xff5364,
      )
    }
  }
  if (freeze > 0 && freeze < 1) {
    const y = 7 - pose.stoneRows
    const span = Math.min(7, 3 + 9 * Math.sin(Math.PI * freeze))
    rect(-span, y, span * 2, 2, 0x76d8ff)
    rect(-span + 1, y, span * 2 - 2, 1, 0xfffee2)
    for (const side of [-1, 1]) {
      const x = side * (span + 1)
      rect(x - 1, y, 3, 1, 0xf5ffff)
      rect(x, y - 1, 1, 3, 0xf5ffff)
    }
  }
  if (freeze > 0.2 && frame.progress < 1) {
    for (let i = 0; i < 8; i++) {
      const t = clamp(
        (freeze - 0.2 - (i % 4) * 0.12) * 1.55 +
          Math.max(0, frame.progress - 0.8) * 2,
      )
      if (t === 0) continue
      const x = (i % 2 ? 1 : -1) * (5 + t * (4 + (i % 3)))
      const y = 6 - (7 + (i % 4) * 2) * 4 * t * (1 - t)
      const d = (1 + (i % 3) * 0.5) * clamp((1 - frame.progress) * 8)
      rect(x, y + 0.6, d, d, 0x52536e)
      rect(x, y, d, d * 0.65, i % 3 ? 0xd4d4e1 : 0x9396ae)
    }
  }
}
