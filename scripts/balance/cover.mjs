// Local, isolated, deterministic reproduction. No database writes or raw
// Chronicle export. See docs/local-alpha.md for the equivalent Workshop run.
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import {
  CANONICAL_ARENA_CATALOG_V1_37,
  localRevisionModifiers,
  practiceSeriesSlot,
} from "@cowards/spec"
import {
  admitPractice,
  verifyPractice,
  executePractice,
} from "../../apps/runtime-service/src/local.ts"
import { validatePracticeSource } from "../../apps/runtime-service/src/local-provider.ts"
import { peekSource } from "../../apps/web/app/workshop/peek.ts"
import {
  cautiousSource,
  recklessSource,
} from "../../packages/persistence/src/seed.ts"

const [
  orders = "json-v1",
  visibility = "stone-cover-v1",
  arena = "standard-cross",
  opponent = "cautious",
  focus,
] = process.argv.slice(2)
const modifiers = localRevisionModifiers(orders, visibility)
assert(opponent === "cautious" || opponent === "reckless")
const variant = CANONICAL_ARENA_CATALOG_V1_37.arenas.find(
  (a) =>
    a.id === "arena:" + arena + ":v1" && a.schedulable && a.status === "active",
)
assert(variant, "Choose smoke or standard-cross")
const { id, name, initialBounds, terrainStones } = variant
function revision(source) {
  const checked = validatePracticeSource({
    source,
    sourceFormat: "typescript",
    includePrivateArtifact: true,
  })
  assert(checked.ok, "Practice compiler rejected example")
  return {
    ...checked,
    source,
    id:
      "strategy-revision:workshop:typescript:" + modifiers + checked.sourceHash,
  }
}
const bottom = revision(peekSource),
  top = revision(opponent === "cautious" ? cautiousSource : recklessSource)
const requestId = [orders, visibility, arena, opponent, bottom.id, top.id].join(
  "/",
)
const hash = createHash("sha256").update(requestId).digest("hex")
const matchId =
  "match:match-set:workshop:practice:" +
  [
    hash.slice(0, 8),
    hash.slice(8, 12),
    hash.slice(12, 16),
    hash.slice(16, 20),
    hash.slice(20, 32),
  ].join("-") +
  ":0"
const match = {
  matchId,
  seed: practiceSeriesSlot(0).seed,
  arenaVariant: { id, name, initialBounds, terrainStones },
  bottomPlayerId: "player:workshop-local",
  topPlayerId: "player:opponent:" + opponent,
  bottomStrategyRevisionId: bottom.id,
  topStrategyRevisionId: top.id,
}
const { chronicle, finalState } = executePractice(
  verifyPractice(
    admitPractice({
      contractVersion: "local-workshop-v1",
      requestId,
      match,
      strategies: { bottom, top },
    }),
  ),
)
assert(!chronicle.events.some((e) => e.type === "RUNTIME_VIOLATION"))
console.log(
  matchId,
  name,
  orders,
  visibility,
  "Peek vs",
  opponent,
  finalState.outcome,
)
const symbols = {
  WALL: "×",
  UNKNOWN: "?",
  EMPTY: ".",
  TERRAIN_STONE: "#",
  FRIENDLY_ACTIVE: "B",
  ENEMY_ACTIVE: "O",
  FRIENDLY_STONE: "b",
  ENEMY_STONE: "o",
}
const actions = chronicle.events.filter(
  (e) =>
    e.type === "ACTION_EMITTED" &&
    e.context.actingPlayerId === match.bottomPlayerId,
)
if (focus)
  assert(
    actions.some((e) => e.sequence === Number(focus)),
    "Choose a Blue Action sequence",
  )
for (const e of actions) {
  if (focus && e.sequence !== Number(focus)) continue
  const obs = chronicle.events[e.sequence - 1]
  assert(
    obs.type === "AWARENESS_GRID_OBSERVED" &&
      obs.context.soldierId === e.context.soldierId,
  )
  const { cells } =
    chronicle.private.byPlayerId[match.bottomPlayerId][obs.privateRef]
      .awarenessGrid
  const { phaseNumber, roundNumber, cycleIndex, soldierId } = e.context
  const { type, direction = "" } = e.payload.action
  console.log(
    "#" + e.sequence,
    phaseNumber,
    roundNumber,
    cycleIndex + 1,
    soldierId,
    cells[12].absoluteX,
    cells[12].absoluteY,
    cells
      .map((c, i) => (i === 12 ? "S" : symbols[c.contents]))
      .join("")
      .match(/.{5}/g)
      .join("/"),
    type,
    direction,
    chronicle.events[e.sequence + 1].type,
  )
}
