import {
  localRevisionModifiers,
  revisionOrders,
  revisionVisibility,
} from "@cowards/spec/local-settings"
import type { SoloRun, WorkshopOpponentSummary } from "./types.js"

// Solo opponents use the same source under different local settings. Only
// remove the prefix appropriate to the other seat of this particular Match.
export function opponentCode(revision: string, opponentRevision?: string) {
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
  const code = opponentCode(revisionId, summary.opponentRevisionId)
  if (!match || !code || summary.status !== "complete") return
  let crossSetting: SoloRun | undefined
  for (const other of earlier) {
    const prior = other.summary.matches[0]
    if (
      !prior?.hasReplay ||
      other.summary.status !== "complete" ||
      other.arena !== arena ||
      other.revisionId === revisionId ||
      prior.bottomPlayerId !== match.bottomPlayerId ||
      prior.topPlayerId !== match.topPlayerId ||
      opponentCode(other.revisionId, other.summary.opponentRevisionId) !== code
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
  const player = run.summary.matches[0]?.topPlayerId
  const current = opponents.find((o) => "player:" + o.id === player)
  const code = opponentCode(run.revisionId, run.summary.opponentRevisionId)
  if (!current || !code)
    return "The recorded opponent version is unknown. New solo Matches use the current trained opponent."
  if (code !== current.revisionId)
    return `This replay used an older version of ${current.label}. You’ll face the current trained ${current.label}. Matches against these two versions can’t be compared.`
  return ""
}
