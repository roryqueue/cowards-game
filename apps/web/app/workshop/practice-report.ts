import { isDeepStrictEqual as equal } from "node:util"
import {
  PracticeReport,
  revisionCallbacks,
  revisionCoordinates,
  revisionOrders,
  revisionVisibility,
  StructuredObjectiveV1Schema,
  type Diagnostics,
} from "@cowards/spec"
import type { parsePracticeChronicle } from "../matches/replay-ready.js"
import type { ReplayTimelineEntryDto as Event } from "../matches/types.js"
import { commander, object, practiceEvidence } from "./activation-inspection.js"

type Stored = ReturnType<typeof parsePracticeChronicle>
type Summary = Diagnostics["current"]
type Metric = Summary["explicit"]
type Comparison = NonNullable<Diagnostics["comparison"]>
type Kind = NonNullable<Comparison["decision"]>["kind"]
const metric = (): Metric => ({ known: 0, total: 0, count: 0, first: null })
function observe(m: Metric, yes: boolean | undefined, sequence: number) {
  m.total++
  if (yes === undefined) {
    if (!m.known) m.count = null
    return
  }
  m.known++
  m.count ??= 0
  if (yes) {
    m.count++
    m.first ??= sequence
  }
}

type Point = { kind: Kind; event: Event; value: unknown }
function summarize(stored: Stored, author: string) {
  const facts = practiceEvidence(stored, author)
  if (!facts) throw Error("Missing practice evidence")
  const { data, own, orders, memory, evidence } = facts
  const { metadata, timeline, states } = data
  const { seed, strategyRevisionIds: ids } = stored.artifact.reproducibility
  const top = metadata.topPlayerId === author
  const revisionId = ids[top ? 1 : 0]!
  const summary: Summary = {
    coordinateMode: revisionCoordinates(revisionId),
    perspective:
      revisionCoordinates(revisionId) === "global-v1"
        ? "spectator"
        : top
          ? "top"
          : "bottom",
    matchId: metadata.matchId,
    startingSide: top ? "top" : "bottom",
    arena: metadata.arenaVariantId,
    revisionId,
    opponentRevisionId: ids[top ? 0 : 1]!,
    seed,
    explicit: metric(),
    filled: metric(),
    delivered: metric(),
    distinctSignals:
      revisionOrders(revisionId) === "structured-v1" ? metric() : null,
    commanderChanges: metric(),
    soldierChanges: metric(),
    withoutAdvance: metric(),
    noCall: metric(),
    cycles: [],
  }
  const signals = new Set<number>()
  const decisions: Point[] = []
  const groups = new Map<string, Event[]>()
  const cycles = new Map<number, Summary["cycles"][number]>()
  const rounds = timeline.filter((e) => e.type === "ROUND_STARTED")
  for (const e of own) {
    const id = e.context.activationId
    if (id) {
      if (!groups.has(id)) groups.set(id, [])
      groups.get(id)!.push(e)
    }
    if (commander(e)) {
      const { before, after } = memory(e, e, "strategyMemory")
      const anchor = rounds.find(
        (r) =>
          r.context.phaseNumber === e.context.phaseNumber &&
          r.context.roundNumber === e.context.roundNumber,
      )
      observe(
        summary.commanderChanges,
        changed(before, after),
        anchor?.sequence ?? 0,
      )
    }
  }
  for (const group of groups.values()) {
    const start = group.find((e) => e.type === "ACTIVATION_STARTED")
    if (!start) continue
    const { sequence, context: c } = start
    const { accepted, peers } = orders(c.phaseNumber!, c.roundNumber!)
    const explicit =
      accepted === null ? undefined : peers.indexOf(c.soldierId!) < accepted
    observe(summary.explicit, explicit, sequence)
    observe(
      summary.filled,
      explicit === undefined ? undefined : !explicit,
      sequence,
    )
    decisions.push({
      kind: "selection",
      event: start,
      value: { soldier: c.soldierId, explicit },
    })
    const starts = group.filter((e) => e.type === "CYCLE_STARTED")
    const bucket = cycles.get(starts.length) ?? {
      cycles: starts.length,
      slots: 0,
      first: sequence,
    }
    bucket.slots++
    cycles.set(starts.length, bucket)
    const calls = group.filter((e) => e.type === "AWARENESS_GRID_OBSERVED")
    observe(summary.noCall, !calls.length, sequence)
    const close = group.find((e) => e.type === "ACTIVATION_ENDED")
    // A Match can end while selected slots are still open. Count only
    // closed, called Activations in the no-Advance denominator.
    if (close && calls.length)
      observe(
        summary.withoutAdvance,
        !group.some(
          (e) =>
            e.type === "MOVE_ADVANCED" &&
            object(e.payload).advanceCredit !== false,
        ),
        close.sequence,
      )
    const first = calls[0]
    if (!first) continue
    const delivery = evidence(first)
    const has = object(delivery.objectiveRef).hasObjective
    const anchor = starts[0] ?? start
    observe(
      summary.delivered,
      typeof has === "boolean" ? has : undefined,
      anchor.sequence,
    )
    decisions.push({
      kind: "objective",
      event: anchor,
      value:
        has === false
          ? { present: false }
          : has === true && delivery.objectivePayload !== undefined
            ? { present: true, value: delivery.objectivePayload }
            : undefined,
    })
    if (summary.distinctSignals && has !== false) {
      const parsed = StructuredObjectiveV1Schema.safeParse(
        delivery.objectivePayload,
      )
      const signal =
        has === true && parsed.success ? parsed.data.signal : undefined
      observe(
        summary.distinctSignals,
        signal === undefined ? undefined : !signals.has(signal),
        anchor.sequence,
      )
      if (signal !== undefined) signals.add(signal)
    }
    for (const call of calls) {
      const layer = group.filter(
        (e) => e.context.cycleIndex === call.context.cycleIndex,
      )
      const returned = layer.find(
        (e) => e.type === "ACTION_EMITTED" || e.type === "RUNTIME_VIOLATION",
      )
      const { before, after } = memory(call, returned, "soldierMemory")
      const cycle = layer.find((e) => e.type === "CYCLE_STARTED") ?? start
      observe(summary.soldierChanges, changed(before, after), cycle.sequence)
      if (returned?.type === "ACTION_EMITTED") {
        const resolved = layer.find(
          (e) => e.sequence > returned.sequence && e.privacy === "public",
        )
        decisions.push({
          kind: "Action",
          event: resolved ?? cycle,
          value:
            evidence(returned).waited === true
              ? { type: "WAIT" }
              : object(returned.payload).action,
        })
      }
    }
  }
  summary.cycles = [...cycles.values()].sort((a, b) => a.cycles - b.cycles)
  decisions.sort((a, b) => a.event.sequence - b.event.sequence)

  // Compare public positions at equivalent game boundaries. Fold a Push
  // and its Advance into one Action, preserving the first changed frame.
  const boards = new Map<string, Point>()
  for (const e of timeline) {
    if (e.privacy !== "public") continue
    const { type, context: c } = e
    // A Cycle-start Backstab can precede the Soldier's Action.
    // Give it its own checkpoint so it cannot hide the resolution.
    if (type === "SOLDIER_STONED" && object(e.payload).reason === "BACKSTAB")
      continue
    const stage =
      type === "BACKSTAB_RESOLVED"
        ? String(object(e.payload).boundary)
        : c.cycleIndex !== undefined &&
            type !== "CYCLE_STARTED" &&
            type !== "CYCLE_ENDED" &&
            type !== "ACTIVATION_SKIPPED"
          ? "resolution"
          : type === "SOLDIER_STONED"
            ? "ACTIVATION_ENDED"
            : type
    const key = contextKey(e, stage)
    if (!boards.has(key))
      boards.set(key, {
        kind: "board",
        event: e,
        value: states[e.sequence]!.board,
      })
  }
  return { summary, decisions, boards }
}

function changed(before: unknown, after: unknown) {
  return before === undefined || after === undefined
    ? undefined
    : !equal(before, after)
}
function contextKey({ context: c }: Event, stage: string) {
  return [
    c.phaseNumber,
    c.roundNumber,
    c.activationIndex,
    c.cycleIndex,
    stage,
  ].join("/")
}
function difference(a: Point, b: Point) {
  const c = a.event.context
  return {
    kind: a.kind,
    before: a.event.sequence,
    after: b.event.sequence,
    phase: c.phaseNumber,
    round: c.roundNumber,
    activation:
      c.activationIndex === undefined ? undefined : c.activationIndex + 1,
    cycle: c.cycleIndex === undefined ? undefined : c.cycleIndex + 1,
  }
}
type Analysis = ReturnType<typeof summarize>
function compare(a: Analysis, b: Analysis): Comparison {
  const x = a.summary,
    y = b.summary
  if (
    !x.opponentRevisionId ||
    x.opponentRevisionId !== y.opponentRevisionId ||
    x.startingSide !== y.startingSide ||
    x.arena !== y.arena ||
    x.seed !== y.seed ||
    revisionCallbacks(x.revisionId) !== revisionCallbacks(y.revisionId) ||
    revisionCoordinates(x.revisionId) !== revisionCoordinates(y.revisionId) ||
    revisionOrders(x.revisionId) !== revisionOrders(y.revisionId) ||
    revisionVisibility(x.revisionId) !== revisionVisibility(y.revisionId)
  )
    throw Error("Unmatched practice")
  const result: Comparison = { decision: null, board: null, partial: false }
  const index = new Map(
    b.decisions.map((p) => [contextKey(p.event, p.kind), p]),
  )
  for (const p of a.decisions) {
    const q = index.get(contextKey(p.event, p.kind))
    if (!q || p.value === undefined || q.value === undefined) {
      result.partial = true
      continue
    }
    if (p.kind === "selection") {
      const left = p.value as { explicit?: boolean },
        right = q.value as { explicit?: boolean }
      if (left.explicit === undefined || right.explicit === undefined) {
        result.partial = true
        if (p.event.context.soldierId === q.event.context.soldierId) continue
      }
    }
    if (!equal(p.value, q.value)) {
      result.decision = difference(p, q)
      break
    }
  }
  if (!result.decision && a.decisions.length !== b.decisions.length)
    result.partial = true
  for (const [key, p] of a.boards) {
    const q = b.boards.get(key)
    if (q && !equal(p.value, q.value)) {
      result.board = difference(p, q)
      break
    }
  }
  return result
}

// Only return bounded counters and public anchors. Never serialize analysis
// objects, which include the private values needed for equality checks.
export function practiceReport(
  current: Stored,
  author: string,
  earlier?: Stored,
) {
  if (
    earlier &&
    (earlier.metadata.topPlayerId !== current.metadata.topPlayerId ||
      earlier.metadata.bottomPlayerId !== current.metadata.bottomPlayerId)
  )
    throw Error("Unmatched seats")
  const b = summarize(current, author)
  if (!earlier) return PracticeReport.parse({ current: b.summary })
  const a = summarize(earlier, author)
  return PracticeReport.parse({
    current: b.summary,
    earlier: a.summary,
    comparison: compare(a, b),
  })
}
