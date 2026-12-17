// Portable viewer for copies of completed, released Matches. No director,
// accounts, database, Strategy execution or access to a running season.
import assert from "node:assert/strict"
import { readFileSync, writeFileSync } from "node:fs"
import { parseDuelMatchId } from "@cowards/spec"
import { spriteChoiceSchema } from "@cowards/spec/local-sprites"
import {
  buildReadyReplayFromStoredChronicle,
  parsePracticeChronicle,
  replayBoardRealismError,
} from "../../apps/web/app/matches/replay-ready.ts"
import { presentation } from "../../apps/web/app/matches/[matchId]/replay/presentation.ts"
import { game } from "../balance/arenas/frames.mjs"
import { studySprites, poses } from "../balance/arenas/sprites.mjs"
import { modelSprite } from "./sprites.mjs"

export function leagueViewer(rows, demo = false) {
  assert(rows.length)
  const sprites = studySprites()
  const openings = new Map()
  const costumes = new Map()
  const games = rows.map(({ replay, bottom, top, first, art }, i) => {
    assert(typeof bottom === "string" && typeof top === "string")
    assert.equal(replay.status, "ready")
    assert.equal(replay.mode, "public")
    assert.equal(replay.projection.viewer.access, "public")
    const { metadata, states } = replay
    assert.equal(replayBoardRealismError(states, metadata.arenaVariantId), null)
    assert(["WIN", "DRAW"].includes(states.at(-1).outcome?.type))
    const look = presentation(metadata, false, { bottom, top })
    assert(look.environment)
    const arena = look.environment === "garden" ? "cross" : "smoke"
    const { soldiers, terrainStones } = states[0].board
    const setup = {
      soldiers: soldiers.toSorted((a, b) => a.id.localeCompare(b.id)),
      terrainStones: terrainStones.toSorted((a, b) => a.y - b.y || a.x - b.x),
    }
    const slot = parseDuelMatchId(metadata.matchId) ?? {
      bottomPlayerId: metadata.bottomPlayerId,
      initialInitiativePlayerId:
        first === "Blue" ? metadata.bottomPlayerId : metadata.topPlayerId,
    }
    const packed = game(
      {
        key: "match-no-" + (i + 1) + "-" + arena,
        bottom,
        top,
        setup,
        match: metadata,
        slot,
      },
      replay,
    )
    const opening = {
      key: arena,
      name: look.arena,
      terrain: setup.terrainStones,
      pieces: packed.frames[0][6],
    }
    if (openings.has(arena)) assert.deepEqual(openings.get(arena), opening)
    openings.set(arena, opening)
    packed.art = ["bottom", "top"].map((seat) => {
      const team = look[seat]
      const choice = art?.[seat]
      // A frozen custom set or explicit built-in takes precedence over
      // optional model artwork for recordings without a sprite snapshot.
      const selected =
        typeof choice === "string"
          ? modelSprite({ name: choice, model: choice, family: choice })
          : null
      if (typeof choice === "string") assert(selected, "Unknown model costume")
      const costume = selected
        ? { set: selected }
        : choice && spriteChoiceSchema.parse(choice)
      if (!costume || costume.id === "auto") return team.art
      if (!costume.set) return costume.id
      const key = JSON.stringify(costume.set)
      const id = costumes.get(key) ?? "custom" + costumes.size
      costumes.set(key, id)
      sprites[team.side + id] ??= poses({ ...team, custom: costume })
      return id
    })
    return packed
  })
  const template = readFileSync(
    new URL("../balance/arenas/viewer.html", import.meta.url),
    "utf8",
  )
  const data = {
    games,
    openings: [...openings.values()],
    sprites,
    study: "league",
  }
  return template
    .replace("Arena study", "Model League")
    .replace(
      "STRUCTURED ORDERS · STONE COVER",
      demo ? "VANGUARD VS RECKLESS · GUEST COSTUMES" : "LOCAL · UNRANKED",
    )
    .replace(
      "ARENA STUDY · V2.2",
      demo ? "SPRITE DEMO · SMOKE" : "MODEL LEAGUE",
    )
    .replace(/\/\*DATA\*\/\s*null/, () =>
      JSON.stringify(data).replaceAll("<", "\\u003c"),
    )
}

if (import.meta.main) {
  const [manifest, target] = process.argv.slice(2)
  assert(
    manifest && target,
    "Expected a manifest (or --demo) and a new HTML path",
  )
  const demo = manifest === "--demo"
  const read = (file) => JSON.parse(readFileSync(file, "utf8"))
  let rows
  if (demo) {
    const { firstRecording } =
      await import("../../apps/web/app/learn/recording.ts")
    rows = [
      ["trained", "Astra", "Sol"],
      ["original", "Luna", "Terra"],
    ].map(([version, bottom, top]) => ({
      replay: firstRecording(undefined, version),
      bottom: "Vanguard · " + bottom,
      top: "Reckless · " + top,
      first: "Blue",
      art: { bottom, top },
    }))
  } else {
    rows = read(manifest).map(({ file, bottom, top, art }) => {
      const c = read(file)
      const id = c.reproducibility.matchId
      assert(parseDuelMatchId(id))
      const replay = buildReadyReplayFromStoredChronicle(
        parsePracticeChronicle(id, c),
        {},
      )
      return { replay, bottom, top, art }
    })
  }
  writeFileSync(target, leagueViewer(rows, demo), { flag: "wx" })
}
