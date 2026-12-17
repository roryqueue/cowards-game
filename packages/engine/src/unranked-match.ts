import { matchOrders } from "@cowards/spec"
import { driveMatchV119 } from "./kernel/driver.js"
import type { CandidateExecution } from "./kernel/types.js"
import type {
  CreateInitialGameStateInputV119,
  StrategyRuntime,
} from "./types.js"

/**
 * Local practice supplies plain, isolated Strategy results. It cannot attest
 * authenticated invocations. Always run a full Match with explicit initiative.
 */
export const runUnrankedMatchV119 = (
  input: CreateInitialGameStateInputV119 & {
    readonly runtime: StrategyRuntime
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
      runtime: input.runtime,
    },
    matchOrders(input.bottomStrategyRevisionId, input.topStrategyRevisionId),
    input.recordPracticeSelection,
  )
