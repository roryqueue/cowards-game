import {
  localRevisionModifiers,
  PERSONAL_OPPONENT,
  isLocalRevision,
  revisionOrders,
  revisionCallbacks,
  revisionCoordinates,
  revisionVisibility,
} from "@cowards/spec/local-settings"
import { soloSeat } from "../../lib/solo-seats.js"
import type { SoloRun, WorkshopOpponentSummary } from "./types.js"

// Solo opponents use the same source under different local settings. Only
// remove the prefix appropriate to the other seat of this particular Match.
export function opponentCode(
  revision: string,
  opponentRevision?: string,
  player?: string,
) {
  if (player === PERSONAL_OPPONENT)
    return isLocalRevision(opponentRevision) &&
      revisionOrders(revision) === revisionOrders(opponentRevision) &&
      revisionVisibility(revision) === revisionVisibility(opponentRevision)
      ? opponentRevision
      : null
  if (
    player &&
    !["player:opponent:cautious", "player:opponent:reckless"].includes(player)
  )
    return null
  const prefix =
    "strategy-revision:" +
    localRevisionModifiers(
      revisionOrders(revision),
      revisionVisibility(revision),
    )
  if (!opponentRevision?.startsWith(prefix)) return null
  const digest = opponentRevision.slice(prefix.length)
  return /^[0-9a-f]{64}$/.test(digest) ? "strategy-revision:" + digest : null
}

export function previousSolo(run: SoloRun, earlier: SoloRun[]) {
  const { summary, revisionId, arena } = run
  const match = summary.matches[0]
  const code = opponentCode(
    revisionId,
    summary.opponentRevisionId,
    match && soloSeat(match).opponent,
  )
  if (
    !match?.hasReplay ||
    !code ||
    !summary.seed ||
    !summary.initialInitiative ||
    summary.status !== "complete"
  )
    return
  let crossSetting: SoloRun | undefined
  for (const other of earlier) {
    const prior = other.summary.matches[0]
    if (
      !prior?.hasReplay ||
      other.summary.status !== "complete" ||
      other.arena !== arena ||
      summary.seed !== other.summary.seed ||
      summary.initialInitiative !== other.summary.initialInitiative ||
      other.revisionId === revisionId ||
      revisionCallbacks(other.revisionId) !== revisionCallbacks(revisionId) ||
      revisionCoordinates(other.revisionId) !==
        revisionCoordinates(revisionId) ||
      prior.bottomPlayerId !== match.bottomPlayerId ||
      prior.topPlayerId !== match.topPlayerId ||
      opponentCode(
        other.revisionId,
        other.summary.opponentRevisionId,
        soloSeat(prior).opponent,
      ) !== code
    )
      continue
    // Equal validated opponent IDs also imply equal orders and visibility.
    if (summary.opponentRevisionId === other.summary.opponentRevisionId)
      return other
    crossSetting ??= other
  }
  return crossSetting
}

export function rematchNotice(
  run: SoloRun,
  opponents: WorkshopOpponentSummary[],
) {
  const match = run.summary.matches[0]
  const player = match && soloSeat(match).opponent
  const current = opponents.find((o) => "player:" + o.id === player)
  const code = opponentCode(
    run.revisionId,
    run.summary.opponentRevisionId,
    player,
  )
  if (player === PERSONAL_OPPONENT && code) return ""
  if (!current || !code)
    return "The recorded opponent is unknown. Play both revisions against the same opponent to compare them."
  if (code !== current.revisionId)
    return `You’ll face a different ${current.label} Strategy. Play both revisions against this opponent to compare them.`
  return ""
}
