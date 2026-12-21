import { z } from "zod"
import type { JsonValue } from "./types.js"
import {
  LastActionSchema,
  SelectionFactsSchema,
  SoldierClockSchema,
  AuthorActionSchema,
  ActivationOrderSchema,
  CoveredAwarenessCellV1Schema,
  FullBoardSnapshotSchema,
  SoldierBrainResultSchema,
  StrategyResultSchema,
} from "./schemas.js"

const positive = z.number().int().positive()
const coordinate = {
  phase: positive,
  round: positive.max(4),
  activation: positive.max(8),
  soldier: z.string().regex(/^(bottom|top)-soldier-[1-8]$/),
}
const cycle = positive.max(12)
const sequence = z.number().int().nonnegative()
const matchId = z
  .string()
  .max(180)
  .regex(/^match:match-set:workshop:practice:[a-z0-9:-]+:\d+$/)
export const PracticeInspectionRequest = z.strictObject({
  ...z.object(coordinate).partial().shape,
  matchId,
  cycle: cycle.optional(),
  includeMemory: z.boolean().optional(),
  includeObjective: z.boolean().optional(),
})
export type InspectionRequest = z.infer<typeof PracticeInspectionRequest>

const slot = z.object({ ...coordinate, sequence })
// Omitted keys mean unavailable evidence. All JSON values, including null,
// are possible recorded values.
const memory = (schema: z.ZodType<JsonValue>) =>
  z.object({ before: schema.optional(), after: schema.optional() })
const names = z.array(coordinate.soldier).max(4).nullable()
const result = z.object({
  sequence,
  type: z.string(),
  reason: z.string().optional(),
  soldierId: z.string().optional(),
  targetSoldierId: z.string().optional(),
  advanceCredit: z.boolean().optional(),
  pushedOffBoard: z.boolean().optional(),
})
export const PracticeInspection = z.object({
  matchId,
  coordinateMode: z.enum(["global-v1", "relative-v1"]),
  perspective: z.enum(["spectator", "bottom", "top"]),
  startingSide: z.enum(["top", "bottom"]),
  revisionId: z.string(),
  opponentRevisionId: z.string(),
  arena: z.string(),
  seed: z.string(),
  slots: z.array(slot).max(100),
  selected: slot,
  selection: z.object({
    sequence: sequence.optional(),
    facts: SelectionFactsSchema.optional(),
    accepted: names,
    automatic: names,
    violation: z.string().optional(),
    strategyMemory: memory(
      StrategyResultSchema.shape.strategyMemory,
    ).optional(),
  }),
  objective: z.enum(["delivered", "absent", "unavailable", "no call"]),
  objectivePayload: ActivationOrderSchema.shape.objective,
  cycles: z
    .array(
      z.object({
        cycle,
        sequence,
        advanced: z.boolean(),
        action: AuthorActionSchema.optional(),
        violation: z.string().optional(),
        resolution: z.array(result),
        observation: z
          .object({
            hasAdvancedThisActivation: z.boolean().optional(),
            lastAction: LastActionSchema.optional(),
            activationMemory: memory(
              SoldierBrainResultSchema.shape.soldierMemory,
            ).optional(),
            clock: SoldierClockSchema.optional(),
            board: FullBoardSnapshotSchema,
            cells: z.array(CoveredAwarenessCellV1Schema).length(25).nullable(),
            soldierMemory: memory(
              SoldierBrainResultSchema.shape.soldierMemory,
            ).optional(),
          })
          .optional(),
      }),
    )
    .max(12),
  advanced: z.boolean(),
  end: z
    .object({
      sequence,
      reason: z.string(),
      consequence: z.string().optional(),
    })
    .nullable(),
})
export type ActivationInspection = z.infer<typeof PracticeInspection>

// The handoff is a deliberate disclosure of both private values. A public
// replay or a normal inspection never returns a runnable setup.
export const PracticeSetupRequest = z.strictObject({
  matchId,
  sequence,
  includeObjective: z.literal(true),
  includeMemory: z.literal(true),
})
export type PracticeSetupQuery = z.infer<typeof PracticeSetupRequest>
