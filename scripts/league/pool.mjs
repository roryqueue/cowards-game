// Only pre-league controls. No dependency on any entrant or season directory.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { trainedStrategy } from "../../packages/persistence/src/soldier-training.ts"
import { roster } from "../balance/counterplay/roster.mjs"
import { relaySource } from "../balance/relay.ts"
import { viceSource } from "../balance/vice.ts"

function replace(source, before, after) {
  assert.equal(source.split(before).length, 2, "Practice source changed")
  return source.replace(before, after)
}

// The two canonical boards have the same midpoint. Reserve (minX,minY)
// only as a special encoding when using signal 10/11 for the midpoint.
// Send the inset via targetX in this case. Preserve the Round 4 flag.
const helpers = `
function pack(b, last, x, y) {
  return Number.isInteger(x) ? {targetX:x,targetY:y,signal:2*b.minX+Number(last)}
    : {targetX:b.minX,targetY:b.minY,signal:10+Number(last)}
}
function unpack(order) {
  const {targetX,targetY,signal}=order
  const mid=signal>=10
  const m=mid ? targetX : signal>>1
  const b={minX:m,minY:m,maxX:11-m,maxY:11-m}
  return {b,last:!!(signal&1),gx:mid?5.5:targetX,gy:mid?5.5:targetY}
}`
const relay = replace(
  replace(
    relaySource,
    "objective:{b,closing,goal}",
    "objective:pack(b,closing,goal.x,goal.y)",
  ),
  "const {b,closing,goal}=input.objective",
  "const {b,last:closing,gx,gy}=unpack(input.objective); const goal={x:gx,y:gy}",
)
const vice = replace(
  replace(
    viceSource,
    "return {activationOrders,strategyMemory:{}}",
    "return {activationOrders:activationOrders.map(({soldierId,objective:o})=>({soldierId,objective:pack(box,last,o.gx,o.gy)})),strategyMemory:{}}",
  ),
  "const {box,last,gx,gy}=input.objective",
  "const {b:box,last,gx,gy}=unpack(input.objective)",
)

// Fill a short list in the engine's order, with a legal center objective
// for any added Soldier. The original selector still chooses all other slots.
function fill(source) {
  return (
    replace(source, "export default {", "const original = {") +
    `
export default {
  selectActivations(input) {
    const result=original.selectActivations(input)
    const list=result.activationOrders
    const b=input.board.bounds
    for(const s of input.mySoldiers.filter(s=>s.status==="ACTIVE").sort((a,b)=>Number(a.id.split("-").pop())-Number(b.id.split("-").pop()))) {
      if(list.length>=input.activationCount) break
      if(!list.some(o=>o.soldierId===s.id)) list.push({soldierId:s.id,
        objective:{targetX:5,targetY:5,signal:2*b.minX+Number(input.roundNumber===4)}})
    }
    return result
  },
  soldierBrain(input){return original.soldierBrain(input)}
}`
  )
}
const contest = readFileSync(
  new URL("../exhibition/center-probe.ts", import.meta.url),
  "utf8",
)
const { pincer, haven } = roster("structured-v1")
export const pool = Object.freeze({
  cautious: trainedStrategy("cautious"),
  reckless: trainedStrategy("reckless"),
  relay: fill(helpers + relay),
  vice: fill(helpers + vice),
  pincer,
  haven: fill(haven),
  contest: fill(contest),
})
