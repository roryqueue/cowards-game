import {
  matchOrders,
  halfTurn,
  revisionCoordinates,
  revisionOrders,
  parseRetainedSelection,
  StructuredObjectiveV1Schema,
  AuthorResultSchema,
  revisionCallbacks,
  SoldierBrainResultSchema,
} from "@cowards/spec"
import { driveMatchV119 } from "./kernel/driver.js"
import type { CandidateExecution } from "./kernel/types.js"
import type {
  CreateInitialGameStateInputV119,
  LocalStrategyRuntime,
} from "./types.js"

// Only unranked local revisions opt in. Keep the kernel, its evidence and
// its private observation records canonical. Dispatch by authenticated owner,
// including in a mirror. IDs, initiative and memory are never translated.
function programRuntime(
  input: CreateInitialGameStateInputV119 & { runtime: LocalStrategyRuntime },
): LocalStrategyRuntime {
  const { runtime, topPlayerId, topStrategyRevisionId: id } = input
  if (revisionCoordinates(id) !== "relative-v1") return runtime
  const turn = halfTurn(input.arenaVariant.initialBounds)
  const contract = revisionOrders(id)
  const target = (o: unknown) =>
    turn.target(StructuredObjectiveV1Schema.parse(o))
  return {
    selectActivations(raw) {
      if (raw.mySoldiers[0]?.ownerPlayerId !== topPlayerId)
        return runtime.selectActivations(raw)
      const view = turn.commander(raw)
      const result = runtime.selectActivations(view)
      if (!result.ok || contract === "json-v1") return result
      const parsed = parseRetainedSelection(
        result.value,
        view.activationCount,
        contract,
        view.board.bounds,
      )
      if (!parsed.success)
        return {
          ok: false,
          violation: { type: "INVALID_OUTPUT", message: parsed.error.message },
        }
      return {
        ok: true,
        value: {
          strategyMemory: parsed.data.strategyMemory,
          activationOrders: parsed.data.activationOrders.map(
            ({ soldierId, objective }) =>
              objective === undefined
                ? { soldierId }
                : { soldierId, objective: target(objective) },
          ),
        },
      }
    },
    runSoldierBrain(raw) {
      if (raw.self.ownerPlayerId !== topPlayerId)
        return runtime.runSoldierBrain(raw)
      const view = turn.brain(raw)
      if (contract === "structured-v1" && raw.objective !== undefined)
        view.objective = target(raw.objective)
      const result = runtime.runSoldierBrain(view)
      if (!result.ok) return result
      const parsed = (
        revisionCallbacks(id) === "author-v1"
          ? AuthorResultSchema
          : SoldierBrainResultSchema
      ).safeParse(result.value)
      if (!parsed.success) return result // Unmodified for kernel violation handling.
      return {
        ok: true,
        value: {
          ...parsed.data,
          action:
            parsed.data.action.type === "WAIT"
              ? parsed.data.action
              : turn.action(parsed.data.action),
        },
      }
    },
  }
}

/**
 * Local practice supplies plain, isolated Strategy results. It cannot attest
 * authenticated invocations. Always run a full Match with explicit initiative.
 */
export const runUnrankedMatchV119 = (
  input: CreateInitialGameStateInputV119 & {
    readonly runtime: LocalStrategyRuntime
    readonly recordPracticeSelection?: boolean
  },
): CandidateExecution =>
  driveMatchV119(
    {
      matchId: input.matchId,
      seed: input.seed,
      arenaVariant: input.arenaVariant,
      bottomPlayerId: input.bottomPlayerId,
      topPlayerId: input.topPlayerId,
      bottomStrategyRevisionId: input.bottomStrategyRevisionId,
      topStrategyRevisionId: input.topStrategyRevisionId,
      initialInitiativePlayerId: input.initialInitiativePlayerId,
      runtime: programRuntime(input),
    },
    matchOrders(input.bottomStrategyRevisionId, input.topStrategyRevisionId),
    input.recordPracticeSelection,
  )
