import { CANONICAL_ARENA_CATALOG_V1_37 } from "@cowards/spec"
import { describe, expect, it, vi } from "vitest"
import {
  MATCH_KERNEL,
  inspectOfflineMatch,
  type KernelTransitionRecord,
} from "./index.js"
import { createFakeRuntime } from "./test/fake-runtime.js"

const match = {
  matchId: "offline-match",
  seed: "offline-seed",
  arenaVariant: CANONICAL_ARENA_CATALOG_V1_37.arenas.find(
    (a) => a.status === "active",
  )!,
  bottomPlayerId: "bottom",
  topPlayerId: "top",
  bottomStrategyRevisionId: "bottom-rev",
  topStrategyRevisionId: "top-rev",
  initialInitiativePlayerId: "bottom",
}
const machine = MATCH_KERNEL.createMachineV119(match)

describe("offline Match inspection", () => {
  it("charges advances separately, suspends without a reply and branches at the same request", () => {
    const respond = vi.fn(() => undefined)
    const prefix = inspectOfflineMatch(machine, {
      maxTransitions: 10,
      maxNodes: 3,
      respond,
    })
    expect(prefix).toMatchObject({
      kind: "effect",
      nodes: 3,
      transitionCount: 2,
    })
    expect(respond).not.toHaveBeenCalled()
    const suspended = inspectOfflineMatch(prefix.machine, {
      maxTransitions: 1,
      respond,
    })
    expect(suspended).toMatchObject({
      kind: "effect",
      nodes: 0,
      transitionCount: 0,
    })
    expect(respond).toHaveBeenCalledOnce()
    const violation = {
      type: "INVALID_OUTPUT",
      message: "Invalid output",
    } as const
    const failed = inspectOfflineMatch(prefix.machine, {
      maxTransitions: 1,
      respond: () => ({
        ok: false,
        violation,
        systemFailure: { code: "ADAPTER_CRASH", retryable: true },
      }),
    })
    expect(failed).toMatchObject({
      kind: "failure",
      nodes: 1,
      transitionCount: 0,
      failure: { code: "ADAPTER_CRASH" },
    })
    const penalized = inspectOfflineMatch(prefix.machine, {
      maxTransitions: 1,
      respond: () => ({ ok: false, violation }),
    })
    expect(penalized).toMatchObject({
      kind: "limit",
      nodes: 1,
      transitionCount: 1,
    })
    expect(prefix.machine.pendingEffect).toBeDefined()
  })

  it("observes the full transition stream without issuing recorder evidence", () => {
    const runtime = createFakeRuntime()
    const reference = MATCH_KERNEL.runMatchV119({ ...match, runtime })
    expect(reference.kind).toBe("completed")
    const records: KernelTransitionRecord[] = []
    const observed = inspectOfflineMatch(machine, {
      maxTransitions: reference.transitions.length,
      respond(request) {
        if (request.kind === "soldierBrain")
          return {
            ok: true,
            value: {
              action: { type: "TURN_TO_STONE" },
              soldierMemory: request.input.soldierMemory,
            },
          }
        return {
          ok: true,
          value: {
            activationOrders: request.input.mySoldiers
              .filter((s) => s.status === "ACTIVE")
              .slice(0, request.input.activationCount)
              .map((s) => ({ soldierId: s.id })),
            strategyMemory: request.input.strategyMemory,
          },
        }
      },
      onTransition(record) {
        records.push(record)
      },
    })
    expect(observed.kind).toBe("completed")
    expect(observed).not.toHaveProperty("recorderMaterial")
    expect(records).toEqual(reference.transitions)
  })

  it("honors early stops and rejects unbounded budgets", () => {
    const result = inspectOfflineMatch(machine, {
      maxTransitions: 10,
      onTransition: () => false,
    })
    expect(result).toMatchObject({
      kind: "stopped",
      nodes: 1,
      transitionCount: 1,
    })
    expect(() =>
      inspectOfflineMatch(machine, { maxTransitions: Infinity }),
    ).toThrow("OFFLINE_TRAVERSAL_BUDGET")
  })
})
