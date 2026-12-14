// Generate local TypeScript submissions. Never import or evaluate guest code.
import assert from "node:assert/strict"
import { scoutSource } from "../scout.ts"
import { flankerSource } from "../flanker.ts"
import { pincerSource } from "../pincer.ts"
import { havenSource } from "../haven.ts"

function patch(source, ...changes) {
  for (const [before, after] of changes) {
    assert.equal(source.split(before).length, 2, "Expected one " + before)
    source = source.replace(before, after)
  }
  return source
}

// Both canonical boards shrink concentrically from 0..11. Send the inset
// and Round 4 flag in the signal. Neither depends on current local sight.
const unpack = `
    const {targetX:x0,targetY:y0,signal}=input.objective
    const m=signal>>1
    const box={minX:m,minY:m,maxX:11-m,maxY:11-m}
    const closingNow=!!(signal&1)
`
function scout(json) {
  // Fill only UNKNOWN cells with estimates from the Round snapshot. Active
  // contacts may have moved. Prefer a second opening when the first is taken.
  return patch(
    scoutSource,
    ["[0] || center", "[0] || {x:5,y:5}"],
    [
      "objective:{b,center,last,target}",
      json
        ? `objective:{b,center,last,target,
      spare:lanes.filter(l=>gap(l,target)>0).sort((a,b)=>range(a)-range(b))[0]??center,
      tiles:input.board.soldiers.filter(t=>t.position).map(t=>[t.position.x,t.position.y,
        t.status!=="ACTIVE"?"stone":t.ownerPlayerId===s.ownerPlayerId?"ally":t.facing])
        .concat(input.board.terrainStones.map(t=>[t.x,t.y,"stone"]))}`
        : "objective:{targetX:Math.floor(target.x),targetY:Math.floor(target.y),signal:2*b.minX+Number(last)}",
    ],
    [
      "const {b,center,last,target} = input.objective",
      json
        ? "const {b,center,last,target:primary,spare,tiles}=input.objective"
        : unpack +
          "const b=box,last=closingNow,center={x:5.5,y:5.5},primary={x:x0,y:y0},spare=center",
    ],
    [
      "const cells = input.awarenessGrid.cells",
      json
        ? `const cells=input.awarenessGrid.cells.map(c=>{
      if(c.contents!=="UNKNOWN") return c
      const t=tiles.find(([x,y])=>x===c.absoluteX && y===c.absoluteY)
      if(!t) return {...c,contents:"EMPTY"}
      if(t[2]==="stone" || t[2]==="ally") return {...c,contents:"OBSTACLE"}
      return {...c,contents:"ENEMY_ACTIVE",facing:t[2]}
    })`
        : "const cells=input.awarenessGrid.cells",
    ],
    [
      "const enemies = cells",
      `const seen=cell(primary)
    const target=seen && !["EMPTY","UNKNOWN"].includes(seen.contents) ? spare : primary
    const enemies = cells`,
    ],
    [
      'if (landing!=="WALL" && landing!=="EMPTY") continue',
      'if (!["WALL","EMPTY","UNKNOWN"].includes(landing)) continue',
    ],
  )
}

const local = patch(
  flankerSource,
  [
    "({soldierId,objective}) => ({soldierId,objective})",
    "({soldierId}) => ({soldierId})",
  ],
  [
    "const {goal,bounds,closing} = input.objective",
    `const goal=[5.5,5.5],closing=false
    const bounds={minX:0,minY:0,maxX:11,maxY:11}
    for(const c of input.awarenessGrid.cells) if(c.contents==="WALL"){
      if(!c.dy && c.dx<0) bounds.minX=Math.max(bounds.minX,c.absoluteX+1)
      if(!c.dy && c.dx>0) bounds.maxX=Math.min(bounds.maxX,c.absoluteX-1)
      if(!c.dx && c.dy<0) bounds.minY=Math.max(bounds.minY,c.absoluteY+1)
      if(!c.dx && c.dy>0) bounds.maxY=Math.min(bounds.maxY,c.absoluteY-1)
    }`,
  ],
  [
    'if (landing !== "WALL" && landing !== "EMPTY") continue',
    'if (!["EMPTY","WALL","UNKNOWN"].includes(landing)) continue',
  ],
  [
    'score += landing === "WALL" ? 180 : 45',
    'score += landing === "WALL" ? 180 : landing==="UNKNOWN" ? 22 : 45',
  ],
  [
    "if (touching.some",
    `// Sidestep a shadow in front when there is no rear route.
      const [fx,fy]=vectors[input.self.facing]
      if (!route && !(u*fx+v*fy) && at(2*fx,2*fy).contents==="UNKNOWN") score+=14
      if (touching.some`,
  ],
)

const pincer = patch(
  pincerSource,
  [
    "objective:{box,finalRound,post:c.post}",
    "objective:{targetX:c.post.x,targetY:c.post.y,signal:2*box.minX+Number(finalRound)}",
  ],
  [
    "const {box,finalRound,post} = input.objective",
    unpack + "const finalRound=closingNow,post={x:x0,y:y0}",
  ],
  [
    "else if (open(end))",
    `else if (end.contents==="UNKNOWN") {
          // Avoid an immediate repeat after a failed probe.
          if(input.cycleIndex && input.soldierMemory?.probe===d &&
            input.soldierMemory?.x===input.self.position.x && input.soldierMemory?.y===input.self.position.y) continue
          score+=72
        }
        else if (open(end))`,
  ],
  [
    "soldierMemory:{}",
    'soldierMemory:{...input.self.position,probe:decision?.action.type==="MOVE"?decision.action.direction:""}',
  ],
)

// Treat unknown landing squares as occupied. Sacrifice an immobilized
// guard only beside an ally, before the automatic no-Advance cleanup.
const haven = patch(
  havenSource,
  [
    "soldierId:bid.soldierId,objective",
    `soldierId:bid.soldierId,objective:{
        targetX:5,targetY:5,signal:2*objective.bounds.minX+Number(objective.closing)}`,
  ],
  ["const team=c.contents", 'const team=c.contents==="UNKNOWN"?0:c.contents'],
  [
    "const {action}=evaluate(input.self,cells,input.objective,",
    unpack +
      `const {action,gain}=evaluate(input.self,cells,{bounds:box,closing:closingNow},`,
  ],
  [
    "return {action,soldierMemory:{}}",
    `if(!input.hasAdvancedThisActivation && input.cycleIndex>=4 && gain<0 &&
        cells.some(c=>c.team===1 && dist(c.u,c.v)===1))
      return {action:{type:"TURN_TO_STONE"},soldierMemory:{}}
    return {action,soldierMemory:{}}`,
  ],
)

export function roster(orders) {
  return { scout: scout(orders === "json-v1"), local, pincer, haven }
}
