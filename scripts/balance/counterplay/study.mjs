import assert from "node:assert/strict"
import { roster as original } from "./roster.mjs"
import {
  dir as root,
  modes as settings,
  schedule as design,
} from "./schedule.mjs"

// One follow-up selected after seeing Scout vs Pincer and Scout vs Local.
// Never write its recordings into the main matrix.
export const counter = process.env.COUNTERPLAY_FOLLOWUP === "1"
export const dir = counter ? root + "/counter" : root
export const modes = counter ? { C: settings.C, F: settings.F } : settings
export const schedule = () =>
  counter ? design(["scout-pincer", "scout-local"], ["C", "F"]) : design()
export function roster(orders) {
  const base = original(orders)
  if (!counter) return base
  // At most one blind probe per direction from the same square until
  // displacement or the next Activation. Infer failure from position alone.
  const scout = base.scout
    .replace(
      "const actions = []",
      `
    const lastTry=input.soldierMemory
    const tried=input.cycleIndex && lastTry?.x===origin.x && lastTry?.y===origin.y ? [...lastTry.tried] : []
    const blind=[]
    const actions = []`,
    )
    .replace(
      "const landing = cell(offset(next,d)).contents",
      `
        if(input.awarenessGrid.cells.some(p=>p.dx===2*d.x && p.dy===2*d.y && p.contents==="UNKNOWN")){
          if(tried.includes(d.name))continue
          blind.push(d.name)
        }
        const landing = cell(offset(next,d)).contents`,
    )
    .replace(
      "return {action:actions.sort((a,b)=>b.score-a.score)[0].action,soldierMemory:{}}",
      `
    const action=actions.sort((a,b)=>b.score-a.score)[0].action
    if(action.type==="MOVE" && blind.includes(action.direction)) tried.push(action.direction)
    return {action,soldierMemory:{x:origin.x,y:origin.y,tried}}`,
    )
  for (const part of ["const lastTry", "blind.push", "tried.push"])
    assert(scout.includes(part))
  return { scout, pincer: base.pincer, local: base.local }
}
