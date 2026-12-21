import { z } from "zod"
import { PracticeInspectionRequest } from "./practice-inspection.js"
import { ChronicleEventTypeSchema } from "./schemas.js"

const n = z.number().int().nonnegative()
const { matchId, phase, round, activation, soldier, cycle } =
  PracticeInspectionRequest.shape
const context = {
  phase: phase.unwrap().max(100).optional(),
  round,
  activation,
  cycle,
}
const team = z.enum(["Blue", "Orange"])
const eventType = ChronicleEventTypeSchema.exclude([
  "STRATEGY_EVALUATED",
  "AWARENESS_GRID_OBSERVED",
  "ACTION_EMITTED",
  "RUNTIME_VIOLATION",
])
const action = z.enum(["MOVE", "TURN", "TURN_TO_STONE"])
const outcome = z.enum([
  "advanced",
  "returned",
  "blocked",
  "walked_off",
  "turned",
  "stoned",
])
export const replayPerspective = z.enum(["spectator", "bottom", "top"])
const direction = z.enum(["UP", "DOWN", "LEFT", "RIGHT"])
export const ReplayQuery = z.strictObject({
  perspective: replayPerspective.optional(),
  direction: direction.optional(),
  matchId,
  ...context,
  team: team.optional(),
  soldier,
  eventType: eventType.optional(),
  action: action.optional(),
  outcome: z.enum([...outcome.options, "failed"]).optional(),
  offset: n.max(999999),
  limit: n.min(1).max(24),
})
export type ReplayFilters = z.infer<typeof ReplayQuery>
export const ReplayPage = z.object({
  perspective: replayPerspective,
  matchId,
  total: n,
  offset: n,
  nextOffset: n.nullable(),
  events: z
    .array(
      z.object({
        ...context,
        sequence: n,
        before: n.nullable(),
        eventType,
        direction: direction.optional(),
        team: team.optional(),
        soldier,
        action: action.optional(),
        outcome: outcome.optional(),
        reason: z.string().max(64).optional(),
      }),
    )
    .max(24),
})
export type ReplayHit = z.infer<typeof ReplayPage>["events"][number]

export const DiagnosticRequest = z.strictObject({
  matchId,
  before: matchId.optional(),
})
export const DiagnosticPost = DiagnosticRequest.extend({
  report: z.literal("diagnostics"),
})
const measure = z.object({
  count: n.nullable(),
  known: n,
  total: n,
  first: n.nullable(),
})
const summary = z.object({
  matchId,
  coordinateMode: z.enum(["global-v1", "relative-v1"]),
  perspective: z.enum(["spectator", "bottom", "top"]),
  startingSide: z.enum(["top", "bottom"]),
  arena: z.string(),
  seed: z.string(),
  revisionId: z.string(),
  opponentRevisionId: z.string(),
  explicit: measure,
  filled: measure,
  delivered: measure,
  distinctSignals: measure.nullable(),
  commanderChanges: measure,
  soldierChanges: measure,
  withoutAdvance: measure,
  noCall: measure,
  cycles: z.array(z.object({ cycles: n, slots: n, first: n })).max(13),
})
const difference = z
  .object({
    ...context,
    kind: z.enum(["selection", "objective", "Action", "board"]),
    before: n,
    after: n,
  })
  .nullable()
export const PracticeReport = z.object({
  current: summary,
  earlier: summary.optional(),
  comparison: z
    .object({ decision: difference, board: difference, partial: z.boolean() })
    .optional(),
})
export type Diagnostics = z.infer<typeof PracticeReport>
