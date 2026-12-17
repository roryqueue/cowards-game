import { z } from "zod"
import {
  DirectionSchema,
  PositionSchema,
  BoardBoundsSchema,
  AwarenessCellContentsSchema,
  LastActionSchema,
  SoldierStatusSchema,
} from "./schemas.js"
import {
  callbackVersions,
  coordinateModes,
  localOrderContracts,
  visibilityLabels,
  isLocalRevision,
} from "./local-settings.js"
import { INITIAL_BOUNDS, STRATEGY_SOURCE_BYTES } from "./constants.js"

const point = PositionSchema.strict()
const side = z.enum(["bottom", "top"])
const number = z.number().int().min(1).max(8)
const piece = z.strictObject({
  side,
  number,
  status: SoldierStatusSchema,
  position: point.nullable(),
  facing: DirectionSchema.nullable(),
  lastSuccessfulMoveDirection: DirectionSchema.nullable().default(null),
})
const edit = z.strictObject({
  index: z.number().int().min(0).max(24),
  contents: AwarenessCellContentsSchema.or(z.literal("UNKNOWN")),
  facing: DirectionSchema.optional(),
})
// Leave JSON values opaque on the wire. The engine validates the actual
// observation (including memory and objective byte limits) before admission.
const common = z.strictObject({
  side: side.default("bottom"),
  initialInitiative: z.enum(["first", "second"]).default("first"),
  phaseNumber: z.number().int().min(1).max(6).default(1),
  roundNumber: z
    .union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)])
    .default(1),
  bounds: BoardBoundsSchema.strict().default(INITIAL_BOUNDS),
  terrainStones: z.array(point).max(144).default([]),
  soldiers: z
    .array(piece)
    .max(16)
    .optional()
    .describe(
      "Omit for Smoke. When supplied, unlisted Soldiers are FALLEN. Spectator coordinates.",
    ),
})
export const PlaygroundSetup = z.discriminatedUnion("method", [
  common.extend({
    method: z.literal("selectActivations"),
    strategyMemory: z.unknown().optional(),
  }),
  common.extend({
    method: z.literal("soldierBrain"),
    soldier: number.default(1),
    // Preset opponents in the isolated league runner use the duel seat ID.
    selfOwner: z.enum(["player:duel:a", "player:workshop-local"]).optional(),
    cycleIndex: z.number().int().min(0).max(11).default(0),
    hasAdvancedThisActivation: z.boolean().default(false),
    objective: z.unknown().optional(),
    soldierMemory: z.unknown().optional(),
    activationMemory: z.unknown().optional(),
    lastAction: LastActionSchema.optional(),
    syntheticCells: z
      .array(edit)
      .min(1)
      .max(25)
      .optional()
      .describe(
        "Override individual cells in callback coordinates, row-major 0–24. Synthetic input only.",
      ),
  }),
])
export const playgroundSource = z
  .string()
  .min(1)
  .max(STRATEGY_SOURCE_BYTES)
  .refine((s) => new TextEncoder().encode(s).length <= STRATEGY_SOURCE_BYTES)
export const PlaygroundDraft = z.strictObject({
  callbacks: z.enum(callbackVersions).default("author-v1"),
  coordinateMode: z.enum(coordinateModes).default("relative-v1"),
  orderContract: z.enum(localOrderContracts).default("structured-v1"),
  visibility: z
    .enum(Object.keys(visibilityLabels) as (keyof typeof visibilityLabels)[])
    .default("stone-cover-v1"),
  sourceFormat: z
    .enum(["typescript", "python", "rust", "zig"])
    .default("typescript"),
  source: playgroundSource,
})
export const PlaygroundRequest = z
  .strictObject({
    setup: PlaygroundSetup,
    preview: z.boolean().default(false),
    draft: PlaygroundDraft.optional(),
    revisionId: z.string().refine(isLocalRevision).optional(),
  })
  .refine((r) => !!r.draft !== !!r.revisionId)
export const PlaygroundResult = z.strictObject({
  status: z.enum([
    "preview",
    "valid",
    "invalid_setup",
    "strategy_violation",
    "timeout",
    "system_failure",
  ]),
  message: z.string().optional(),
  synthetic: z.boolean().optional(),
  input: z.record(z.string(), z.unknown()).optional(),
  raw: z.unknown().optional(),
})
export type PlaygroundPosition = z.output<typeof PlaygroundSetup>
export type PlaygroundProgram = z.output<typeof PlaygroundDraft>
export type PlaygroundReply = z.output<typeof PlaygroundResult>
