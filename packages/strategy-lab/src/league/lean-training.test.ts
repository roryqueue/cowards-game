import { createHash } from "node:crypto"
import { SoldierBrainInputV119Schema, type SoldierBrainInputV119 } from "../../../spec/src/index.js"
import { labRoot, type LabRoot } from "../contracts.js"
import { auditLeanTrainingVector, deriveLeanColdCorpusRoot, LEAN_INITIAL_TRAINING_VECTOR, LEAN_TRAINING_VECTOR, trainLeanInitialCandidates, trainLeanResponse, type LeanColdTrainingInput, type LeanLegalExample } from "./lean-training.js"
import { buildFeasibilityCorpus } from "../feasibility-protocol.js"
import { describe, expect, it } from "vitest"

const root = (value: string): LabRoot => `sha256:${createHash("sha256").update(value).digest("hex")}` as LabRoot
const reverseObjectKeys = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(reverseObjectKeys)
  if (value !== null && typeof value === "object") return Object.fromEntries(Object.entries(value).reverse().map(([key, child]) => [key, reverseObjectKeys(child)]))
  return value
}
const soldier = (id: string, ownerPlayerId: string, x: number, y: number) => ({ id, ownerPlayerId, status: "ACTIVE" as const, position: { x, y }, facing: "RIGHT" as const, lastSuccessfulMoveDirection: null, soldierMemory: {} })
const legalInput = (enemyX = 4): SoldierBrainInputV119 => SoldierBrainInputV119Schema.parse({
  self: soldier("self:a", "self", 1, 1),
  awarenessGrid: { cells: Array.from({ length: 25 }, (_, index) => ({ dx: index % 5 - 2, dy: Math.floor(index / 5) - 2, absoluteX: index % 5 - 1, absoluteY: Math.floor(index / 5) - 1, contents: index === 14 ? "ENEMY_ACTIVE" : "EMPTY" })) },
  cycleIndex: 1, maxCycles: 12, objective: { schemaVersion: "tactical-mission-v1", soldierId: "self:a", targetId: "enemy:a", goal: { x: enemyX, y: 1 }, goalFacing: "RIGHT", posture: "press" }, soldierMemory: {}, startingSide: "bottom" as const, hasAdvancedThisActivation: false,
}) as SoldierBrainInputV119
const examples = (suffix: string, enemyX = 4, matchCount = 4): LeanLegalExample[] => Array.from({ length: 64 }, (_, index) => ({ input: legalInput(enemyX + (index % 2)), trainingHalfPoints: (Math.floor(index / (64 / matchCount)) % 3) as 0 | 1 | 2, trainingMatchRoot: root(`${suffix}:match:${Math.floor(index / (64 / matchCount))}`) }))
const teacherReceipt = (suffix: string, legalExamples: readonly LeanLegalExample[]) => ({ canonicalTransitionRoot: root(`${suffix}:transition`), selectedTemplate: "screen-anchor", selectedOutcomeRoot: root(`${suffix}:outcome`), depthReached: 1, nodesVisited: 64, alternativesEvaluated: 1, outcomeRoots: [], outcomes: [], selectedLegalTargets: legalExamples.map((example) => ({ kind: "brain" as const, input: example.input, target: { type: "MOVE" as const, direction: "RIGHT" as const } })), offlineOnly: true as const })
const input = (suffix: string, enemyX = 4): LeanColdTrainingInput => {
  const tactical = examples(`${suffix}:tactical`, enemyX)
  const teacher = examples(`${suffix}:teacher`, enemyX)
  const frozenTacticalInputs = Array.from({ length: 64 }, (_, index) => legalInput(enemyX + index))
  return { coldRoot: root(`${suffix}:cold`), corpusRoot: deriveLeanColdCorpusRoot(frozenTacticalInputs), armRoot: root(`${suffix}:arm`), commonSourceRoot: root("profile-agnostic-common-source"), frozenTacticalInputs, trainingExamples: [...tactical, ...teacher], teacherSearchReceipts: [teacherReceipt(suffix, teacher)] }
}
const builders = {
  tactical: (values: readonly SoldierBrainInputV119[]) => { const roots = values.map((value) => labRoot("runtime-input", value)); return { source: `const learned = ${JSON.stringify(roots)}; export default { selectActivations(input) { return { activationOrders: [], strategyMemory: { learned } }; }, soldierBrain(input) { return { action: { type: "TURN_TO_STONE" }, soldierMemory: { learned } }; } };`, decision: roots, evaluatedLegalInputRoots: roots, teacherSearchNodeRoots: [], distillationExampleRoots: [] } },
  teacher: (_receipts: readonly unknown[]) => { const roots = Array.from({ length: 64 }, (_, index) => root(`distill:${index}`)); return { source: `const distilled = ${JSON.stringify(roots)}; export default { selectActivations(input) { return { activationOrders: [], strategyMemory: { distilled } }; }, soldierBrain(input) { return { action: { type: "TURN_TO_STONE" }, soldierMemory: { distilled } }; } };`, decision: roots, evaluatedLegalInputRoots: [], teacherSearchNodeRoots: Array.from({ length: 64 }, (_, index) => root(`node:${index}`)), distillationExampleRoots: roots } },
}

describe("bounded lean cold training", () => {
  it("produces deterministic source-bearing distinct tactical and teacher attempts from legal training inputs", () => {
    const first = trainLeanInitialCandidates(input("one"), builders)
    const again = trainLeanInitialCandidates(input("one"), builders)
    expect(first).toEqual(again)
    expect(first.candidates.map((candidate) => candidate.mechanism)).toEqual(["tactical", "teacher"])
    expect(first.candidates.map((candidate) => candidate.sourceRoot)).toHaveLength(2)
    expect(new Set(first.candidates.map((candidate) => candidate.structureRoot)).size).toBe(2)
    expect(first.candidates.every((candidate) => candidate.trainingMatchRoots.length === 4)).toBe(true)
    expect(first.candidates.every((candidate) => candidate.disposition === "accepted_for_evaluation")).toBe(true)
    expect(first.stage).toBe("initial")
    expect(first.vector).toEqual(LEAN_INITIAL_TRAINING_VECTOR)
    expect(auditLeanTrainingVector(first).valid).toBe(true)
  })

  it("changes evaluated decisions and deployed source when legal examples change", () => {
    const ordinary = trainLeanInitialCandidates(input("one", 4), builders)
    const shifted = trainLeanInitialCandidates(input("one", 0), builders)
    expect(ordinary.candidates[0]!.decisionRoot).not.toBe(shifted.candidates[0]!.decisionRoot)
    expect(ordinary.candidates[0]!.sourceRoot).not.toBe(shifted.candidates[0]!.sourceRoot)
  })

  it("accepts schema-valid reordered object keys while preserving array order", () => {
    const cold = input("order")
    const reorderedCorpus = cold.frozenTacticalInputs.map((value, index) => index === 0 ? reverseObjectKeys(value) as SoldierBrainInputV119 : value)
    expect(deriveLeanColdCorpusRoot(reorderedCorpus)).toBe(cold.corpusRoot)
    const reorderedExamples = cold.trainingExamples.map((example, index) => index === 0 ? { ...example, input: reverseObjectKeys(example.input) as SoldierBrainInputV119 } : example)
    const reorderedReceipt = { ...cold.teacherSearchReceipts[0] as Record<string, unknown>, selectedLegalTargets: (cold.teacherSearchReceipts[0] as { selectedLegalTargets: readonly unknown[] }).selectedLegalTargets.map((target, index) => index === 0 ? reverseObjectKeys(target) : target) }
    const result = trainLeanInitialCandidates({ ...cold, frozenTacticalInputs: reorderedCorpus, trainingExamples: reorderedExamples, teacherSearchReceipts: [reorderedReceipt] }, builders)
    expect(result.root).toBe(trainLeanInitialCandidates(cold, builders).root)

    const reorderedArray = cold.frozenTacticalInputs.map((value, index) => index === 0 ? { ...value, awarenessGrid: { cells: [...value.awarenessGrid.cells].reverse() } } : value)
    expect(deriveLeanColdCorpusRoot(reorderedArray)).not.toBe(cold.corpusRoot)
  })

  it("uses the exact nonfungible per-arm vector and preserves weak attempts rather than replacing them", () => {
    expect(LEAN_INITIAL_TRAINING_VECTOR).toEqual({ tacticalEvaluations: 64, teacherSearchNodes: 64, distillationExamples: 64, responseNodes: 0, totalChannelOperations: 192 })
    expect(LEAN_TRAINING_VECTOR).toEqual({ tacticalEvaluations: 64, teacherSearchNodes: 64, distillationExamples: 64, responseNodes: 128, totalChannelOperations: 320 })
    const weak = input("weak")
    const manifest = trainLeanInitialCandidates({ ...weak, trainingExamples: weak.trainingExamples.map((example) => ({ ...example, trainingHalfPoints: 0 })) }, builders)
    expect(manifest.candidates.map((candidate) => candidate.disposition)).toEqual(["weak_preserved", "weak_preserved"])
    expect(manifest.candidates.flatMap((candidate) => candidate.trainingMatchRoots)).toHaveLength(8)
  })

  it("preserves a structural clone as rejected instead of inventing a replacement", () => {
    const cloned = "export default {};"
    const cloneBuilders = {
      tactical: (values: readonly SoldierBrainInputV119[]) => ({ source: cloned, decision: "tactical-clone", evaluatedLegalInputRoots: values.map((value) => labRoot("runtime-input", value)), teacherSearchNodeRoots: [], distillationExampleRoots: [] }),
      teacher: () => ({ source: cloned, decision: "teacher-clone", evaluatedLegalInputRoots: [], teacherSearchNodeRoots: Array.from({ length: 64 }, (_, index) => root(`node:${index}`)), distillationExampleRoots: Array.from({ length: 64 }, (_, index) => root(`distill:${index}`)) }),
    }
    const result = trainLeanInitialCandidates(input("clone"), cloneBuilders)
    expect(result.candidates.map((candidate) => candidate.disposition)).toEqual(["accepted_for_evaluation", "clone_rejected"])
    expect(result.candidates).toHaveLength(2)
  })

  it("creates one response attempt against the frozen initial root and denies privileged fields", () => {
    const cold = input("one")
    const initial = trainLeanInitialCandidates(cold, builders)
    const responseExamples = examples("response", 1, 8)
    const plannerCorpus = buildFeasibilityCorpus().selectActivations
    const responsePlannerNodes = Array.from({ length: 8 }, (_, index) => ({ input: plannerCorpus[index % plannerCorpus.length]!.input, trainingMatchRoot: responseExamples[index * 8]!.trainingMatchRoot }))
    const retainedWork: unknown[] = []
    const response = trainLeanResponse({ ...cold, initial, responseExamples, responsePlannerNodes, targetRoots: { mixture: root("frozen-mixture"), strongestPure: root("strongest-pure") } }, (work) => retainedWork.push(work))
    expect(response.candidates).toHaveLength(3)
    expect(response.candidates[2]!.mechanism).toBe("response")
    expect(response.candidates[2]!.trainingMatchRoots).toHaveLength(8)
    expect(response.stage).toBe("response_complete")
    expect(response.vector).toEqual(LEAN_TRAINING_VECTOR)
    expect(retainedWork).toHaveLength(1)
    const work = retainedWork[0] as { responseNodeCap: number; actualAssignmentNodes: number; plannerEvidence: readonly { actualNodes: number }[] }
    expect(work.responseNodeCap).toBe(128)
    expect(work.actualAssignmentNodes).toBe(work.plannerEvidence.reduce((sum, row) => sum + row.actualNodes, 0))
    expect(work.actualAssignmentNodes).toBeLessThanOrEqual(128)
    expect(response.candidates[2]!.decisionRoot).toBe(labRoot("lean-training-decision-v1", retainedWork[0]))
    const responseDecision = JSON.parse(JSON.stringify(response.candidates[2]!.decisionRoot))
    expect(responseDecision).toMatch(/^sha256:/u)
    expect(auditLeanTrainingVector(response).valid).toBe(true)
    const reorderedPlannerNodes = responsePlannerNodes.map((node, index) => index === 0 ? { ...node, input: reverseObjectKeys(node.input) as typeof node.input } : node)
    const reorderedResponse = trainLeanResponse({ ...cold, initial, responseExamples: responseExamples.map((example, index) => index === 0 ? { ...example, input: reverseObjectKeys(example.input) as SoldierBrainInputV119 } : example), responsePlannerNodes: reorderedPlannerNodes, targetRoots: { mixture: root("frozen-mixture"), strongestPure: root("strongest-pure") } })
    expect(reorderedResponse.root).toBe(response.root)
    const reusedRoots = initial.candidates.flatMap((candidate) => candidate.trainingMatchRoots).slice(0, 8)
    const reusedExamples = responseExamples.map((example, index) => ({ ...example, trainingMatchRoot: reusedRoots[Math.floor(index / 8)]!, trainingHalfPoints: (Math.floor(index / 8) % 3) as 0 | 1 | 2 }))
    const reusedPlannerNodes = responsePlannerNodes.map((node, index) => ({ ...node, trainingMatchRoot: reusedRoots[index]! }))
    expect(() => trainLeanResponse({ ...cold, initial, responseExamples: reusedExamples, responsePlannerNodes: reusedPlannerNodes, targetRoots: { mixture: root("frozen-mixture"), strongestPure: root("strongest-pure") } })).toThrow("LEAN_TRAINING_RESPONSE_MATCH_REUSE")
    expect(() => trainLeanInitialCandidates({ ...cold, trainingExamples: cold.trainingExamples.map((example) => ({ ...example, input: { ...example.input, hiddenCanonicalState: { winner: "teacher" } } as SoldierBrainInputV119 })) }, builders)).toThrow("LEAN_TRAINING_LEGAL_INPUT")
  })

  it("rejects altered operation arithmetic and warm-start claims", () => {
    const manifest = trainLeanInitialCandidates(input("one"), builders)
    expect(() => auditLeanTrainingVector({ ...manifest, vector: { ...manifest.vector, totalChannelOperations: 256 } as unknown as typeof manifest.vector })).toThrow("LEAN_TRAINING_AUDIT")
    expect(() => trainLeanInitialCandidates({ ...input("one"), predecessorRoot: root("learned-predecessor") as never }, builders)).toThrow("LEAN_TRAINING_WARM_START")
  })

  it("rejects forged teacher receipt payloads and keeps the exact canonical node total", () => {
    const good = input("one")
    expect(() => trainLeanInitialCandidates({ ...good, teacherSearchReceipts: [{ ...good.teacherSearchReceipts[0] as object, nodesVisited: 63 }] }, builders)).toThrow("LEAN_TRAINING_TEACHER_NODE_COUNT")
    expect(() => trainLeanInitialCandidates({ ...good, teacherSearchReceipts: [{ ...good.teacherSearchReceipts[0] as object, hiddenCanonicalState: { winner: "teacher" } }] }, builders)).toThrow("LEAN_TRAINING_TEACHER_RECEIPT_SCHEMA")
  })

  it("rejects inconsistent Match outcomes and non-bijective planner Match partitions", () => {
    const good = input("one")
    const inconsistent = good.trainingExamples.map((example, index) => index === 0 ? { ...example, trainingHalfPoints: 2 as const } : example)
    expect(() => trainLeanInitialCandidates({ ...good, trainingExamples: inconsistent }, builders)).toThrow("LEAN_TRAINING_MATCH_SCORE_BINDING")
    const overlapping = good.trainingExamples.map((example, index) => index >= 64 ? { ...example, trainingMatchRoot: root(`one:tactical:match:${Math.floor((index - 64) / 16)}`) } : example)
    expect(() => trainLeanInitialCandidates({ ...good, trainingExamples: overlapping }, builders)).toThrow("LEAN_TRAINING_INITIAL_MATCH_PARTITION_OVERLAP")
  })
})
