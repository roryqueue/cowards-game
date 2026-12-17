import {
  AuthenticatedRuntimeInvocationRequestV117Schema,
  COMPATIBILITY_VERSIONS,
  CURRENT_SEMANTIC_AUTHORITY_KEY,
  HISTORICAL_RUNTIME_V114_SEMANTIC_TUPLE,
  HISTORICAL_RUNTIME_V114_SEMANTIC_TUPLE_ID,
  RuntimeInvocationResultV117Schema,
  revisionVisibility,
  admitCanonicalJsonValue,
  getRuntimeInvocationRequestAdmissionV117,
  type JsonValue,
  type RuntimeInvocationResultV117,
} from "@cowards/spec"
import {
  createCandidateInitialGameState,
  createCandidateInitialGameStateV119,
  getInitialInitiativePlayerId,
} from "./create-initial-state.js"
import { stepCandidateMatch } from "./step.js"
import type {
  CandidateActivationExecution,
  CandidateExecution,
  CandidateRuntimeInvocationResult,
  CandidateStrategyRuntime,
  KernelEffectRequest,
  KernelRestrictedFailure,
  KernelResume,
  KernelStepResult,
  KernelTransitionRecord,
  MatchMachine,
} from "./types.js"
import {
  CANDIDATE_KERNEL_SEMANTIC_TUPLE,
  CANDIDATE_KERNEL_SEMANTIC_TUPLE_ID,
  CANDIDATE_KERNEL_V117_SEMANTIC_TUPLE,
  CANDIDATE_KERNEL_V117_SEMANTIC_TUPLE_ID,
  CANDIDATE_KERNEL_V119_SEMANTIC_TUPLE,
  CANDIDATE_KERNEL_V119_SEMANTIC_TUPLE_ID,
} from "./types.js"
import {
  createKernelEventHistory,
  createKernelRequestIdHistory,
  hashKernelRecorderMaterial,
  validateMachine,
} from "./validate.js"
import { issueCandidateExecutionEvidence } from "./recorder-evidence-authority.js"
import type {
  ActivationSlotState,
  CreateInitialGameStateInput,
  CreateInitialGameStateInputV119,
  GameState,
  RuntimeResult,
} from "../types.js"
import { getSoldier } from "../selectors.js"

interface CandidateMatchInput extends CreateInitialGameStateInput {
  readonly runtime: CandidateStrategyRuntime
  readonly maxPhases?: number | undefined
}

interface CandidateMatchInputV119 extends CreateInitialGameStateInputV119 {
  readonly runtime: CandidateStrategyRuntime
  readonly maxPhases?: number | undefined
}

interface CandidateActivationInput {
  readonly state: GameState
  readonly runtime: CandidateStrategyRuntime
  readonly soldierId: string
  readonly objective?: JsonValue | undefined
}

const restrictedIntegrityFailure = (code: string): KernelRestrictedFailure => ({
  classification: "system_failure",
  category: "CANONICAL_INTEGRITY_FAILURE",
  ownership: "system_integrity",
  code,
  retryable: false,
})

const baseMachine = (
  state: GameState,
  input: {
    executionMode: MatchMachine["executionMode"]
    stage: MatchMachine["cursor"]["stage"]
    maxPhases: number
    semanticTuple?: MatchMachine["semanticTuple"] | undefined
    slots?: readonly ActivationSlotState[] | undefined
  },
): MatchMachine => ({
  executionMode: input.executionMode,
  state,
  initialState: state,
  semanticTuple: input.semanticTuple ?? {
    tupleId: CANDIDATE_KERNEL_SEMANTIC_TUPLE_ID,
    tuple: CANDIDATE_KERNEL_SEMANTIC_TUPLE,
  },
  cursor: {
    stage: input.stage,
    ordinal: 0,
    phaseNumber: state.phaseNumber,
    roundNumber: state.roundNumber,
    cycleLayer: 0,
    slotIndex: 0,
  },
  maxPhases: input.maxPhases,
  phasesRun: 0,
  selections: { bottom: [], top: [] },
  slots: input.slots ?? [],
  fullEvents: createKernelEventHistory(),
  consumedRequestIds: createKernelRequestIdHistory(),
})

const assertMachine = (machine: MatchMachine): MatchMachine => {
  const failure = validateMachine(machine)
  if (failure !== undefined) {
    throw new Error(failure.code)
  }
  return machine
}

export const createCandidateMatchMachine = (
  input: Omit<CandidateMatchInput, "runtime">,
): MatchMachine => {
  if (String(CURRENT_SEMANTIC_AUTHORITY_KEY) === "runtime-v1.19") {
    return createCandidateMatchMachineV119({
      ...input,
      initialInitiativePlayerId: getInitialInitiativePlayerId(
        input.seed,
        input.bottomPlayerId,
        input.topPlayerId,
      ),
    })
  }
  const created = createCandidateInitialGameState(input)
  if (!created.ok) {
    throw new Error("CANDIDATE_INITIAL_STATE_REJECTED")
  }
  return assertMachine(
    baseMachine(created.state, {
      executionMode: "match",
      stage: "match_start",
      maxPhases: input.maxPhases ?? 100,
    }),
  )
}

export const createCandidateMatchMachineV117 = (
  input: Omit<CandidateMatchInput, "runtime">,
): MatchMachine => {
  const created = createCandidateInitialGameState(input)
  if (!created.ok) throw new Error("CANDIDATE_INITIAL_STATE_REJECTED")
  return assertMachine(
    baseMachine(created.state, {
      executionMode: "match",
      stage: "match_start",
      maxPhases: input.maxPhases ?? 100,
      semanticTuple: {
        tupleId: CANDIDATE_KERNEL_V117_SEMANTIC_TUPLE_ID,
        tuple: CANDIDATE_KERNEL_V117_SEMANTIC_TUPLE,
      },
    }),
  )
}

export const createCandidateMatchMachineV119 = (
  input: Omit<CandidateMatchInputV119, "runtime">,
): MatchMachine => {
  const created = createCandidateInitialGameStateV119(input)
  if (!created.ok) throw new Error("CANDIDATE_V119_INITIAL_STATE_REJECTED")
  return assertMachine(
    baseMachine(created.state, {
      executionMode: "match",
      stage: "match_start",
      maxPhases: input.maxPhases ?? 100,
      semanticTuple: {
        tupleId: CANDIDATE_KERNEL_V119_SEMANTIC_TUPLE_ID,
        tuple: CANDIDATE_KERNEL_V119_SEMANTIC_TUPLE,
      },
    }),
  )
}

type CandidateActivationMachineInput = Readonly<{
  readonly state: GameState
  readonly soldierId: string
  readonly objective?: JsonValue | undefined
}>

const createActivationMachine = (
  input: CandidateActivationMachineInput,
  semanticTuple?: MatchMachine["semanticTuple"],
): MatchMachine => {
  const state = globalThis.structuredClone(input.state)
  const soldier = getSoldier(state, input.soldierId)
  const slot: ActivationSlotState = {
    activationId: `${state.phaseNumber}:${state.roundNumber}:0`,
    activationIndex: 0,
    actingPlayerId: soldier?.ownerPlayerId ?? state.players[0].id,
    soldierId: input.soldierId,
    ...(input.objective === undefined ? {} : { objective: input.objective }),
    cycleIndex: 0,
    advanced: false,
    ended: false,
  }
  return assertMachine(
    baseMachine(state, {
      executionMode: "activation",
      stage: "prepare_slots",
      maxPhases: 100,
      slots: [slot],
      ...(semanticTuple === undefined ? {} : { semanticTuple }),
    }),
  )
}

export const createCandidateActivationMachine = (
  input: CandidateActivationMachineInput,
): MatchMachine =>
  String(CURRENT_SEMANTIC_AUTHORITY_KEY) === "runtime-v1.19"
    ? createCandidateActivationMachineV119(input)
    : createActivationMachine(input)

export const createCandidateActivationMachineV117 = (
  input: CandidateActivationMachineInput,
): MatchMachine =>
  createActivationMachine(input, {
    tupleId: CANDIDATE_KERNEL_V117_SEMANTIC_TUPLE_ID,
    tuple: CANDIDATE_KERNEL_V117_SEMANTIC_TUPLE,
  })

export const createCandidateActivationMachineV119 = (
  input: CandidateActivationMachineInput,
): MatchMachine =>
  createActivationMachine(input, {
    tupleId: CANDIDATE_KERNEL_V119_SEMANTIC_TUPLE_ID,
    tuple: CANDIDATE_KERNEL_V119_SEMANTIC_TUPLE,
  })

const plainRuntimeResume = (
  request: KernelEffectRequest,
  result: CandidateRuntimeInvocationResult<unknown>,
): KernelResume => {
  const base = {
    kind: "runtime_resume" as const,
    requestId: request.requestId,
    effectKind: request.kind,
  }
  if ("ok" in result && result.ok)
    return { ...base, classification: "success", value: result.value }
  if ("systemFailure" in result)
    return {
      ...base,
      classification: "system_failure",
      failure: result.systemFailure,
    }
  if ("violation" in result)
    return {
      ...base,
      classification: "player_violation",
      violation: result.violation,
    }
  return {
    ...base,
    classification: "system_failure",
    failure: { code: "RUNTIME_INVOCATION_THROWN", retryable: false },
  }
}

const runtimeResume = (
  runtime: CandidateStrategyRuntime<unknown>,
  request: KernelEffectRequest,
): KernelResume => {
  try {
    const currentV117 =
      request.semanticTupleId === CANDIDATE_KERNEL_V117_SEMANTIC_TUPLE_ID
    const admittedInput = currentV117
      ? admitCanonicalJsonValue(request.input, {
          profile: "host-api-value",
        })
      : undefined
    if (currentV117 && (admittedInput === undefined || !admittedInput.ok)) {
      return {
        kind: "runtime_resume",
        requestId: request.requestId,
        effectKind: request.kind,
        classification: "system_failure",
        failure: { code: "OUTER_FRAME_WRONG_BINDING", retryable: false },
      }
    }
    const result = (() => {
      if (request.semanticTupleId !== CANDIDATE_KERNEL_V117_SEMANTIC_TUPLE_ID) {
        return request.kind === "selectActivations"
          ? runtime.selectActivations(request.input)
          : runtime.runSoldierBrain(request.input)
      }
      const detachedRequest = globalThis.structuredClone(request)
      const deepFreeze = (value: unknown): void => {
        if (
          value === null ||
          typeof value !== "object" ||
          Object.isFrozen(value)
        ) {
          return
        }
        for (const child of Object.values(value as Record<string, unknown>)) {
          deepFreeze(child)
        }
        Object.freeze(value)
      }
      deepFreeze(detachedRequest)
      return detachedRequest.kind === "selectActivations"
        ? runtime.selectActivations(detachedRequest.input, detachedRequest)
        : runtime.runSoldierBrain(detachedRequest.input, detachedRequest)
    })()

    if (request.semanticTupleId === CANDIDATE_KERNEL_V117_SEMANTIC_TUPLE_ID) {
      if (!("kind" in result) || result.kind !== "v1_17_bound") {
        return {
          kind: "runtime_resume",
          requestId: request.requestId,
          effectKind: request.kind,
          classification: "system_failure",
          failure: { code: "OUTER_FRAME_UNDECODABLE", retryable: false },
        }
      }
      const admittedRequest = getRuntimeInvocationRequestAdmissionV117(
        result.request,
      )
      const parsedOutcome = RuntimeInvocationResultV117Schema.safeParse(
        result.outcome,
      )
      if (!parsedOutcome.success) {
        return {
          kind: "runtime_resume",
          requestId: request.requestId,
          effectKind: request.kind,
          classification: "system_failure",
          failure: { code: "OUTER_FRAME_UNDECODABLE", retryable: false },
        }
      }
      if (admittedRequest === undefined) {
        const requestShapeValid =
          AuthenticatedRuntimeInvocationRequestV117Schema.safeParse(
            result.request,
          ).success
        return {
          kind: "runtime_resume",
          requestId: request.requestId,
          effectKind: request.kind,
          classification: "system_failure",
          failure: {
            code: requestShapeValid
              ? "OUTER_FRAME_WRONG_BINDING"
              : "OUTER_FRAME_UNDECODABLE",
            retryable: false,
          },
        }
      }
      const boundRequest = result.request
      const boundIdentity = admittedRequest.binding
      const successor = parsedOutcome.data as RuntimeInvocationResultV117
      const expectedCandidateTuple = CANDIDATE_KERNEL_V117_SEMANTIC_TUPLE
      if (
        admittedInput === undefined ||
        !admittedInput.ok ||
        request.semanticTupleId !== CANDIDATE_KERNEL_V117_SEMANTIC_TUPLE_ID ||
        boundRequest.kernelRequestId !== request.requestId ||
        boundRequest.method !== request.kind ||
        boundRequest.semanticTuple.tupleId !==
          CANDIDATE_KERNEL_V117_SEMANTIC_TUPLE_ID ||
        boundRequest.semanticTuple.rules !== expectedCandidateTuple.rules ||
        boundRequest.semanticTuple.engine !== expectedCandidateTuple.engine ||
        boundRequest.semanticTuple.runtimeAbi !==
          expectedCandidateTuple.runtimeAbi ||
        boundRequest.semanticTuple.chronicle !==
          expectedCandidateTuple.chronicle ||
        boundRequest.semanticTuple.arenaCatalog !==
          expectedCandidateTuple.arenaCatalog ||
        boundRequest.semanticTuple.setPolicy !==
          expectedCandidateTuple.setPolicy ||
        boundRequest.input.canonicalSha256 !== admittedInput.canonicalSha256 ||
        boundRequest.input.canonicalByteLength !==
          admittedInput.canonicalByteLength ||
        successor.trace.requestId !== boundRequest.requestId ||
        successor.trace.invocationId !== boundRequest.invocationId ||
        successor.trace.kernelRequestId !== boundRequest.kernelRequestId ||
        successor.trace.method !== boundRequest.method ||
        successor.trace.requestSha256 !== boundIdentity.requestSha256 ||
        successor.trace.budgetProfileSha256 !==
          boundRequest.budget.profileSha256 ||
        successor.trace.inputSha256 !== boundRequest.input.canonicalSha256 ||
        successor.trace.retryIdentitySha256 !==
          boundRequest.retry.identitySha256 ||
        successor.trace.accountingIdentitySha256 !==
          boundRequest.accounting.identitySha256 ||
        successor.trace.idempotencyKeySha256 !==
          boundRequest.accounting.idempotencyKeySha256
      ) {
        return {
          kind: "runtime_resume",
          requestId: request.requestId,
          effectKind: request.kind,
          classification: "system_failure",
          failure: {
            code: "OUTER_FRAME_WRONG_BINDING",
            retryable: false,
          },
        }
      }
      if (successor.kind === "success") {
        return {
          kind: "runtime_resume",
          requestId: request.requestId,
          effectKind: request.kind,
          classification: "success",
          value: successor.value,
        }
      }
      if (successor.kind === "system_failure") {
        return {
          kind: "runtime_resume",
          requestId: request.requestId,
          effectKind: request.kind,
          classification: "system_failure",
          failure: {
            code: successor.failure.code,
            retryable: successor.failure.retryable,
          },
        }
      }
      const violation = {
        type: successor.violation.code,
        message: successor.violation.publicMessage,
      }
      return {
        kind: "runtime_resume",
        requestId: request.requestId,
        effectKind: request.kind,
        classification: "player_violation",
        violation,
      }
    }
    return plainRuntimeResume(request, result)
  } catch {
    const candidate =
      request.semanticTupleId === CANDIDATE_KERNEL_V117_SEMANTIC_TUPLE_ID
    return {
      kind: "runtime_resume",
      requestId: request.requestId,
      effectKind: request.kind,
      classification: "system_failure",
      failure: candidate
        ? { code: "ADAPTER_CRASH", retryable: true }
        : { code: "RUNTIME_INVOCATION_THROWN", retryable: false },
    }
  }
}

const completedExecution = (
  machine: MatchMachine,
  transitions: readonly KernelTransitionRecord[],
): CandidateExecution => {
  const material = {
    events: machine.fullEvents,
    initialState: machine.initialState,
    finalState: machine.state,
    boundaries: transitions,
  }
  return issueCandidateExecutionEvidence({
    kind: "completed",
    result: {
      state: machine.state,
      events: transitions.flatMap((record) => record.events),
    },
    transitions,
    recorderMaterial: {
      ...material,
      integrityHash: hashKernelRecorderMaterial(material),
    },
  })
}

const failedExecution = (
  unchangedState: GameState | null,
  failure: KernelRestrictedFailure,
): CandidateExecution => ({
  kind: "failure",
  transitions: [],
  failure,
  unchangedState,
})

type TraversalResult = {
  readonly machine: MatchMachine
  readonly nodes: number
  readonly transitionCount: number
} & (
  | { readonly kind: "completed" | "limit" | "stopped" }
  | { readonly kind: "effect"; readonly request: KernelEffectRequest }
  | { readonly kind: "failure"; readonly failure: KernelRestrictedFailure }
)

// A transition costs one advance plus, for an effect, one resume. Suspension
// leaves the pending request on the machine so branching never replays work.
const traverse = (
  initial: MatchMachine,
  maxTransitions: number,
  maxNodes: number,
  respond: (request: KernelEffectRequest) => KernelResume | undefined,
  observe: (
    record: KernelTransitionRecord,
    index: number,
    machine: MatchMachine,
    completed: boolean,
  ) => boolean | void,
): TraversalResult => {
  let machine = initial
  let nodes = 0
  let transitionCount = 0
  while (transitionCount < maxTransitions && nodes < maxNodes) {
    let stepped: KernelStepResult
    if (machine.pendingEffect) {
      stepped = { kind: "effect", machine, request: machine.pendingEffect }
    } else {
      stepped = stepCandidateMatch(machine, { kind: "advance" })
      nodes++
    }
    if (stepped.kind === "effect") {
      const resume = nodes < maxNodes ? respond(stepped.request) : undefined
      if (!resume) return { ...stepped, nodes, transitionCount }
      stepped = stepCandidateMatch(stepped.machine, resume)
      nodes++
      if (stepped.kind === "effect") {
        return {
          kind: "failure",
          failure: restrictedIntegrityFailure("KERNEL_NESTED_EFFECT_INVALID"),
          machine,
          nodes,
          transitionCount,
        }
      }
    }
    if (stepped.kind === "failure")
      return { ...stepped, nodes, transitionCount }
    machine = stepped.machine
    const completed = stepped.kind === "completed"
    const proceed = observe(stepped.record, transitionCount, machine, completed)
    transitionCount++
    if (completed) return { kind: "completed", machine, nodes, transitionCount }
    if (proceed === false)
      return { kind: "stopped", machine, nodes, transitionCount }
  }
  return { kind: "limit", machine, nodes, transitionCount }
}

/**
 * Private offline analysis only. A missing answer suspends at that request.
 * Observers can stop after a transition by returning false. This path never
 * issues execution evidence or invokes an authenticated runtime.
 */
export const inspectOfflineMatch = (
  initial: MatchMachine,
  options: {
    readonly maxTransitions: number
    readonly maxNodes?: number
    readonly respond?: (
      request: KernelEffectRequest,
    ) => RuntimeResult<unknown> | undefined
    readonly onTransition?: (
      record: KernelTransitionRecord,
      index: number,
      completed: boolean,
    ) => boolean | void
  },
): TraversalResult => {
  const { maxTransitions, maxNodes = maxTransitions * 2 } = options
  if (
    !Number.isSafeInteger(maxTransitions) ||
    maxTransitions < 1 ||
    !Number.isSafeInteger(maxNodes) ||
    maxNodes < 1
  )
    throw new RangeError("OFFLINE_TRAVERSAL_BUDGET")
  return traverse(
    initial,
    maxTransitions,
    maxNodes,
    (request) => {
      const result = options.respond?.(request)
      return result === undefined
        ? undefined
        : plainRuntimeResume(request, result)
    },
    (record, index, _machine, completed) =>
      options.onTransition?.(record, index, completed),
  )
}

const drive = (
  initialMachine: MatchMachine,
  runtime: CandidateStrategyRuntime<unknown>,
  stopAfter: "match" | "activation" | "round",
): CandidateExecution => {
  const attemptPrestate = globalThis.structuredClone(
    initialMachine.initialState,
  )
  const transitions: KernelTransitionRecord[] = []
  const maximumSteps = Math.max(10_000, (initialMachine.maxPhases + 1) * 10_000)
  const result = traverse(
    initialMachine,
    maximumSteps,
    maximumSteps * 2,
    (request) => runtimeResume(runtime, request),
    (record, _index, machine, completed) => {
      transitions.push(record)
      if (completed || stopAfter === "match") return
      if (stopAfter === "activation")
        return (
          machine.cursor.stage !== "completed" &&
          !record.events.some((event) =>
            ["ACTIVATION_ENDED", "MATCH_ENDED"].includes(event.type),
          )
        )
      return (
        machine.cursor.stage !== "contraction" &&
        machine.cursor.roundNumber === initialMachine.cursor.roundNumber
      )
    },
  )
  if (result.kind === "completed" || result.kind === "stopped")
    return completedExecution(result.machine, transitions)
  return failedExecution(
    attemptPrestate,
    result.kind === "failure"
      ? result.failure
      : restrictedIntegrityFailure("KERNEL_DRIVER_STEP_LIMIT_EXCEEDED"),
  )
}

export const runCandidateMatch = (
  input: CandidateMatchInput,
): CandidateExecution => {
  let machine: MatchMachine
  try {
    machine = createCandidateMatchMachine(input)
  } catch {
    return failedExecution(
      null,
      restrictedIntegrityFailure("CANDIDATE_MATCH_ADMISSION_FAILED"),
    )
  }
  try {
    return drive(machine, input.runtime, "match")
  } catch {
    return failedExecution(
      globalThis.structuredClone(machine.initialState),
      restrictedIntegrityFailure("KERNEL_DRIVER_UNEXPECTED"),
    )
  }
}

export const runCandidateMatchV117 = (
  input: CandidateMatchInput,
): CandidateExecution => {
  let machine: MatchMachine
  try {
    machine = createCandidateMatchMachineV117(input)
  } catch {
    return failedExecution(
      null,
      restrictedIntegrityFailure("CANDIDATE_MATCH_ADMISSION_FAILED"),
    )
  }
  try {
    return drive(machine, input.runtime, "match")
  } catch {
    return failedExecution(
      globalThis.structuredClone(machine.initialState),
      restrictedIntegrityFailure("KERNEL_DRIVER_UNEXPECTED"),
    )
  }
}

export const runCandidateMatchV119 = (input: CandidateMatchInputV119) =>
  driveMatchV119(input)

export const driveMatchV119 = (
  input: Omit<CandidateMatchInputV119, "runtime"> & {
    runtime: CandidateStrategyRuntime<unknown>
  },
  localOrders?: MatchMachine["localOrders"],
  recordPracticeSelection = false,
): CandidateExecution => {
  let machine: MatchMachine
  try {
    machine = createCandidateMatchMachineV119(input)
    if (localOrders)
      machine = {
        ...machine,
        localOrders,
        recordPracticeSelection,
        localVisibility: revisionVisibility(input.bottomStrategyRevisionId),
      }
  } catch {
    return failedExecution(
      null,
      restrictedIntegrityFailure("CANDIDATE_V119_MATCH_ADMISSION_FAILED"),
    )
  }
  try {
    return drive(machine, input.runtime, "match")
  } catch {
    return failedExecution(
      globalThis.structuredClone(machine.initialState),
      restrictedIntegrityFailure("KERNEL_DRIVER_UNEXPECTED"),
    )
  }
}

export const runCandidateActivationFromState = (
  input: CandidateActivationInput,
): CandidateActivationExecution => {
  let machine: MatchMachine
  try {
    machine = createCandidateActivationMachine(input)
  } catch {
    return failedExecution(
      globalThis.structuredClone(input.state),
      restrictedIntegrityFailure("CANDIDATE_ACTIVATION_ADMISSION_FAILED"),
    )
  }
  try {
    return drive(machine, input.runtime, "activation")
  } catch {
    return failedExecution(
      globalThis.structuredClone(machine.initialState),
      restrictedIntegrityFailure("KERNEL_DRIVER_UNEXPECTED"),
    )
  }
}

/** Explicit immutable v1.4 activation dispatch over the canonical scheduler. */
export const runHistoricalV14ActivationFromState = (
  input: CandidateActivationInput,
): CandidateActivationExecution => {
  let machine: MatchMachine
  try {
    machine = assertMachine({
      ...createCandidateActivationMachineV117(input),
      semanticTuple: {
        tupleId: HISTORICAL_RUNTIME_V114_SEMANTIC_TUPLE_ID,
        tuple: HISTORICAL_RUNTIME_V114_SEMANTIC_TUPLE,
      },
    })
  } catch {
    return failedExecution(
      globalThis.structuredClone(input.state),
      restrictedIntegrityFailure("HISTORICAL_V14_ACTIVATION_ADMISSION_FAILED"),
    )
  }
  try {
    return drive(machine, input.runtime, "activation")
  } catch {
    return failedExecution(
      globalThis.structuredClone(machine.initialState),
      restrictedIntegrityFailure("KERNEL_DRIVER_UNEXPECTED"),
    )
  }
}

export const runCandidateActivationFromStateV117 = (
  input: CandidateActivationInput,
): CandidateActivationExecution => {
  let machine: MatchMachine
  try {
    machine = createCandidateActivationMachineV117(input)
  } catch {
    return failedExecution(
      globalThis.structuredClone(input.state),
      restrictedIntegrityFailure("CANDIDATE_ACTIVATION_ADMISSION_FAILED"),
    )
  }
  try {
    return drive(machine, input.runtime, "activation")
  } catch {
    return failedExecution(
      globalThis.structuredClone(machine.initialState),
      restrictedIntegrityFailure("KERNEL_DRIVER_UNEXPECTED"),
    )
  }
}

export const runCandidateActivationFromStateV119 = (
  input: CandidateActivationInput,
): CandidateActivationExecution => {
  let machine: MatchMachine
  try {
    machine = createCandidateActivationMachineV119(input)
  } catch {
    return failedExecution(
      globalThis.structuredClone(input.state),
      restrictedIntegrityFailure("CANDIDATE_V119_ACTIVATION_ADMISSION_FAILED"),
    )
  }
  try {
    return drive(machine, input.runtime, "activation")
  } catch {
    return failedExecution(
      globalThis.structuredClone(machine.initialState),
      restrictedIntegrityFailure("KERNEL_DRIVER_UNEXPECTED"),
    )
  }
}

/** Historical evidence projection over the canonical scheduler. */
export const runHistoricalV14RoundFromState = (input: {
  readonly state: GameState
  readonly runtime: CandidateStrategyRuntime
}): {
  readonly state: GameState
  readonly events: KernelTransitionRecord["events"][number][]
} => {
  const initialState = globalThis.structuredClone(input.state)
  const executableState = {
    ...initialState,
    versions: { ...COMPATIBILITY_VERSIONS },
  }
  const machine = assertMachine(
    baseMachine(executableState, {
      executionMode: "match",
      stage: "round_start",
      maxPhases: 100,
      semanticTuple: {
        tupleId: HISTORICAL_RUNTIME_V114_SEMANTIC_TUPLE_ID,
        tuple: HISTORICAL_RUNTIME_V114_SEMANTIC_TUPLE,
      },
    }),
  )
  const execution = drive(machine, input.runtime, "round")
  if (execution.kind !== "completed") {
    throw new Error("Historical v1.4 round evidence execution failed.")
  }
  return {
    state: {
      ...execution.result.state,
      versions: initialState.versions,
      roundNumber: initialState.roundNumber,
      activationCount: initialState.activationCount,
      initiativePlayerId: initialState.initiativePlayerId,
    },
    // Original resolveRound evidence predated canonical sequence assignment.
    events: execution.recorderMaterial.events.map((summary) => ({
      ...summary,
      sequence: 0,
    })),
  }
}

export const MATCH_KERNEL = Object.freeze({
  tupleId: CANDIDATE_KERNEL_SEMANTIC_TUPLE_ID,
  tuple: CANDIDATE_KERNEL_SEMANTIC_TUPLE,
  createMachine: createCandidateMatchMachine,
  stepMatch: stepCandidateMatch,
  runMatch: runCandidateMatch,
  createMachineV117: createCandidateMatchMachineV117,
  runMatchV117: runCandidateMatchV117,
  createMachineV119: createCandidateMatchMachineV119,
  runMatchV119: runCandidateMatchV119,
  createActivationMachine: createCandidateActivationMachine,
  runActivationFromState: runCandidateActivationFromState,
  createActivationMachineV117: createCandidateActivationMachineV117,
  runActivationFromStateV117: runCandidateActivationFromStateV117,
  createActivationMachineV119: createCandidateActivationMachineV119,
  runActivationFromStateV119: runCandidateActivationFromStateV119,
})
