import {
  revisionCoordinates,
  revisionCallbacks,
  revisionOrders,
  revisionVisibility,
} from "@cowards/spec/local-settings"
import { soloInitiative } from "@cowards/spec"
import { soloOpponentId } from "../../lib/solo-seats.js"
import { opponentCode } from "./solo-compatibility.js"
import type { candidateBook } from "./server.js"
import type { WorkshopOpponentSummary } from "./types.js"

type Row = Awaited<ReturnType<typeof candidateBook>>[number]
function start(
  row: Row,
  opponents: WorkshopOpponentSummary[],
  ids: Set<string>,
) {
  const { id, side, opponentRevisionId, seed, arenaId, opponent, matchId } = row
  if (
    !matchId ||
    !["arena:smoke:v1", "arena:standard-cross:v1"].includes(arenaId)
  )
    return null
  const code = opponentCode(id, opponentRevisionId, opponent)
  if (!code) return null
  const opponentId = soloOpponentId(opponent, opponentRevisionId)
  const available =
    opponents.some((o) => o.id === opponentId && o.revisionId === code) ||
    ids.has(opponentId)
  try {
    return {
      matchId,
      seed,
      opponentRevisionId,
      opponentCoordinates: revisionCoordinates(opponentRevisionId),
      available,
      arena:
        arenaId === "arena:smoke:v1"
          ? ("smoke" as const)
          : ("standard-cross" as const),
      opponent: opponentId.replace(/^opponent:/, ""),
      startingSide: side,
      initialInitiative: soloInitiative(side, seed),
    }
  } catch {
    return null
  }
}
export function candidates(rows: Row[], opponents: WorkshopOpponentSummary[]) {
  const ids = new Set(rows.map((r) => r.id))
  const groups = new Map<string, Row[]>()
  for (const row of rows) {
    const group = groups.get(row.id) ?? []
    group.push(row)
    groups.set(row.id, group)
  }
  const items = [...groups.values()].map((group) => {
    const { id, label, sourceHash } = group[0]!
    const starts = group.flatMap((r) => start(r, opponents, ids) ?? [])
    return {
      revisionId: id,
      label,
      sourceHash,
      callbacks: revisionCallbacks(id),
      coordinateMode: revisionCoordinates(id),
      orderContract: revisionOrders(id),
      visibility: revisionVisibility(id),
      tested: starts.length > 0,
      starts,
      missingEvidence:
        group.some((r) => r.matchId) && starts.length < group.length,
    }
  })
  return {
    selected: rows.find((r) => r.selected)?.id ?? null,
    candidates: items,
  }
}
export type CandidateBook = ReturnType<typeof candidates>
