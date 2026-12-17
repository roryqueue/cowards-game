import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import {
  customSpriteSchema,
  spriteLibrarySchema,
  spriteSetSchema,
} from "@cowards/spec/local-sprites"

const sets = new Map(
  ["Astra", "Sol", "Luna", "Terra"].map((name) => [
    name.toLowerCase(),
    spriteSetSchema.parse(
      JSON.parse(
        readFileSync(
          new URL("./sprites/" + name + ".json", import.meta.url),
          "utf8",
        ),
      ),
    ),
  ]),
)

export function modelSprite(team) {
  const suffix = team.model.toLowerCase().split("-").at(-1)
  return (
    sets.get(suffix) ??
    sets.get(team.family.toLowerCase()) ??
    sets.get(team.name.toLowerCase())
  )
}

// Register once per entrant. Preserve an operator's explicit costume choice.
// If a write was interrupted, recover the same immutable set by name and content.
export async function entrantSprite(api, team) {
  const set = modelSprite(team)
  if (!set) return
  const path = "workshop/sprites"
  const library = await api.requestData(path, spriteLibrarySchema)
  if (library.defaultId !== "auto") return library.defaultId
  const saved =
    library.sets.find((s) => s.set.name === set.name) ??
    (await api.requestData(path, customSpriteSchema, set))
  assert.deepEqual(
    saved.set,
    set,
    "Different art already exists under this model name",
  )
  return saved.id
}
