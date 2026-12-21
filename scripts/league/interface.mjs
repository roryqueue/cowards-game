import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
export function declarations() {
  const types = readFileSync("packages/spec/src/types.ts", "utf8")
  const part = (a, b) => {
    assert(types.indexOf(a) >= 0 && types.indexOf(b) > types.indexOf(a))
    return types.slice(types.indexOf(a), types.indexOf(b))
  }
  const declarations =
    part("export type JsonPrimitive", "export interface Soldier {") +
    part("export type AwarenessCellContents", "export type StrategyInput =") +
    part(
      "export interface ActivationOrder",
      "export type SoldierBrainInput =",
    ) +
    part(
      "export interface SoldierBrainResult",
      "export const RUNTIME_VIOLATION_TYPES",
    )
  return declarations
    .replace(
      "interface StrategyInputV119 extends StrategyInputV117 {",
      `interface StrategyInputV119 extends StrategyInputV117 {
  activeSoldiers:number
  activeEnemies:number
  requiredActivations:number
  /** Alternating slots, repeated in the same order for all 12 Cycle layers. */
  activationSchedule:{team:"you"|"enemy";slot:number}[]`,
    )
    .replace(
      "interface SoldierBrainInputV119 extends SoldierBrainInputV117 {",
      `interface SoldierBrainInputV119 extends SoldierBrainInputV117 {
  phaseNumber:number
  roundNumber:1|2|3|4
  boardBounds:BoardBounds
  cyclesRemaining:number
  contractsAfterRound:boolean
  activationMemory:JsonValue
  /** ADVANCED and PUSHED report movement. A return earns no new credit. */
  lastAction:null|{action:Action;result:"BLOCKED"|"ADVANCED"|"PUSHED"|"TURNED"|"WAITED"}`,
    )
    .replace("export type Action =", 'export type Action = {type:"WAIT"} |')
    .replace(
      "interface SoldierBrainResult {",
      "interface SoldierBrainResult {\n  activationMemory?:JsonValue",
    )
    .replaceAll(
      "objective?: JsonValue",
      "objective?: {targetX:number;targetY:number;signal:number}",
    )
}
