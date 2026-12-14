// Run from the root with node --import tsx scripts/balance/orders.mjs.
// The local service owns compilation, guest isolation and replay checks.
import assert from "node:assert/strict"
import { mkdirSync, existsSync, writeFileSync } from "node:fs"
import { gzipSync } from "node:zlib"
import { CANONICAL_ARENA_CATALOG_V1_37, duelSlot } from "@cowards/spec"
import {
  admitPractice,
  executePractice,
  verifyPractice,
} from "../../apps/runtime-service/src/local.ts"
import { validatePracticeSource } from "../../apps/runtime-service/src/local-provider.ts"
import { pincerSource } from "./pincer.ts"

const shard = process.argv[2] ?? "all"
assert(["all", "json", "structured", "byte", "wide"].includes(shard))
const dir = ".strategy-lab/orders-v1"
mkdirSync(dir, { recursive: true, mode: 0o700 })
const modes = ["json", "structured", "byte", "wide"]
const pairs = [
  ["post", "local"],
  ["code", "local"],
  ["post", "code"],
]
const arenas = CANONICAL_ARENA_CATALOG_V1_37.arenas.filter(
  (a) => a.status === "active" && a.schedulable,
)

// Same assignment auction, direction scoring, Push and rear protection in
// every cell. The fallback post is a second enemy's last known position.
function policy(role, mode) {
  const send = {
    json: "{post,backup,finalRound,box}",
    structured:
      role === "code"
        ? "{targetX:post.x,targetY:backup.y,signal:post.y}"
        : "{targetX:post.x,targetY:post.y,signal:Number(finalRound)}",
    byte: "post.x+12*post.y",
    wide: "{targetX:post.x,targetY:post.y,signal:backup.x+12*backup.y}",
  }[mode]
  const receive = {
    json: "const {post:primary,backup,box,finalRound}=o",
    structured:
      role === "code"
        ? "const primary={x:o.targetX,y:o.signal}, backup={x:o.targetX,y:o.targetY}, finalRound=false"
        : "const primary={x:o.targetX,y:o.targetY}, backup=center, finalRound=!!o.signal",
    byte: "const primary=decode(o),backup=center,finalRound=false",
    wide: "const primary={x:o.targetX,y:o.targetY},backup=decode(o.signal),finalRound=false",
  }[mode]
  // On these concentric arenas depth differs by a constant until reaching
  // a wall. Discover imminent edges locally when bounds are unavailable.
  const assignment =
    role === "local"
      ? "return {soldierId:c.unit.id}"
      : `
    const post=c.post
    const candidates=input.enemySoldiers.filter(s=>active(s)&&s!==c.enemy)
    const backup=candidates.sort((a,b)=>reach(post,a.position)-reach(post,b.position))[0]?.position ?? post
    return {soldierId:c.unit.id,objective:${send}}`
  const choice =
    role === "local"
      ? "const primary=center,backup=center,finalRound=false"
      : receive
  const ring =
    role !== "local" && mode === "json"
      ? "depth(p,box)"
      : "axes.some(a=>at(c.dx+a.i,c.dy+a.j)?.contents==='WALL')?0:depth(p,{minX:0,minY:0,maxX:11,maxY:11})"
  const src = pincerSource
    .replace(
      /chosen\.map\(c => \(\{[^]*?\}\)\)/,
      "chosen.map(c=>{" + assignment + "})",
    )
    .replace(
      "const {box,finalRound,post} = input.objective",
      `
    const center={x:5.5,y:5.5}, o=input.objective
    const decode=n=>({x:n%12,y:Math.floor(n/12)})
    ${choice}
    const seen=input.awarenessGrid.cells.find(c=>c.absoluteX===primary.x && c.absoluteY===primary.y)
    const stale=!!seen && (seen.contents!=="EMPTY" && seen.contents!=="ENEMY_ACTIVE")
    const post=stale ? backup : primary`,
    )
    .replace("depth(p,box)\n      return ring", ring + "\n      return ring")
    .replace("soldierMemory:{}", "soldierMemory:{primary,post,stale}")
  assert(!src.includes("objective:{box") && src.includes("stale"))
  // A more aggressive second policy, consistent across all four ports.
  // It prioritises forming pairs and commits to contacts sooner.
  return role === "code"
    ? src
        .replace("pair === 1 ? 13", "pair === 1 ? 36")
        .replace("score -= 115", "score -= 48")
    : src
}
function revision(role, mode) {
  const source = policy(role, mode)
  const r = validatePracticeSource({
    source,
    sourceFormat: "typescript",
    includePrivateArtifact: true,
  })
  assert(r.ok, JSON.stringify(r.validation?.errors))
  return {
    ...r,
    source,
    id:
      "strategy-revision:workshop:typescript:" +
      (mode === "structured" ? "structured-v1:" : "") +
      r.sourceHash,
  }
}
const cutoff = Date.now() + 4 * 60 * 60 * 1000
for (const mode of modes) {
  if (shard !== "all" && shard !== mode) continue
  const rev = Object.fromEntries(
    ["post", "local", "code"].map((role) => [role, revision(role, mode)]),
  )
  assert.equal(new Set(Object.values(rev).map((r) => r.sourceHash)).size, 3)
  for (const [a, b] of pairs)
    for (const { id, name, initialBounds, terrainStones } of arenas)
      for (let index = 0; index < 4; index++) {
        const key = [mode, a, b, id.split(":")[1], index].join("_")
        const file = dir + "/" + key
        if (existsSync(file + ".json")) continue
        assert(Date.now() < cutoff, "Evening timebox reached")
        const { seed, bottomPlayerId, topPlayerId } = duelSlot(index)
        const [bottom, top] =
          bottomPlayerId === "player:duel:a"
            ? [rev[a], rev[b]]
            : [rev[b], rev[a]]
        const match = {
          matchId:
            "match:match-set:workshop:practice:duel-v1:00000000-aaaa-bbbb-cccc-000000000141:" +
            index,
          seed,
          bottomPlayerId,
          topPlayerId,
          bottomStrategyRevisionId: bottom.id,
          topStrategyRevisionId: top.id,
          arenaVariant: { id, name, initialBounds, terrainStones },
        }
        const input = {
          contractVersion: "local-workshop-v1",
          requestId: key,
          match,
          strategies: { bottom, top },
        }
        writeFileSync(file + ".json", JSON.stringify({ key, match }), {
          flag: "wx",
        })
        try {
          const { chronicle, finalState } = executePractice(
            verifyPractice(admitPractice(input)),
          )
          writeFileSync(file + ".gz", gzipSync(JSON.stringify(chronicle)))
          const violations = chronicle.events.filter(
            (e) => e.type === "RUNTIME_VIOLATION",
          ).length
          console.log(key, finalState.outcome, violations)
          if (violations) throw Error("Player violation")
        } catch (e) {
          writeFileSync(file + ".error", String(e))
          throw e
        }
      }
}
