"use client"

import { reactionFor, type Reaction } from "./reactions.js"
import type { ChanceFrame } from "./last-chance.js"
import { ArcadeAssets, drawArcade, drawSweep, drawReaction } from "./arcade.js"
import {
  canAnimate,
  effectDuration,
  type Presentation,
  type Preset,
  type Motion,
} from "./presentation.js"
import { useEffect, useRef } from "react"
import {
  Application,
  Ticker,
  Container as PixiContainer,
  Graphics,
  Text,
  TextStyle,
} from "pixi.js"
import type { Position } from "@cowards/spec"
import type { ReplayReadyDto, ReplayTimelineEntryDto } from "../../types.js"
import {
  buildReplayBoardModel,
  placeReplayCallout,
  type BoardEventCalloutDescriptor,
  type BoardSoldierDescriptor,
  type ReplayBoardModel,
} from "./replay-board-model.js"

export interface ReplayBoardProps {
  cinematic?: boolean
  chance?: ChanceFrame | undefined
  look: Presentation
  preset: Preset
  index: number
  motion: Motion
  interval: number | undefined
  data: ReplayReadyDto
  selectedSequence: number
  selectedSoldierId: string | null
  preferredVictimId?: string | undefined
  selectedEvent: ReplayTimelineEntryDto
  scrubbing: boolean
  onSelectSoldier: (soldierId: string) => void
}

const boardPadding = 18

const colorValue = (color: string): number =>
  Number.parseInt(color.slice(1), 16)

const boardDimensions = (model: ReplayBoardModel) => {
  const { arenaBounds: bounds } = model
  return {
    columns: bounds.maxX - bounds.minX + 1,
    rows: bounds.maxY - bounds.minY + 1,
  }
}

const createProjector = (
  model: ReplayBoardModel,
  width: number,
  height: number,
) => {
  const dimensions = boardDimensions(model)
  const cellSize = Math.max(
    12,
    Math.min(
      (width - boardPadding * 2) / dimensions.columns,
      (height - boardPadding * 2) / dimensions.rows,
    ),
  )
  const boardWidth = cellSize * dimensions.columns
  const boardHeight = cellSize * dimensions.rows
  const originX = (width - boardWidth) / 2
  const originY = (height - boardHeight) / 2

  return {
    cellSize,
    originX,
    originY,
    boardWidth,
    boardHeight,
    point(position: Position) {
      return {
        x:
          originX +
          (position.x - model.arenaBounds.minX) * cellSize +
          cellSize / 2,
        y:
          originY +
          (position.y - model.arenaBounds.minY) * cellSize +
          cellSize / 2,
      }
    },
  }
}

const lerp = (from: number, to: number, progress: number): number =>
  from + (to - from) * progress

const easeOut = (progress: number): number => 1 - (1 - progress) ** 3

const interpolatePosition = (
  from: Position,
  to: Position,
  progress: number,
): Position => ({
  x: lerp(from.x, to.x, progress),
  y: lerp(from.y, to.y, progress),
})

const interpolatePlayableBounds = (
  model: ReplayBoardModel,
  progress: number,
) => ({
  minX: lerp(model.bounds.previousMinX, model.bounds.minX, progress),
  maxX: lerp(model.bounds.previousMaxX, model.bounds.maxX, progress),
  minY: lerp(model.bounds.previousMinY, model.bounds.minY, progress),
  maxY: lerp(model.bounds.previousMaxY, model.bounds.maxY, progress),
})

const drawBoundsRect = (
  graphics: Graphics,
  model: ReplayBoardModel,
  bounds: { minX: number; maxX: number; minY: number; maxY: number },
  width: number,
  height: number,
  radius = 8,
) => {
  const projection = createProjector(model, width, height)
  const left =
    projection.originX +
    (bounds.minX - model.arenaBounds.minX) * projection.cellSize
  const top =
    projection.originY +
    (bounds.minY - model.arenaBounds.minY) * projection.cellSize
  const rectWidth = (bounds.maxX - bounds.minX + 1) * projection.cellSize
  const rectHeight = (bounds.maxY - bounds.minY + 1) * projection.cellSize

  graphics.roundRect(left, top, rectWidth, rectHeight, radius)
}

const drawGrid = (
  graphics: Graphics,
  model: ReplayBoardModel,
  width: number,
  height: number,
  progress: number,
) => {
  const projection = createProjector(model, width, height)
  const eased = easeOut(progress)
  const playableBounds = interpolatePlayableBounds(model, eased)
  graphics.clear()
  graphics.setFillStyle({ color: 0xf2f5ef })
  graphics.roundRect(
    projection.originX,
    projection.originY,
    projection.boardWidth,
    projection.boardHeight,
    8,
  )
  graphics.fill()

  const topBandHeight = projection.cellSize
  graphics.setFillStyle({ color: 0xb65a3a, alpha: 0.08 })
  graphics.rect(
    projection.originX,
    projection.originY,
    projection.boardWidth,
    topBandHeight,
  )
  graphics.fill()
  graphics.setFillStyle({ color: 0x256d85, alpha: 0.08 })
  graphics.rect(
    projection.originX,
    projection.originY + projection.boardHeight - topBandHeight,
    projection.boardWidth,
    topBandHeight,
  )
  graphics.fill()

  graphics.setStrokeStyle({
    width: 1.25,
    color: colorValue(model.bounds.stroke),
    alpha: 0.9,
  })

  for (let column = 0; column <= boardDimensions(model).columns; column += 1) {
    const x = projection.originX + column * projection.cellSize
    graphics.moveTo(x, projection.originY)
    graphics.lineTo(x, projection.originY + projection.boardHeight)
  }
  for (let row = 0; row <= boardDimensions(model).rows; row += 1) {
    const y = projection.originY + row * projection.cellSize
    graphics.moveTo(projection.originX, y)
    graphics.lineTo(projection.originX + projection.boardWidth, y)
  }
  graphics.stroke()

  graphics.setFillStyle({ color: 0x17201a, alpha: 0.14 })
  const left =
    projection.originX +
    (playableBounds.minX - model.arenaBounds.minX) * projection.cellSize
  const right =
    projection.originX +
    (playableBounds.maxX - model.arenaBounds.minX + 1) * projection.cellSize
  const top =
    projection.originY +
    (playableBounds.minY - model.arenaBounds.minY) * projection.cellSize
  const bottom =
    projection.originY +
    (playableBounds.maxY - model.arenaBounds.minY + 1) * projection.cellSize

  graphics.rect(
    projection.originX,
    projection.originY,
    projection.boardWidth,
    Math.max(0, top - projection.originY),
  )
  graphics.rect(
    projection.originX,
    bottom,
    projection.boardWidth,
    Math.max(0, projection.originY + projection.boardHeight - bottom),
  )
  graphics.rect(
    projection.originX,
    top,
    Math.max(0, left - projection.originX),
    Math.max(0, bottom - top),
  )
  graphics.rect(
    right,
    top,
    Math.max(0, projection.originX + projection.boardWidth - right),
    Math.max(0, bottom - top),
  )
  graphics.fill()

  graphics.setStrokeStyle({
    width: model.bounds.contractionActive ? 5 : 2,
    color: colorValue(model.bounds.contractionStroke),
  })
  drawBoundsRect(graphics, model, playableBounds, width, height)
  graphics.stroke()

  graphics.setStrokeStyle({ width: 2, color: 0xffffff, alpha: 0.66 })
  graphics.roundRect(
    projection.originX,
    projection.originY,
    projection.boardWidth,
    projection.boardHeight,
    8,
  )
  graphics.stroke()
}

const drawTerrain = (
  graphics: Graphics,
  model: ReplayBoardModel,
  width: number,
  height: number,
) => {
  const projection = createProjector(model, width, height)
  for (const terrain of model.terrain) {
    const point = projection.point(terrain.position)
    const size = projection.cellSize * 0.72
    graphics.setFillStyle({ color: colorValue(terrain.fill), alpha: 0.88 })
    graphics.rect(point.x - size / 2, point.y - size / 2, size, size)
    graphics.fill()
    graphics.setStrokeStyle({ width: 2, color: 0xffffff, alpha: 0.52 })
    graphics.moveTo(point.x - size / 2, point.y + size / 2)
    graphics.lineTo(point.x + size / 2, point.y - size / 2)
    graphics.stroke()
  }
}

const drawFacing = (
  graphics: Graphics,
  soldier: BoardSoldierDescriptor,
  center: Position,
  radius: number,
  progress: number,
) => {
  if (!soldier.facing || soldier.status !== "ACTIVE") {
    return
  }
  const angles = {
    UP: -Math.PI / 2,
    RIGHT: 0,
    DOWN: Math.PI / 2,
    LEFT: Math.PI,
  }
  const from = soldier.previousFacing
    ? angles[soldier.previousFacing]
    : angles[soldier.facing]
  const to = angles[soldier.facing]
  const rawDelta = to - from
  const delta = Math.atan2(Math.sin(rawDelta), Math.cos(rawDelta))
  const angle =
    soldier.motion === "turn" ? from + delta * easeOut(progress) : to
  // Keep the white arrow clear of the number on larger pieces. On compact
  // boards use the center for facing and keep the ID in the inspector.
  const compact = radius < 12
  const base = radius * (compact ? -0.48 : 0.48)
  const width = radius * (compact ? 0.52 : 0.34)
  const dx = Math.cos(angle)
  const dy = Math.sin(angle)
  const tip = radius * (compact ? 0.72 : 0.96)

  graphics.setFillStyle({ color: 0xffffff })
  graphics.moveTo(center.x + dx * tip, center.y + dy * tip)
  graphics.lineTo(
    center.x + dx * base - dy * width,
    center.y + dy * base + dx * width,
  )
  if (compact)
    graphics.lineTo(center.x - dx * radius * 0.2, center.y - dy * radius * 0.2)
  graphics.lineTo(
    center.x + dx * base + dy * width,
    center.y + dy * base - dx * width,
  )
  graphics.closePath()
  graphics.fill()
}

const fallTarget = (model: ReplayBoardModel, position: Position): Position => {
  const { previousMinX, previousMaxX, previousMinY, previousMaxY } =
    model.bounds
  const edge = {
    minX: previousMinX,
    maxX: previousMaxX,
    minY: previousMinY,
    maxY: previousMaxY,
  }
  const centerX = (edge.minX + edge.maxX) / 2
  const centerY = (edge.minY + edge.maxY) / 2
  const dx = Math.abs(position.x - centerX)
  const dy = Math.abs(position.y - centerY)

  if (dx > dy) {
    return {
      x: position.x < centerX ? edge.minX - 0.72 : edge.maxX + 0.72,
      y: position.y,
    }
  }

  return {
    x: position.x,
    y: position.y < centerY ? edge.minY - 0.72 : edge.maxY + 0.72,
  }
}

const renderSoldierPosition = (
  soldier: BoardSoldierDescriptor,
  model: ReplayBoardModel,
  progress: number,
): Position | null => {
  if (soldier.position && soldier.previousPosition) {
    if (
      soldier.transition === "move" ||
      soldier.transition === "pushed" ||
      soldier.transition === "stone" ||
      soldier.transition === "backstab"
    ) {
      return interpolatePosition(
        soldier.previousPosition,
        soldier.position,
        progress,
      )
    }
    return soldier.position
  }

  if (
    soldier.transition === "fall" &&
    soldier.previousPosition &&
    !soldier.position
  ) {
    return interpolatePosition(
      soldier.previousPosition,
      fallTarget(model, soldier.previousPosition),
      progress,
    )
  }

  return soldier.position
}

const drawSoldier = (
  layer: PixiContainer,
  soldier: BoardSoldierDescriptor,
  model: ReplayBoardModel,
  width: number,
  height: number,
  onSelectSoldier: (soldierId: string) => void,
  progress: number,
) => {
  const renderPosition = renderSoldierPosition(soldier, model, progress)
  if (!renderPosition) {
    return
  }

  const projection = createProjector(model, width, height)
  const eased = easeOut(progress)
  const point = projection.point(renderPosition)
  const radius =
    projection.cellSize *
    (soldier.transition === "stone"
      ? lerp(0.33, 0.38, eased)
      : soldier.transition === "fall"
        ? lerp(0.33, 0.2, eased)
        : 0.33)
  const graphics = new Graphics()
  const alpha =
    soldier.transition === "fall" && soldier.status === "FALLEN"
      ? lerp(1, 0.18, eased)
      : 1
  graphics.alpha = alpha
  graphics.eventMode = "static"
  graphics.cursor = "pointer"
  graphics.on("pointertap", () => onSelectSoldier(soldier.id))
  graphics.setFillStyle({ color: colorValue(soldier.fill) })

  if (soldier.shape === "stone-diamond") {
    graphics.moveTo(point.x, point.y - radius)
    graphics.lineTo(point.x + radius, point.y)
    graphics.lineTo(point.x, point.y + radius)
    graphics.lineTo(point.x - radius, point.y)
    graphics.closePath()
    graphics.fill()
    graphics.setStrokeStyle({
      width: Math.max(3, projection.cellSize * 0.08),
      color: colorValue(soldier.ownerFill),
      alpha: 0.9,
    })
    graphics.moveTo(point.x, point.y - radius)
    graphics.lineTo(point.x + radius, point.y)
    graphics.lineTo(point.x, point.y + radius)
    graphics.lineTo(point.x - radius, point.y)
    graphics.closePath()
    graphics.stroke()
  } else {
    graphics.setStrokeStyle({
      width: Math.max(2, projection.cellSize * 0.045),
      color: 0xffffff,
      alpha: 0.9,
    })
    graphics.circle(point.x, point.y, radius)
    graphics.fill()
    graphics.stroke()
  }

  if (soldier.selected) {
    graphics.setStrokeStyle({
      width: Math.max(3, projection.cellSize * 0.055),
      color: 0x17201a,
      alpha: 0.86,
    })
    graphics.circle(point.x, point.y, radius + projection.cellSize * 0.11)
    graphics.stroke()
  }

  if (soldier.texture === "cracked") {
    graphics.setStrokeStyle({ width: 2, color: 0xffffff, alpha: 0.64 })
    graphics.moveTo(point.x - radius * 0.5, point.y - radius * 0.4)
    graphics.lineTo(point.x + radius * 0.4, point.y + radius * 0.3)
    graphics.moveTo(point.x + radius * 0.3, point.y - radius * 0.5)
    graphics.lineTo(point.x - radius * 0.2, point.y + radius * 0.5)
    graphics.stroke()
  }

  drawFacing(graphics, soldier, point, radius, progress)
  layer.addChild(graphics)

  if (radius >= 12) {
    const badge = new Text({
      text: soldier.shortLabel,
      style: new TextStyle({
        fill: "#ffffff",
        fontFamily: "Arial",
        fontSize: Math.max(10, projection.cellSize * 0.24),
        fontWeight: "700",
      }),
    })
    badge.alpha = alpha
    badge.anchor.set(0.5)
    badge.position.set(point.x, point.y)
    layer.addChild(badge)
  }

  if (soldier.transition === "fall" && progress > 0.72) {
    const marker = new Graphics()
    marker.setStrokeStyle({ width: 3, color: 0x6e5acb, alpha: 0.8 })
    marker.moveTo(point.x - radius, point.y - radius)
    marker.lineTo(point.x + radius, point.y + radius)
    marker.moveTo(point.x + radius, point.y - radius)
    marker.lineTo(point.x - radius, point.y + radius)
    marker.stroke()
    layer.addChild(marker)
  }
}

const drawCallout = (
  layer: PixiContainer,
  callout: BoardEventCalloutDescriptor | null,
  model: ReplayBoardModel,
  width: number,
  height: number,
  progress: number,
) => {
  if (!callout) {
    return
  }

  const projection = createProjector(model, width, height)
  const graphics = new Graphics()
  const center = {
    x: projection.originX + projection.boardWidth / 2,
    y: projection.originY + projection.boardHeight / 2,
  }
  const to = callout.to
    ? projection.point(callout.to)
    : callout.from
      ? projection.point(callout.from)
      : center
  const from = callout.from ? projection.point(callout.from) : to
  const color = colorValue(callout.color)
  const isDirectional =
    (callout.variant === "backstab" || callout.variant === "push") &&
    (from.x !== to.x || from.y !== to.y)

  // Put the arrowhead in the gap between the two pieces. The Soldier layer
  // sits above the markers to keep facing arrows and numbers unobscured.
  const cell = projection.cellSize
  graphics.setStrokeStyle({
    width: Math.max(2, cell * 0.08),
    color,
    alpha: 0.9,
  })
  if (isDirectional) {
    const angle = Math.atan2(to.y - from.y, to.x - from.x)
    const tipX = to.x - Math.cos(angle) * cell * 0.36
    const tipY = to.y - Math.sin(angle) * cell * 0.36
    const arrowSize = cell * 0.29
    graphics.moveTo(from.x, from.y)
    graphics.lineTo(tipX, tipY)
    graphics.stroke()
    graphics.setFillStyle({ color })
    graphics.moveTo(tipX, tipY)
    graphics.lineTo(
      tipX - Math.cos(angle - 0.65) * arrowSize,
      tipY - Math.sin(angle - 0.65) * arrowSize,
    )
    graphics.lineTo(
      tipX - Math.cos(angle + 0.65) * arrowSize,
      tipY - Math.sin(angle + 0.65) * arrowSize,
    )
    graphics.closePath()
    graphics.fill()
  } else {
    graphics.circle(to.x, to.y, cell * (1 + progress * 0.24))
    graphics.stroke()
  }
  layer.addChild(graphics)

  const label = new Text({
    text: callout.label,
    style: new TextStyle({
      fill: "#ffffff",
      fontFamily: "Arial",
      fontSize: Math.max(12, projection.cellSize * 0.22),
      fontWeight: "700",
    }),
  })
  const size = {
    width: Math.ceil(label.width) + 22,
    height: Math.ceil(label.height) + 12,
  }
  // Reserve both ends of an animation so the label stays still while
  // Soldiers move, including when a Push sends a Soldier off the board.
  const occupied = model.terrain.map(({ position }) =>
    projection.point(position),
  )
  for (const soldier of model.soldiers) {
    if (soldier.position) occupied.push(projection.point(soldier.position))
    if (soldier.previousPosition && soldier.motion !== "steady")
      occupied.push(projection.point(soldier.previousPosition))
  }
  const labelPoint = placeReplayCallout(
    isDirectional ? interpolatePosition(from, to, 0.5) : to,
    size,
    projection,
    occupied,
  )
  if (!labelPoint) {
    // On a full board, keep the marker and the event text in the inspector.
    label.destroy()
    return
  }
  graphics.setFillStyle({ color, alpha: 0.95 })
  graphics.roundRect(
    labelPoint.x - size.width / 2,
    labelPoint.y - size.height / 2,
    size.width,
    size.height,
    6,
  )
  graphics.fill()
  label.anchor.set(0.5)
  label.position.set(labelPoint.x, labelPoint.y)
  layer.addChild(label)
}

const renderBoard = (
  app: Application,
  assets: ArcadeAssets,
  options: Pick<
    ReplayBoardProps,
    "preset" | "look" | "data" | "selectedEvent" | "chance"
  >,
  model: ReplayBoardModel,
  onSelectSoldier: (soldierId: string) => void,
  progress: number,
  reaction?: Reaction,
) => {
  const width = app.renderer.width
  const height = app.renderer.height
  const root = new PixiContainer()
  if (options.preset === "Arcade") {
    drawArcade(
      root,
      assets,
      model,
      options.look,
      options.data.metadata.bottomPlayerId,
      options.selectedEvent.context.soldierId,
      createProjector(model, width, height),
      progress,
      (s) => renderSoldierPosition(s, model, progress),
      onSelectSoldier,
      options.chance,
      reaction,
    )
  } else {
    const graphics = new Graphics()

    drawGrid(graphics, model, width, height, progress)
    drawTerrain(graphics, model, width, height)
    root.addChild(graphics)

    const soldierLayer = new PixiContainer()
    for (const soldier of model.soldiers) {
      if (
        options.chance?.sweep?.includes(soldier.id) ||
        reaction?.actors.some((a) => a.id === soldier.id)
      )
        continue
      drawSoldier(
        soldierLayer,
        soldier,
        model,
        width,
        height,
        onSelectSoldier,
        progress,
      )
    }
    const callout = new PixiContainer()
    if (!options.chance?.sweep && !reaction)
      drawCallout(callout, model.callout, model, width, height, progress)
    root.addChild(callout)
    root.addChild(soldierLayer)
  }

  if (reaction)
    drawReaction(
      root,
      assets,
      model,
      options.look,
      options.data.metadata.bottomPlayerId,
      createProjector(model, width, height),
      progress,
      reaction,
      options.preset === "Arcade",
      onSelectSoldier,
    )
  if (options.chance?.sweep)
    drawSweep(
      root,
      assets,
      model,
      options.look,
      options.data.metadata.bottomPlayerId,
      createProjector(model, width, height),
      progress,
      options.chance,
      options.preset === "Arcade",
    )
  for (const child of app.stage.removeChildren()) {
    child.destroy({ children: true })
  }
  app.stage.addChild(root)
  // Service deferred Pixi housekeeping on redraw, including after an idle tab.
  if (!Ticker.system.started) Ticker.system.update()
  app.render()
}

export function ReplayBoard({
  cinematic,
  chance,
  preset,
  look,
  index,
  motion,
  interval,
  data,
  selectedSequence,
  selectedSoldierId,
  selectedEvent,
  preferredVictimId,
  scrubbing,
  onSelectSoldier,
}: ReplayBoardProps) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const appRef = useRef<Application | null>(null)
  const previous = useRef<{ data: ReplayReadyDto; index: number } | null>(null)
  const assets = useRef<ArcadeAssets | null>(null)
  const frameRef = useRef(0)
  const renderLatestRef = useRef<(() => void) | null>(null)
  const proofModel = buildReplayBoardModel(
    data,
    selectedSequence,
    selectedSoldierId,
    preferredVictimId,
  )
  const proofDimensions = boardDimensions(proofModel)
  const proofPositionStyle = (position: Position) => ({
    left: `${((position.x - proofModel.arenaBounds.minX + 0.5) / proofDimensions.columns) * 100}%`,
    top: `${((position.y - proofModel.arenaBounds.minY + 0.5) / proofDimensions.rows) * 100}%`,
  })

  useEffect(() => {
    const host = hostRef.current
    const canvas = canvasRef.current
    if (!host || !canvas) {
      return
    }

    let destroyed = false
    const app = new Application()
    // Resize the renderer before projecting the board, including layout-only
    // changes. A window resize can arrive before Pixi updates its dimensions.
    const redraw = () => {
      if (destroyed || !host.clientWidth || !host.clientHeight) return
      app.renderer.resize(host.clientWidth, host.clientHeight)
      window.cancelAnimationFrame(frameRef.current)
      renderLatestRef.current?.()
    }
    const observer = new ResizeObserver(redraw)

    const boot = async () => {
      // Strict Mode can dispose and remount this effect on the same canvas.
      // Let cleanup cancel the first init before Pixi owns a WebGL context.
      await Promise.resolve()
      if (destroyed) return
      const firstRenderer = Ticker.system.count === 0
      await app.init({
        autoStart: false,
        antialias: true,
        autoDensity: false,
        backgroundAlpha: 0,
        canvas,
        resolution: 1,
        width: host.clientWidth,
        height: host.clientHeight,
      })
      if (destroyed) {
        app.destroy({ removeView: false }, { children: true })
        return
      }
      // autoStart controls the application ticker. Pixi also registers two
      // system callbacks (scheduler and synthetic pointer motion). We use
      // static hit targets. Don't stop the clock if another renderer uses it.
      if (firstRenderer && Ticker.system.count === 2) Ticker.system.stop()
      assets.current = new ArcadeAssets()
      appRef.current = app
      app.canvas.setAttribute("aria-label", "Replay board canvas")
      observer.observe(host)
      redraw()
    }

    void boot()

    return () => {
      destroyed = true
      window.cancelAnimationFrame(frameRef.current)
      observer.disconnect()
      if (appRef.current === app) {
        appRef.current = null
        assets.current?.destroy()
        assets.current = null
        app.destroy({ removeView: false }, { children: true })
      }
      renderLatestRef.current = null
    }
  }, [])

  useEffect(() => {
    const model = buildReplayBoardModel(
      data,
      selectedSequence,
      selectedSoldierId,
      preferredVictimId,
    )
    const media = window.matchMedia("(prefers-reduced-motion: reduce)")
    const animate = canAnimate(
      data,
      previous.current?.data === data ? previous.current.index : null,
      index,
      motion,
      media.matches,
      scrubbing,
    )
    previous.current = { data, index }
    const reaction =
      cinematic && animate
        ? reactionFor(
            data.states[index - 1]?.board,
            model.board,
            selectedEvent,
            model.arenaBounds,
          )
        : undefined
    let duration = effectDuration(model, preset)
    if (reaction) duration = 820
    else if (chance?.sweep) duration = 1040
    else if (preset === "Arcade") {
      if (chance?.expired) duration = 820
      else if (chance?.escape) duration = 560
      else if (chance?.warning) duration = 640
    }
    if (!animate || (interval !== undefined && interval < 100)) duration = 0
    else if (interval !== undefined)
      duration = Math.min(duration, interval * 0.85)
    const start = window.performance.now()
    const draw = (finish = false) => {
      const app = appRef.current
      if (!app || !assets.current) return
      const progress =
        finish || !duration
          ? 1
          : Math.min(1, (window.performance.now() - start) / duration)
      renderBoard(
        app,
        assets.current,
        { preset, look, data, selectedEvent, chance },
        model,
        onSelectSoldier,
        progress,
        progress < 1 ? reaction : undefined,
      )
      app.canvas.dataset.animating = String(progress < 1)
      if (progress < 1)
        frameRef.current = window.requestAnimationFrame(() => draw())
    }
    const settle = () => {
      window.cancelAnimationFrame(frameRef.current)
      draw(true)
    }
    renderLatestRef.current = settle
    window.document.addEventListener("visibilitychange", settle)
    if (motion === "System") media.addEventListener("change", settle)
    draw()
    return () => {
      window.cancelAnimationFrame(frameRef.current)
      window.document.removeEventListener("visibilitychange", settle)
      media.removeEventListener("change", settle)
    }
  }, [
    cinematic,
    chance,
    preset,
    motion,
    look,
    interval,
    index,
    selectedEvent,
    data,
    onSelectSoldier,
    scrubbing,
    selectedSequence,
    selectedSoldierId,
    preferredVictimId,
  ])

  return (
    <div
      aria-label={`Replay board at sequence ${selectedSequence}, ${selectedEvent.type}`}
      className="replay-board-host"
      ref={hostRef}
      role="img"
    >
      <canvas aria-label="Replay board canvas" ref={canvasRef} />
      <div aria-hidden="true" className="replay-board-proof-layer">
        {proofModel.terrain.map((terrain) => (
          <span
            className="replay-board-proof-point terrain"
            data-testid={`replay-board-proof-terrain-${terrain.position.x}-${terrain.position.y}`}
            key={`terrain:${terrain.position.x}:${terrain.position.y}`}
            style={proofPositionStyle(terrain.position)}
          />
        ))}
        {proofModel.soldiers.map((soldier) =>
          soldier.position ? (
            <span
              className="replay-board-proof-point soldier"
              data-testid={`replay-board-proof-soldier-${soldier.id}`}
              key={`soldier:${soldier.id}`}
              style={proofPositionStyle(soldier.position)}
            />
          ) : null,
        )}
      </div>
      <p aria-live="polite" className="replay-board-status">
        Sequence {selectedSequence} · {selectedEvent.type}
      </p>
    </div>
  )
}
