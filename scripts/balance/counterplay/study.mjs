import assert from "node:assert/strict"
import { withLocalFallback } from "./fallback.mjs"
import { roster as original } from "./roster.mjs"
import {
  dir as root,
  modes as settings,
  schedule as design,
} from "./schedule.mjs"

// One follow-up selected after seeing Scout vs Pincer and Scout vs Local.
// Never write its recordings into the main matrix.
export const counter = process.env.COUNTERPLAY_FOLLOWUP === "1"
export const fallback = process.env.COUNTERPLAY_FALLBACK === "1"
assert(!(fallback && counter), "Select only one study")
export const dir = fallback
  ? root + "/fallback"
  : counter
    ? root + "/counter"
    : root
export const modes = fallback
  ? { D: settings.D }
  : counter
    ? { C: settings.C, F: settings.F }
    : settings
export const schedule = () =>
  fallback
    ? design(["scout-local", "scout-pincer", "scout-haven"], ["D"])
    : counter
      ? design(["scout-pincer", "scout-local"], ["C", "F"])
      : design()
export function roster(orders) {
  const base = original(orders)
  if (fallback && orders === "structured-v1")
    return { ...base, scout: withLocalFallback(base.scout) }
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
