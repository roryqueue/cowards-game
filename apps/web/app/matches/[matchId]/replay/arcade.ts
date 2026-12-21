import { type Container, Graphics, Sprite, Texture } from "pixi.js"
import type { Position } from "@cowards/spec"
import type {
  ReplayBoardModel,
  BoardSoldierDescriptor,
} from "./replay-board-model.js"
import type { Reaction } from "./reactions.js"
import { reactionArt } from "./reaction-art.js"
import { sweepArt } from "./sweep.js"
import { chanceArt, digits } from "./chance-art.js"
import type { ChanceFrame } from "./last-chance.js"
import { soldierFrame, drawPetrification } from "./petrification.js"
import { pixels, spriteKey } from "./pixel-art.js"
import type { Presentation, Environment } from "./presentation.js"

type Projection = {
  cellSize: number
  originX: number
  originY: number
  boardWidth: number
  boardHeight: number
  point: (p: Position) => Position
}
type Paint = (x: number, y: number, w: number, h: number, color: string) => void

// One cache per mounted board. Sprite textures survive individual frame
// changes, and never outlive their renderer.
export class ArcadeAssets {
  private textures = new Map<string, Texture>()
  get(key: string, w: number, h: number, paint: (rect: Paint) => void) {
    let texture = this.textures.get(key)
    if (!texture) {
      const canvas = window.document.createElement("canvas")
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext("2d")!
      paint((x, y, width, height, color) => {
        ctx.fillStyle = color
        ctx.fillRect(x, y, width, height)
      })
      texture = Texture.from(canvas, true)
      texture.source.scaleMode = "nearest"
      this.textures.set(key, texture)
    }
    return texture
  }
  destroy() {
    for (const texture of this.textures.values()) texture.destroy(true)
    this.textures.clear()
  }
}

const tile = 24
function landscape(
  rect: Paint,
  model: ReplayBoardModel,
  environment: Environment,
) {
  const { arenaBounds: a, bounds: b } = model
  const garden = environment === "garden"
  const shades = garden
    ? ["#256469", "#295f68", "#255963"]
    : ["#48406b", "#433964", "#3f365e"]
  for (let j = a.minY; j <= a.maxY; j++)
    for (let i = a.minX; i <= a.maxX; i++) {
      const x = (i - a.minX) * tile,
        y = (j - a.minY) * tile
      const n = (i * 37 + j * 67 + i * j * 13) % 109
      const r: Paint = (dx, dy, w, h, c) => rect(x + dx, y + dy, w, h, c)
      const outside = i < b.minX || i > b.maxX || j < b.minY || j > b.maxY
      if (outside) {
        r(0, 0, 24, 24, garden ? "#102d40" : "#19162f")
        r(n % 16, 4 + (n % 14), 3 + (n % 5), 1, garden ? "#19506a" : "#352441")
        if (n % 4 === 0) r(6, n % 20, 2, 1, garden ? "#278693" : "#bc5360")
        continue
      }
      r(0, 0, 24, 24, garden ? "#163647" : "#28223f")
      r(1, 1, 23, 22, shades[((i + j) % 2) + (n % 9 === 0 ? 1 : 0)]!)
      r(1, 1, 23, 1, garden ? "#34747a" : "#584d7c")
      r(1, 2, 1, 21, garden ? "#2f6e72" : "#524875")
      r(1, 23, 23, 1, garden ? "#1b4958" : "#352f51")
      r(
        4 + (n % 13),
        4 + (n % 15),
        2 + (n % 3),
        1,
        garden ? "#337276" : "#514472",
      )
      if (n % 3 === 0)
        r(5 + (n % 12), 6 + (n % 14), 2, 1, garden ? "#1d5159" : "#373056")
      const edge = i === b.minX || i === b.maxX || j === b.minY || j === b.maxY
      if (edge) {
        const c = garden ? "#86bf72" : "#eb805e"
        if (i === b.minX) r(0, 0, 1, 24, c)
        if (i === b.maxX) r(23, 0, 1, 24, c)
        if (j === b.minY) r(0, 0, 24, 1, c)
        if (j === b.maxY) r(0, 23, 24, 1, c)
        if (garden) {
          const u = i === b.maxX ? 18 : 2,
            v = j === b.minY ? 5 : 20
          r(u, v, 4, 1, "#569b62")
          r(u + 1, v - 3, 1, 3, "#78bb69")
          r(u + 3, v - 2, 1, 2, "#529c72")
          if (n % 3 === 0) r(u, v - 4, 2, 2, "#ffd775")
        } else {
          const u = i === b.maxX ? 20 : 2,
            v = j === b.minY ? 2 : 20
          r(u, v, 2, 2, "#2e2546")
          r(u, v, 1, 1, "#987194")
          if (n % 2 === 0) {
            const left = i === b.minX ? 0 : i === b.maxX ? 21 : 9
            const top = j === b.minY ? 0 : j === b.maxY ? 21 : 9
            r(left, top, 3, 3, "#9d4052")
            r(left + 1, top + 1, 1, 1, "#ffce74")
          }
        }
      }
    }
  // Cut stone blocks are terrain, never statues.
  for (const p of model.terrain) {
    const x = (p.position.x - a.minX) * tile,
      y = (p.position.y - a.minY) * tile
    const r: Paint = (dx, dy, w, h, c) => rect(x + dx, y + dy, w, h, c)
    r(3, 5, 18, 17, "#0f1f36")
    r(5, 3, 14, 18, "#0f1f36")
    r(5, 6, 14, 14, "#596078")
    r(4, 6, 16, 11, "#9494ab")
    r(5, 4, 14, 10, "#d7d1be")
    r(5, 5, 13, 8, "#b9b8b6")
    r(6, 6, 11, 1, "#ebe2bf")
    r(6, 15, 12, 1, "#6a7086")
    r(10, 4, 2, 4, "#73758a")
    r(12, 8, 2, 2, "#73758a")
    if (garden) {
      r(14, 4, 6, 4, "#599b52")
      r(18, 7, 2, 5, "#418064")
      r(15, 3, 4, 2, "#a0ce61")
      r(5, 13, 3, 2, "#64854b")
    }
  }
}

function sprite(
  layer: Container,
  texture: Texture,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const item = new Sprite(texture)
  item.anchor.set(0.5)
  item.position.set(Math.round(x), Math.round(y))
  item.width = width
  item.height = height
  layer.addChild(item)
  return item
}

function mark(g: Graphics, x: number, y: number, size: number, color: number) {
  const d = size * 0.4
  g.moveTo(x - d, y - d)
    .lineTo(x + d, y + d)
    .moveTo(x + d, y - d)
    .lineTo(x - d, y + d)
    .stroke({ color: 0x100e23, width: size * 0.38 })
  g.moveTo(x - d, y - d)
    .lineTo(x + d, y + d)
    .moveTo(x + d, y - d)
    .lineTo(x - d, y + d)
    .stroke({ color, width: size * 0.2 })
}

export function drawArcade(
  layer: Container,
  assets: ArcadeAssets,
  model: ReplayBoardModel,
  look: Presentation,
  bottomId: string,
  actor: string | undefined,
  projection: Projection,
  progress: number,
  position: (s: BoardSoldierDescriptor) => Position | null,
  onSelect: (id: string) => void,
  chance?: ChanceFrame,
  reaction?: Reaction,
) {
  const {
    originX: x,
    originY: y,
    boardWidth: w,
    boardHeight: h,
    cellSize: c,
    point,
  } = projection
  const { bounds: b, arenaBounds: a } = model
  const env = look.environment!
  const cols = a.maxX - a.minX + 1,
    rows = a.maxY - a.minY + 1
  const floor = assets.get(
    // The same bounds can show a different arrangement when the camera turns.
    [
      env,
      b.minX,
      b.minY,
      b.maxX,
      b.maxY,
      ...model.terrain.map(({ position: p }) => p.x + "," + p.y),
    ].join("/"),
    cols * tile,
    rows * tile,
    (r) => landscape(r, model, env),
  )
  const rim = new Graphics()
  layer.addChild(rim)
  rim.rect(x - 5, y - 5, w + 10, h + 13).fill(0x101022)
  rim
    .rect(x - 3, y - 3, w + 6, h + 8)
    .fill(env === "garden" ? 0x5d9b81 : 0x995464)
  sprite(layer, floor, x + w / 2, y + h / 2, w, h)
  const floorFX = new Graphics()
  layer.addChild(floorFX)
  if (b.contractionActive) {
    for (let i = b.previousMinX; i <= b.previousMaxX; i++)
      for (let j = b.previousMinY; j <= b.previousMaxY; j++) {
        if (i >= b.minX && i <= b.maxX && j >= b.minY && j <= b.maxY) continue
        const q = point({ x: i, y: j }),
          d = c * 0.5
        if (progress < 0.6)
          floorFX
            .rect(q.x - d, q.y - d, c - 1, c - 1)
            .fill({ color: 0xb36461, alpha: 0.8 * (1 - progress) })
        floorFX
          .moveTo(q.x - d, q.y + d * 0.4)
          .lineTo(q.x, q.y - d * 0.28)
          .lineTo(q.x + d * 0.2, q.y + d * 0.22)
          .lineTo(q.x + d, q.y - d * 0.35)
          .stroke({
            color: 0xffb462,
            width: Math.max(1, c * 0.055),
            alpha: 1 - progress * 0.65,
          })
      }
  }
  if (
    !reaction &&
    model.callout?.variant === "push" &&
    model.callout.from &&
    model.callout.to
  ) {
    const from = point(model.callout.from),
      to = point(model.callout.to)
    if (from.x !== to.x || from.y !== to.y) {
      const chevrons = assets.get("push", 16, 12, (r) => {
        for (let i = 0; i < 6; i++)
          for (const y of [i, 11 - i])
            for (const x of [0, 7]) r(x + i, y, 4, 1, "#ffdf71")
      })
      const direction = Math.atan2(to.y - from.y, to.x - from.x)
      const sign = sprite(layer, chevrons, from.x, from.y, c * 0.6, c * 0.45)
      sign.rotation = direction
    }
  }
  const pulse = Math.sin(progress * Math.PI)
  for (const s of model.soldiers) {
    const team = s.owner === bottomId ? look.bottom : look.top
    const blue = team.side === "Blue"
    const accent = blue ? 0x74eaff : 0xffaf50
    const fall = s.motion === "fall"
    if (
      chance?.sweep?.includes(s.id) ||
      reaction?.actors.some((a) => a.id === s.id)
    )
      continue
    if (fall && s.previousPosition) {
      const q = point(s.previousPosition)
      mark(floorFX, q.x, q.y, c * 0.53, accent)
    }
    if (fall && progress === 1) continue
    const pos = position(s)
    if (!pos) continue
    const q = point(pos)
    const acting = s.id === actor
    const blocked = acting && model.callout?.variant === "blocked"
    const shove = acting && model.callout?.variant === "push"
    const startle = s.motion === "backstab"
    const status = chance?.marks.get(s.id)
    const animation = status === undefined ? undefined : chanceArt[status]
    const reacting =
      status === "expired" || status === "escape" || status === chance?.warning
    const delay = chance?.warning ? (s.badgeNumber + Number(blue)) % 3 : 0
    const tick = reacting ? Math.max(0, Math.round(progress * 12) - delay) : 12
    const cel = animation?.[tick] ?? animation?.[0]
    const frame = soldierFrame(s, progress)
    if (cel && status === "expired") {
      frame.pose.stoneRows = cel.rows
      frame.pose.shock = tick < 7
    }
    const { pose, jump, land } = frame
    const dx =
      shove && model.callout?.from
        ? (model.callout.from.x - pos.x) * pulse * 0.2
        : blocked
          ? Math.sin(progress * 4 * Math.PI) * 0.08
          : 0
    const dy =
      shove && model.callout?.from
        ? (model.callout.from.y - pos.y) * pulse * 0.2
        : startle
          ? -jump * 0.18
          : s.motion === "move"
            ? -pulse * 0.13
            : 0
    const size = c * (fall ? 1 - progress * 0.75 : 1)
    const cx = q.x + (dx + (cel?.dx ?? 0) / 24) * c,
      cy = q.y + (dy + (cel?.dy ?? 0) / 24 + land * 0.055) * c
    const g = new Graphics()
    layer.addChild(g)
    const change = s.motion !== "steady" || blocked || shove
    if (change && !fall)
      g.rect(q.x - c * 0.48, q.y - c * 0.48, c * 0.96, c * 0.96).fill({
        color: blocked || startle ? 0xff546d : 0xffdc62,
        alpha: 0.38,
      })
    if (s.motion === "move" && s.previousPosition) {
      const old = point(s.previousPosition)
      for (const t of [0.08, 0.26, 0.44])
        g.rect(
          old.x + (q.x - old.x) * t - 1,
          old.y + (q.y - old.y) * t - 1,
          c * 0.08,
          c * 0.08,
        ).fill(0xffe79d)
    }
    if (s.selected && !fall)
      g.circle(q.x, q.y, c * 0.46)
        .stroke({ color: 0x151126, width: c * 0.113 })
        .circle(q.x, q.y, c * 0.46)
        .stroke({ color: 0xffec79, width: Math.max(2, c * 0.06) })
    const tex = assets.get(spriteKey(team, pose), 16, 16, (r) => {
      for (const p of pixels(team, pose)) r(p.x, p.y, 1, 1, p.fill!)
    })
    const width = size * 0.84
    const body = sprite(
      layer,
      tex,
      cx,
      cy,
      width * (1 + land * 0.12 - jump * 0.08),
      width * (1 - land * 0.14 + jump * 0.1),
    )
    body.rotation = fall
      ? progress * 4
      : s.motion === "pushed"
        ? pulse * 0.32
        : s.motion === "move"
          ? -0.16 * pulse
          : 0
    body.eventMode = "static"
    body.cursor = "pointer"
    body.on("pointertap", () => onSelect(s.id))
    if (fall) continue
    const overlay = new Graphics()
    layer.addChild(overlay)
    // A continuous stripe for Blue, two studs for Orange, even on statues.
    const by = cy + size * 0.35 - land * size * 0.055
    if (blue)
      overlay.rect(cx - size * 0.17, by, size * 0.34, size * 0.07).fill(accent)
    else
      for (const sign of [-1, 1])
        overlay
          .rect(
            cx + sign * size * 0.17 - size * 0.05,
            by,
            size * 0.1,
            size * 0.075,
          )
          .fill(accent)
    if (cel && cel.pixels.length) {
      const badge = assets.get(
        "chance/" + status + "/" + (animation?.length === 1 ? 0 : tick),
        24,
        24,
        (r) => {
          for (const pixel of cel.pixels) r(...pixel)
        },
      )
      sprite(layer, badge, q.x, q.y, c, c)
    }
    if (
      (startle || s.motion === "stone") &&
      status !== "expired" &&
      progress < 1
    )
      drawPetrification(overlay, cx, cy, width, frame)
    const rows = digits[s.badgeNumber]
    if (
      rows &&
      (c >= 36 || s.selected || change || typeof status === "number")
    ) {
      const badge = assets.get("number" + s.badgeNumber, 5, 7, (r) => {
        r(0, 0, 5, 7, "#121126")
        rows.forEach((row, y) => {
          for (let x = 0; x < 3; x++)
            if (row & (4 >> x)) r(x + 1, y + 1, 1, 1, "#fff9e7")
        })
      })
      const scale = c >= 36 ? 2 : 1
      sprite(layer, badge, q.x + c * 0.35, q.y + c * 0.31, 5 * scale, 7 * scale)
    }
    if (blocked)
      mark(overlay, q.x + c * 0.29, q.y - c * 0.26, c * 0.38, 0xff6662)
    if (s.motion === "pushed") {
      for (const sign of [-1, 1]) {
        const r = c * (0.32 + 0.1 * pulse)
        overlay
          .rect(q.x + sign * r - 1, q.y - r, c * 0.08, c * 0.1)
          .fill(0xffeb91)
      }
    }
  }
}

// Use one timed overlay in both skins. No falling trajectory or residual X.
export function drawSweep(
  layer: Container,
  assets: ArcadeAssets,
  model: ReplayBoardModel,
  look: Presentation,
  bottomId: string,
  projection: Projection,
  progress: number,
  chance: ChanceFrame,
  arcade: boolean,
) {
  if (!chance.sweep || progress >= 1) return
  const {
    originX: x,
    originY: y,
    boardWidth: w,
    cellSize: c,
    point,
  } = projection
  const t = Math.floor(progress * 12),
    cel = sweepArt.cels[t]!
  const gust = assets.get("sweep/" + t, 24, 24, (r) => {
    for (const p of cel.pixels) r(...p)
  })
  for (const s of model.soldiers) {
    if (!chance.sweep.includes(s.id) || !s.previousPosition) continue
    const q = point(s.previousPosition)
    if (cel.scale) {
      const cx = q.x + (c * cel.dx) / 24,
        cy = q.y + (c * cel.dy) / 24
      if (arcade) {
        const team = s.owner === bottomId ? look.bottom : look.top
        const pose = soldierFrame(s, 0).pose
        const tex = assets.get(spriteKey(team, pose), 16, 16, (r) => {
          for (const p of pixels(team, pose)) r(p.x, p.y, 1, 1, p.fill!)
        })
        const size = c * 0.8 * cel.scale
        sprite(layer, tex, cx, cy, size, size)
      } else {
        const token = new Graphics()
        token
          .circle(cx, cy, c * 0.34 * cel.scale)
          .fill(s.ownerFill)
          .stroke({ color: 0xffffff, width: 2 })
        layer.addChild(token)
      }
    }
    sprite(layer, gust, q.x, q.y, c, c)
  }
  if (progress < 0.68) {
    const sign = assets.get("sweep/shout", 45, 13, (r) => {
      for (const p of sweepArt.shout) r(...p)
    })
    const scale = c * (progress < 0.08 ? 0.085 : 0.097)
    sprite(
      layer,
      sign,
      x + w / 2,
      y + c * (chance.sweepRow ?? 6),
      45 * scale,
      13 * scale,
    )
  }
}

// Replace only the involved pieces until the underlying board settles.
// The regular renderer owns the final still, selection and status badges.
export function drawReaction(
  layer: Container,
  assets: ArcadeAssets,
  model: ReplayBoardModel,
  look: Presentation,
  bottomId: string,
  projection: Projection,
  progress: number,
  reaction: Reaction,
  arcade: boolean,
  onSelect: (id: string) => void,
) {
  const {
    cellSize: c,
    point,
    originX,
    originY,
    boardWidth,
    boardHeight,
  } = projection
  const t = Math.floor(progress * 12)
  const k = c / 24
  for (const { id, role, direction } of reaction.actors) {
    const s = model.soldiers.find((s) => s.id === id)
    if (!s?.previousPosition) continue
    const cel = reactionArt.cels[role][direction]![t]!
    const start = point(s.previousPosition)
    // Leave the playable rim, but keep the double take on camera when the
    // playable board still fills the entire canvas.
    const x = Math.max(
      11 * k,
      Math.min(originX * 2 + boardWidth - 11 * k, start.x + cel.dx * k),
    )
    const y = Math.max(
      12 * k,
      Math.min(originY * 2 + boardHeight - 12 * k, start.y + cel.dy * k),
    )
    const facing = s.previousFacing ?? "DOWN"
    const team = s.owner === bottomId ? look.bottom : look.top
    const size = c * 0.82 * cel.scale
    if (size && arcade) {
      const pose = { facing, shock: false, stoneRows: cel.rows }
      const tex = assets.get(spriteKey(team, pose), 16, 16, (r) => {
        for (const p of pixels(team, pose)) r(p.x, p.y, 1, 1, p.fill!)
      })
      const body = sprite(layer, tex, x, y, size, size)
      body.rotation = cel.angle
      body.eventMode = "static"
      body.cursor = "pointer"
      body.on("pointertap", () => onSelect(id))
    } else if (size) {
      const token = new Graphics()
      token
        .circle(x, y, size * 0.42)
        .fill(cel.rows >= 8 ? s.fill : s.ownerFill)
        .stroke({ color: 0xffffff, width: 2 })
      layer.addChild(token)
    }
    const face = ["UP", "RIGHT", "DOWN", "LEFT"].indexOf(facing)
    if (cel.eyes && arcade && !team.custom) {
      const eyes = reactionArt[cel.eyes]
      const tex = assets.get("eyes/" + role + face, 24, 24, (r) => {
        for (const [u, v, w, h, color] of eyes[face]!)
          r(u + 12, v + 12, w, h, color)
      })
      sprite(layer, tex, x, y, c, c)
    }
    if (cel.pixels.length) {
      const fx = assets.get(
        "reaction/" + role + "/" + direction + "/" + t,
        40,
        40,
        (r) => {
          for (const [u, v, w, h, color] of cel.pixels)
            r(u + 20, v + 20, w, h, color)
        },
      )
      sprite(layer, fx, x, y, 40 * k, 40 * k)
    }
  }
  const sign = reactionArt.signs[reaction.kind]
  if (t < sign.until) {
    const q = point(reaction.sign)
    const tex = assets.get("sign/" + reaction.kind, sign.width, 12, (r) => {
      for (const pixel of sign.pixels) r(...pixel)
    })
    const unit = Math.min(c * 0.081, boardWidth / sign.width)
    sprite(layer, tex, q.x, q.y, sign.width * unit, 12 * unit)
  }
}
