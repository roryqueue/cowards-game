import type { FullBoardSnapshot, JsonValue, Position } from "@cowards/spec"

type ReactionKind = "edge" | "backstab" | "voluntary"
type Actor = { id: string; role: ReactionKind | "shove"; direction: number }
export interface Reaction {
  kind: ReactionKind
  actors: Actor[]
  sign: Position
}

// Directions use the portable viewer's UP, RIGHT, DOWN, LEFT order. Read
// adjacent squares in the current camera, including at a corner of the rim.
export function reactionFor(
  before: FullBoardSnapshot | undefined,
  after: FullBoardSnapshot,
  event: { type: string; payload: JsonValue },
  arena: FullBoardSnapshot["bounds"],
): Reaction | undefined {
  const { type, payload: p } = event
  if (!before || !p || typeof p !== "object" || Array.isArray(p)) return
  const actors: Actor[] = []
  let speaker: Position | undefined
  const positions: Position[] = []
  const active = (id: unknown) =>
    before.soldiers.find((s) => s.id === id && s.status === "ACTIVE")?.position
  function add(kind: ReactionKind, id: unknown, from?: unknown) {
    const target = active(id)
    const status = kind === "edge" ? "FALLEN" : "STONE"
    if (
      typeof id !== "string" ||
      !target ||
      !after.soldiers.some((s) => s.id === id && s.status === status)
    )
      return
    const origin = kind === "voluntary" ? target : active(from)
    if (!origin) return
    const dx = target.x - origin.x,
      dy = target.y - origin.y
    if (kind !== "voluntary" && Math.abs(dx) + Math.abs(dy) !== 1) return
    let direction = dx === 1 ? 1 : dx === -1 ? 3 : dy === 1 ? 2 : 0
    if (kind === "voluntary") direction = target.x === arena.maxX ? 3 : 1
    if (kind === "edge") positions.push({ x: target.x + dx, y: target.y + dy })
    actors.push({ id, role: kind, direction })
    if (kind === "edge" && typeof from === "string")
      actors.push({ id: from, role: "shove", direction })
    speaker ??= kind === "backstab" ? origin : target
    positions.push(target, origin)
  }
  if (type === "PUSH_RESOLVED" && p.pushedOffBoard === true)
    add("edge", p.targetSoldierId, p.soldierId)
  if (type === "SOLDIER_STONED" && p.reason === "TURN_TO_STONE")
    add("voluntary", p.soldierId)
  if (type === "BACKSTAB_RESOLVED" && Array.isArray(p.pairs))
    for (const pair of p.pairs)
      if (pair && typeof pair === "object" && !Array.isArray(pair))
        add("backstab", pair.victimId, pair.attackerId)
  const anchor = speaker
  const kind = actors[0]?.role
  if (!anchor || !kind || kind === "shove") return
  // Reserve a single bubble for a whole boundary. Prefer clear space close
  // to the speaker, keeping the exchange itself visible even on a busy board.
  const radius = kind === "voluntary" ? 3.8 : 1.9
  const x = Math.max(
    arena.minX + radius,
    Math.min(anchor.x, arena.maxX - radius),
  )
  const rows = [-1, 1, -2, 2, -3, 3, -4, 4, -5, 5, -6, 6]
    .map((d) => anchor.y + d)
    .filter((y) => y >= arena.minY && y <= arena.maxY)
  const clear = (y: number, p: Position) =>
    p.y !== y || Math.abs(p.x - x) > radius + 0.5
  const safe = rows.filter((y) => positions.every((p) => clear(y, p)))
  const y =
    safe.find((y) =>
      before.soldiers.every((s) => !s.position || clear(y, s.position)),
    ) ??
    safe[0] ??
    rows[0] ??
    anchor.y
  return { kind, actors, sign: { x, y } }
}
