import type { MatchSprites, SpriteChoice } from "@cowards/spec/local-sprites"
import { practiceOpponents, PERSONAL_OPPONENT } from "@cowards/spec"
import type { ReplayReadyDto } from "../../types.js"
import type { ReplayBoardModel } from "./replay-board-model.js"

export type Preset = "Classic" | "Arcade"
export type Motion = "System" | "On" | "Off"
export type TeamArt = "rook" | "fox"
export type Environment = "foundry" | "garden"
export interface Team {
  name: string
  custom?: Extract<SpriteChoice, { set: unknown }>
  art: TeamArt
  side: "Blue" | "Orange"
}
export interface Presentation {
  arena: string
  environment: Environment | null
  bottom: Team
  top: Team
}

export function costume(
  choice: SpriteChoice | null | undefined,
  fallback: TeamArt,
) {
  if (choice && "set" in choice) return { art: fallback, custom: choice }
  return { art: choice && choice.id !== "auto" ? choice.id : fallback }
}

export function presentation(
  metadata: ReplayReadyDto["metadata"],
  sample: boolean,
  seats?: { bottom: string; top: string } | null,
  sprites?: MatchSprites | null,
): Presentation {
  const id = metadata.arenaVariantId
  const environment =
    id === "arena:smoke:v1"
      ? "foundry"
      : id === "arena:standard-cross:v1"
        ? "garden"
        : null
  const name = (player: string) =>
    player === PERSONAL_OPPONENT
      ? "Saved revision"
      : practiceOpponents.find(
          ({ slug }) => player === "player:opponent:" + slug,
        )?.label
  // Keep the same costume when a pair changes seats. Side always determines
  // the palette and foot marker. Practice has no public author label.
  const swap = seats
    ? seats.bottom > seats.top
    : !!name(metadata.bottomPlayerId)
  return {
    environment,
    arena:
      environment === "foundry"
        ? "Smoke"
        : environment === "garden"
          ? "Standard Cross"
          : "Arena",
    bottom: {
      side: "Blue",
      name: seats
        ? "@" + seats.bottom
        : sample
          ? "Vanguard Pressure"
          : (name(metadata.bottomPlayerId) ?? "Blue squad"),
      ...costume(sprites?.bottom, swap ? "fox" : "rook"),
    },
    top: {
      side: "Orange",
      name: seats
        ? "@" + seats.top
        : (name(metadata.topPlayerId) ?? "Orange squad"),
      ...costume(sprites?.top, swap ? "rook" : "fox"),
    },
  }
}
export function resolvePreset(value: unknown, look: Presentation): Preset {
  return value === "Arcade" &&
    look.environment &&
    look.bottom.art &&
    look.top.art
    ? "Arcade"
    : "Classic"
}

export const effects = {
  steady: 0,
  move: 225,
  turn: 160,
  pushed: 310,
  fall: 400,
  stone: 380,
  backstab: 460,
  blocked: 205,
  contraction: 530,
}
const arcadeEffects = { ...effects, stone: 620, backstab: 760 }

export function effectDuration(
  model: ReplayBoardModel,
  preset: Preset = "Classic",
) {
  const durations = preset === "Arcade" ? arcadeEffects : effects
  if (model.bounds.contractionActive) return effects.contraction
  if (model.callout?.variant === "blocked") return effects.blocked
  return Math.max(0, ...model.soldiers.map((s) => durations[s.motion]))
}

export function canAnimate(
  data: ReplayReadyDto,
  from: number | null,
  to: number,
  motion: Motion,
  reduced: boolean,
  scrubbing: boolean,
) {
  if (
    from === null ||
    to <= from ||
    scrubbing ||
    motion === "Off" ||
    (motion === "System" && reduced)
  )
    return false
  // Skip idle lifecycle entries only. A seek across a board change is a cut.
  if (to === from + 1) return true
  const a = data.states[from]?.board
  if (!a || to - from > 16) return false
  for (let i = from + 1; i < to; i++) {
    const b = data.states[i]!.board
    if (
      b !== a &&
      (b.bounds.minX !== a.bounds.minX ||
        b.bounds.maxX !== a.bounds.maxX ||
        b.bounds.minY !== a.bounds.minY ||
        b.bounds.maxY !== a.bounds.maxY ||
        b.soldiers.some((s, j) => {
          const p = a.soldiers[j]
          return (
            s.id !== p?.id ||
            s.status !== p.status ||
            s.facing !== p.facing ||
            s.position?.x !== p.position?.x ||
            s.position?.y !== p.position?.y
          )
        }))
    )
      return false
  }
  return true
}
