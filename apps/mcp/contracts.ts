import { z } from "zod"
import {
  ReplayQuery,
  replayPerspective,
  callbackVersions,
  revisionCallbacks,
  coordinateModes,
  revisionCoordinates,
  DiagnosticRequest,
  FullBoardSnapshotSchema,
  PositionSchema,
  WorkshopTestSummarySchema,
  StrategyRevisionValidationReportSchema,
} from "@cowards/spec"
import {
  localOrderContracts,
  revisionOrders,
  revisionVisibility,
  visibilityLabels,
} from "@cowards/spec/local-settings"

export {
  PracticeSetupRequest,
  PlaygroundSetup,
  PlaygroundDraft,
  PlaygroundResult,
} from "@cowards/spec"
export const setupHelp =
  "Build private playground arguments from your completed practice. Pass an own Cycle start or Action resolution sequence and explicitly allow both memory and objective. Returns setup, revisionId and preview:true. Pass directly to playground or edit first. No evaluation."
export const playgroundHelp =
  "Preview the exact input with preview:true or privately evaluate one selectActivations or soldierBrain callback. setup needs method only for Smoke. Positions use spectator coordinates, objective, lastAction and syntheticCells use program coordinates. No Match, save or fielding."
const text = z.string()
const count = z.number().int().nonnegative()
export const language = z.enum(["typescript", "python", "rust", "zig"])
export const orders = z.enum(localOrderContracts)
export const visibility = z.enum(Object.keys(visibilityLabels))
export const coordinateMode = z.enum(coordinateModes)
export const callbacks = z.enum(callbackVersions)
export const settings = {
  callbacks: callbacks.default("author-v1"),
  coordinateMode: coordinateMode.default("relative-v1"),
  sourceFormat: language.default("typescript"),
  orderContract: orders.default("structured-v1"),
  visibility: visibility.default("stone-cover-v1"),
}
export const revisionId = text.regex(
  /^strategy-revision:workshop:(typescript|python|rust|zig):(?:author-v1:)?(?:relative-v1:)?(?:structured-v1:)?(?:(?:stone|full)-cover-v1:)?[a-f0-9]{64}$/,
)
export const matchSetId = text
  .max(160)
  .regex(/^match-set:workshop:practice:[a-z0-9:-]+$/)
export const matchId = text
  .max(180)
  .regex(/^match:match-set:workshop:practice:[a-z0-9:-]+:\d+$/)
export const roomId = z.uuid()
export const initialInitiative = z.enum(["first", "second"])
export const startingSide = z.enum(["bottom", "top"])
export const arena = z.enum(["smoke", "standard-cross"])
export const candidateBook = z.object({
  selected: revisionId.nullable(),
  candidates: z.array(
    z.object({
      revisionId,
      label: text,
      sourceHash: text,
      callbacks,
      coordinateMode,
      orderContract: orders,
      visibility,
      tested: z.boolean(),
      missingEvidence: z.boolean(),
      starts: z.array(
        z.object({
          matchId,
          seed: text,
          opponentRevisionId: text,
          opponentCoordinates: coordinateMode,
          available: z.boolean(),
          arena,
          opponent: text,
          startingSide,
          initialInitiative,
        }),
      ),
    }),
  ),
})
export const guide = z.object({
  handle: text,
  ranked: z.literal(false),
  defaults: z.object({
    callbacks,
    orderContract: orders,
    visibility,
    coordinateMode,
  }),
  coordinateModes: z.array(coordinateMode),
  languages: z.array(language),
  orderContracts: z.array(orders),
  visibility: z.record(text, text),
  arenas: z.array(arena),
  soloOpponents: z.array(text),
  seriesOpponents: z.array(z.object({ slug: text, label: text })),
  series: text,
  rules: text,
})
export const starter = z.object({
  callbacks,
  coordinateMode,
  source: text,
  sourceFormat: language,
  orderContract: orders,
  visibility,
  label: text,
})
export const revision = z
  .object({
    id: revisionId,
    sourceFormat: language,
    sourceHash: text,
    sourceBytes: count,
    label: text.optional(),
    notes: text.optional(),
    createdAt: text,
    valid: z.boolean(),
  })
  .transform((r) => ({
    ...r,
    callbacks: revisionCallbacks(r.id),
    coordinateMode: revisionCoordinates(r.id),
    orderContract: revisionOrders(r.id),
    visibility: revisionVisibility(r.id),
  }))
export const checked = z.object({
  validation: StrategyRevisionValidationReportSchema,
  checker: z.object({ status: text }),
})
export const saved = z.object({
  ok: z.literal(true),
  revision,
  validation: StrategyRevisionValidationReportSchema,
})

const condition = z.object({
  opponent: text,
  opponentRevisionId: text,
  side: text,
  first: z.boolean(),
  review: z
    .object({
      backstabs: count,
      falls: count,
      chosenStone: count,
      noAdvance: count,
      violations: count,
      firstSequence: count,
    })
    .nullable(),
})
function withMode<T extends { revisionId?: string | undefined }>(item: T) {
  return item.revisionId
    ? { ...item, coordinateMode: revisionCoordinates(item.revisionId) }
    : item
}
export const run = WorkshopTestSummarySchema.extend({
  startingSide: startingSide.optional(),
  initialInitiative: initialInitiative.optional(),
  seed: text.optional(),
  opponentRevisionId: text.optional(),
  conditions: z.array(condition).optional(),
  revisionId: revisionId.optional(),
  arenaVariantId: text.optional(),
}).transform(withMode)
export const recent = z.object({
  runs: z
    .array(
      z.object({ revisionId, arena: text, summary: run }).transform(withMode),
    )
    .max(12),
})
export const series = z.object({
  series: z
    .array(
      z
        .object({
          revisionId,
          matchSetId,
          arenaVariantId: text,
          rematchOpponent: text.optional(),
        })
        .transform(withMode),
    )
    .max(12),
})

const totals = z.object({ Blue: count, Orange: count })
export const replay = z.object({
  perspective: replayPerspective,
  coordinateModes: z.object({ bottom: coordinateMode, top: coordinateMode }),
  sprites: z.object({ bottom: text, top: text }).optional(),
  matchId,
  arena: text,
  blue: text,
  orange: text,
  firstTeam: z.enum(["Blue", "Orange"]).optional(),
  result: text,
  finalActive: totals,
  sequence: count,
  stats: z.array(
    z.object({ name: text, count, firstSequence: count.optional() }),
  ),
  before: FullBoardSnapshotSchema.nullable(),
  after: FullBoardSnapshotSchema,
  events: z
    .array(
      z.object({
        sequence: count,
        type: text,
        phase: count.optional(),
        round: count.optional(),
        cycle: count.optional(),
        soldier: text.optional(),
        fact: text,
      }),
    )
    .max(24),
  nextSequence: count.nullable(),
  navigation: z
    .object({
      requested: count,
      first: count,
      last: count,
      previous: count.nullable(),
      following: count.nullable(),
    })
    .optional(),
})
const choice = z.object({
  sequence: count,
  soldier: text,
  action: text,
  position: PositionSchema,
})
export const observation = z.object({
  coordinateMode,
  perspective: replayPerspective,
  side: startingSide,
  id: matchId,
  actions: z.array(
    choice.extend({
      phase: count,
      round: count,
      cycle: count,
      facing: text.nullable(),
      board: FullBoardSnapshotSchema.nullable(),
      cells: z
        .array(
          z.object({
            dx: z.number(),
            dy: z.number(),
            contents: text,
            facing: text.optional(),
          }),
        )
        .length(25)
        .nullable(),
    }),
  ),
})
export const evidence = z.object({
  opening: z.object({
    coordinateMode,
    perspective: replayPerspective,
    id: matchId,
    revision: revisionId,
    opponentRevision: text,
    opponent: text,
    arena: text,
    side: text,
    initialInitiative: initialInitiative.optional(),
    seed: text,
  }),
  actions: z.array(choice),
  measures: z.array(z.object({ name: text, count, sequences: z.array(count) })),
  result: text,
  active: totals,
})
export const room = z.object({
  id: roomId,
  name: text,
  capacity: count,
  arena: text,
  orderContract: orders,
  visibility,
  players: z.array(
    z.object({ handle: text, language: text, spriteName: text.optional() }),
  ),
  matches: z
    .array(
      z.object({
        id: matchId,
        bottom: text,
        top: text,
        first: text,
        status: text,
        winner: text,
        attempt: count,
      }),
    )
    .nullable(),
  standings: z
    .array(
      z.object({
        handle: text,
        wins: count,
        draws: count,
        losses: count,
        points: count,
      }),
    )
    .nullable(),
})

export { PracticeInspectionRequest, PracticeInspection } from "@cowards/spec"
export const inspectionHelp =
  "Private inspection of your completed practice only. Omit selectors for your first Activation and an index of your slots. Narrow by phase, round, activation (Round slot across both teams), soldier ID or cycle. Numbers are one-based. Use cycle sequence with public replay or practice_setup. Raw values require includeMemory or includeObjective. Keep private data out of summaries."

export const queryFilters = {
  ...ReplayQuery.shape,
  offset: ReplayQuery.shape.offset.default(0),
  limit: ReplayQuery.shape.limit.default(12),
}
export const diagnosticFilters = DiagnosticRequest.shape
export const queryHelp =
  "Search public events in sequence order. Set perspective to spectator (default), bottom or top. Optional direction filters resolved Advances and turns in that view. Combine team (Blue or Orange), soldier (bottom-soldier-1 etc.), one-based phase, round, activation across both teams, cycle, eventType, action and outcome. MOVE failed includes blocked and walked_off. Use eventType CONTRACTION_RESOLVED and each before sequence for the preceding board. Follow nextOffset."
export const diagnosticsHelp =
  "Private counts for your completed practice. Optional before Match ID compares the same opponent revision, settings, arena, side and seed. Returns first evidenced decision and board differences at aligned game events. Later results do not establish cause. Counts cover known of total cases, null means unavailable. Public sequences open in replay. Keep private data out of summaries."
