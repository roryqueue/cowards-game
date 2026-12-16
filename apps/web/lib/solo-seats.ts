import type { PlayerSide } from "@cowards/spec"

export const LOCAL_WORKSHOP_PLAYER_ID = "player:workshop-local"

export function soloColor(side: string): "Orange" | "Blue" {
  return side === "top" ? "Orange" : "Blue"
}

// Solo history and Chronicle revisions are ordered by board position.
export function soloSeat(match: {
  bottomPlayerId: string
  topPlayerId: string
}) {
  const top = match.topPlayerId === LOCAL_WORKSHOP_PLAYER_ID
  const side: PlayerSide = top ? "top" : "bottom"
  const opponent = top ? match.bottomPlayerId : match.topPlayerId
  if (
    (!top && match.bottomPlayerId !== LOCAL_WORKSHOP_PLAYER_ID) ||
    !["player:opponent:cautious", "player:opponent:reckless"].includes(opponent)
  )
    throw new Error("Mismatched local Workshop Match.")
  return {
    side,
    opponent,
    team: soloColor(side),
    localIndex: top ? 1 : 0,
    opponentIndex: top ? 0 : 1,
  }
}
