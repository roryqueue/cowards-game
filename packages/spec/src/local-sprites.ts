import { z } from "zod"

export const builtInSprites = [
  { id: "auto", name: "Automatic" },
  { id: "rook", name: "Rook" },
  { id: "fox", name: "Fox" },
] as const
const builtin = z.enum(["auto", "rook", "fox"])
export const spriteIdSchema = z.union([builtin, z.uuid()])
const grid = z
  .array(
    z
      .string()
      .length(16)
      .regex(
        /^[.t0-7]+$/,
        "Use . for transparency, t for team color or a palette index 0–7.",
      ),
  )
  .length(16)
export const spriteSetSchema = z
  .strictObject({
    name: z
      .string()
      .trim()
      .min(1)
      .max(32)
      .regex(
        /^[\p{L}\p{N} _'-]+$/u,
        "Use letters, numbers, spaces, hyphens, apostrophes or underscores.",
      ),
    palette: z
      .array(z.string().regex(/^#[0-9a-fA-F]{6}$/, "Expected #RRGGBB."))
      .min(1)
      .max(8),
    front: grid,
    back: grid,
    right: grid,
  })
  .superRefine((set, ctx) => {
    if (
      builtInSprites.some(
        (s) => s.name.toLowerCase() === set.name.toLowerCase(),
      )
    )
      ctx.addIssue({
        code: "custom",
        path: ["name"],
        message: "Choose a name other than Automatic, Rook or Fox.",
      })
    const views = new Set<string>()
    for (const key of ["front", "back", "right"] as const) {
      const rows = set[key]
      const flat = rows.join("")
      const mirrored = rows.map((row) => [...row].reverse().join("")).join("")
      if (
        views.has(flat) ||
        (key === "right" && (flat === mirrored || views.has(mirrored)))
      )
        ctx.addIssue({
          code: "custom",
          path: [key],
          message:
            "Make each facing distinct, including the mirrored left view.",
        })
      views.add(flat)
      if (
        flat.replaceAll(".", "").length < 32 ||
        flat.split("t").length - 1 < 8
      )
        ctx.addIssue({
          code: "custom",
          path: [key],
          message:
            "Draw at least 32 visible pixels, including at least 8 team pixels (t).",
        })
      rows.forEach((row, y) => {
        const x = [...row].findIndex((c) => Number(c) >= set.palette.length)
        if (x >= 0)
          ctx.addIssue({
            code: "custom",
            path: [key, y],
            message:
              "Missing palette color " + row[x] + " at column " + (x + 1) + ".",
          })
      })
    }
  })
export type SpriteSet = z.infer<typeof spriteSetSchema>
export const customSpriteSchema = z.strictObject({
  id: z.uuid(),
  set: spriteSetSchema,
})
export const spriteChoiceSchema = z.union([
  z.strictObject({ id: builtin, name: z.string() }),
  customSpriteSchema,
])
export type SpriteChoice = z.infer<typeof spriteChoiceSchema>
export const spriteName = (choice: SpriteChoice) =>
  "set" in choice ? choice.set.name : choice.name
export const spriteLibrarySchema = z.strictObject({
  defaultId: spriteIdSchema,
  sets: z.array(customSpriteSchema),
})
export type SpriteLibrary = z.infer<typeof spriteLibrarySchema>
export type MatchSprites = {
  bottom: SpriteChoice | null
  top: SpriteChoice | null
}
