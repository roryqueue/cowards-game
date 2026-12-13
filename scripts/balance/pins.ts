import assert from "node:assert/strict"
import { citadelSource } from "./citadel.js"
import { flankerSource } from "./flanker.js"
import { pressSource } from "./press.js"

// Match Relay's eligibility check, including its one-step rear-square
// heuristic. This runs inside the Strategy, on the Round snapshot only.
const eligibility = `
const eligible = (s,input) => {
  const {x,y}=s.position
  const {minX,minY,maxX,maxY}=input.board.bounds
  if (x===minX || x===maxX || y===minY || y===maxY) return true
  const dirs={UP:[0,-1],DOWN:[0,1],LEFT:[-1,0],RIGHT:[1,0]}
  const [m,n]=dirs[s.lastSuccessfulMoveDirection] || [0,0]
  const clear=(i,j)=>!input.board.terrainStones.some(p=>p.x===i && p.y===j)
    && !input.board.soldiers.some(t=>t.position && t.position.x===i && t.position.y===j)
  let contact=false
  for (const e of input.enemySoldiers) {
    if (e.status!=="ACTIVE") continue
    const [a,b]=dirs[e.facing]
    const u=e.position.x-x,v=e.position.y-y
    if (Math.abs(u-a)+Math.abs(v-b)===1 && clear(x+u-a,y+v-b)) return true
    if (Math.abs(u)+Math.abs(v)!==1) continue
    contact=true
    if (u*a+v*b===0 && m*u+n*v>=0 && clear(x+2*u,y+2*v)) return true
  }
  return !contact
}
`

// Insert the filter only at candidate selection. In particular, Citadel
// must still count idle allies as occupying their posts.
function withPins(source: string, candidates: string) {
  assert.equal(source.split(candidates).length, 2)
  return (
    eligibility +
    source.replace(candidates, candidates + ".filter(s=>eligible(s,input))")
  )
}

export const pinSources = {
  "citadel-pin": withPins(citadelSource, "const activationOrders = allies"),
  "flanker-pin": withPins(
    flankerSource,
    'const orders = input.mySoldiers.filter(s => s.status === "ACTIVE")',
  ),
  "press-pin": withPins(
    pressSource,
    "const options = input.mySoldiers.filter(active)",
  ),
}
