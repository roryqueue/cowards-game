import assert from "node:assert/strict"

// Only replace the point used by Scout's lowest-priority movement heuristic.
// The guest receives no new inputs. An occupied post can become a support job.
export function withLocalFallback(source) {
  const original =
    'const target=seen && !["EMPTY","UNKNOWN"].includes(seen.contents) ? spare : primary'
  assert.equal(source.split(original).length, 2)
  return source.replace(
    original,
    `function chooseTarget(){
      if(!seen || seen.contents==="EMPTY" || seen.contents==="UNKNOWN") return primary
      if(!gap(origin,primary)) return spare
      // Protect a teammate from behind when the square is available.
      if(seen.contents==="FRIENDLY_ACTIVE"){
        const guard=back(primary,seen.facing)
        if(!gap(origin,guard) || cell(guard)?.contents==="EMPTY") return guard
      }
      // Otherwise stage beside the post. Prefer short approaches, then
      // central squares, then the existing compass order.
      const rank=p=>5*gap(origin,p)+gap(center,p)
      const open=bearings.map(d=>offset(primary,d))
        .filter(p=>cell(p)?.contents==="EMPTY")
      return open.sort((a,b)=>rank(a)-rank(b))[0] ?? spare
    }
    const target=chooseTarget()`,
  )
}
