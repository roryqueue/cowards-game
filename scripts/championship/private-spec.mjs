// Only the single-Match process resolves @cowards/spec here. The public
// manifest, canonical parser, engine and official arenas remain immutable.
export * from "../../packages/spec/src/index.ts"
import {
  CANONICAL_ARENA_CATALOG_V1_37 as official,
  deriveArenaSemanticGeometryHashV137,
  validAtlasSetup,
  atlasGeometry,
} from "../../packages/spec/src/index.ts"
import { job } from "./job.mjs"
import assert from "node:assert/strict"
const arena = job.match.arenaVariant
let catalog = official
if (!official.arenas.some((a) => a.id === arena.id)) {
  assert(validAtlasSetup(arena))
  assert(arena.atlasStarts || /^arena:fixture-[a-z0-9-]+:v1$/.test(arena.id))
  const entry = {
    ...arena,
    version: "v1",
    arenaOwnedSetup: {},
    status: "active",
    schedulable: true,
  }
  entry.semanticGeometryHash = arena.atlasStarts
    ? "sha256:" + atlasGeometry(arena.atlasStarts, arena.terrainStones)
    : deriveArenaSemanticGeometryHashV137(entry)
  catalog = { ...official, arenas: [...official.arenas, entry] }
}
export const CANONICAL_ARENA_CATALOG_V1_37 = catalog
