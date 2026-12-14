import { z } from "zod"
import { StrategyResultSchema } from "./schemas.js"
import type { BoardBounds } from "./types.js"

// A local selection contract over the existing v1.19 transport. Both revision
// IDs survive in Match state and Chronicle snapshots, including after reload.
// Historical IDs never contained this version segment.
export const localOrderContracts = ["json-v1", "structured-v1"] as const
export type LocalOrderContract = (typeof localOrderContracts)[number]
export const revisionOrders = (id: string): LocalOrderContract =>
  id.includes(":structured-v1:") ? "structured-v1" : "json-v1"

export function matchOrders(bottom: string, top: string) {
  const contract = revisionOrders(bottom)
  if (revisionOrders(top) !== contract)
    throw new Error("Both revisions must use the same order format.")
  return contract
}

// Zod record reconstruction can omit prototype keys. Check raw own
// fields before any object schema has a chance to rebuild the value.
const rawObject = z
  .unknown()
  .refine(
    (v) =>
      typeof v === "object" && v !== null && !Object.hasOwn(v, "__proto__"),
    "Unexpected field",
  )
const integer = z
  .number()
  .int()
  .transform((n) => (n === 0 ? 0 : n))
export const StructuredObjectiveV1Schema = rawObject
  .pipe(
    z.strictObject({
      targetX: integer,
      targetY: integer,
      signal: z
        .number()
        .int()
        .min(0)
        .max(15)
        .transform((n) => (n === 0 ? 0 : n)),
    }),
  )
  .transform(({ targetX, targetY, signal }) => ({ targetX, targetY, signal }))

const structuredSelection = rawObject.pipe(
  StrategyResultSchema.extend({
    activationOrders: z.array(
      rawObject.pipe(
        z
          .strictObject({
            soldierId: z.string().min(1),
            objective: StructuredObjectiveV1Schema.optional(),
          })
          .refine(
            (order) => !("objective" in order) || order.objective !== undefined,
          ),
      ),
    ),
  }).strict(),
)

// D-09 applies after transport byte/JSON checks, before ANY order parsing.
export function parseRetainedSelection(
  value: unknown,
  quota: number,
  contract: LocalOrderContract,
  bounds: BoardBounds,
) {
  const retained =
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    "activationOrders" in value &&
    Array.isArray(value.activationOrders)
      ? { ...value, activationOrders: value.activationOrders.slice(0, quota) }
      : value
  if (contract === "json-v1") return StrategyResultSchema.safeParse(retained)
  return structuredSelection
    .superRefine(({ activationOrders }, ctx) => {
      activationOrders.forEach(({ objective: o }, i) => {
        if (
          o &&
          (o.targetX < bounds.minX ||
            o.targetX > bounds.maxX ||
            o.targetY < bounds.minY ||
            o.targetY > bounds.maxY)
        ) {
          ctx.addIssue({
            code: "custom",
            path: ["activationOrders", i, "objective"],
            message: "Target outside current board bounds.",
          })
        }
      })
    })
    .safeParse(retained)
}
