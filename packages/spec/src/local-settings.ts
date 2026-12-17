export { geometry } from "./geometry.js"
// Local-only modifiers on immutable revision IDs. Absence retains the exact
// historical JSON / Clear IDs, including unmodified opponent hashes.
export const visibilityLabels = {
  "clear-v1": "Clear",
  "stone-cover-v1": "Stone cover",
  "full-cover-v1": "Full cover",
} as const
export type LocalVisibility = keyof typeof visibilityLabels
export const isLocalVisibility = (value: unknown): value is LocalVisibility =>
  typeof value === "string" && Object.hasOwn(visibilityLabels, value)

export function revisionVisibility(id: string): LocalVisibility {
  if (id.includes(":stone-cover-v1:")) return "stone-cover-v1"
  if (id.includes(":full-cover-v1:")) return "full-cover-v1"
  return "clear-v1"
}

export const localOrderContracts = ["json-v1", "structured-v1"] as const
export type LocalOrderContract = (typeof localOrderContracts)[number]
export const revisionOrders = (id: string): LocalOrderContract =>
  id.includes(":structured-v1:") ? "structured-v1" : "json-v1"

export const coordinateModes = ["global-v1", "relative-v1"] as const
export type CoordinateMode = (typeof coordinateModes)[number]
export const isCoordinateMode = (v: unknown): v is CoordinateMode =>
  v === "global-v1" || v === "relative-v1"
export const revisionCoordinates = (id: string): CoordinateMode =>
  id.includes(":relative-v1:") ? "relative-v1" : "global-v1"

export const callbackVersions = ["classic", "author-v1"] as const
export type CallbackVersion = (typeof callbackVersions)[number]
export const isCallbackVersion = (v: unknown): v is CallbackVersion =>
  v === "author-v1" || v === "classic"
export const revisionCallbacks = (id: string): CallbackVersion =>
  id.includes(":author-v1:") ? "author-v1" : "classic"

export function localRevisionModifiers(
  orders: LocalOrderContract = "json-v1",
  visibility: LocalVisibility = "clear-v1",
  coordinateMode: CoordinateMode = "global-v1",
  callbacks: CallbackVersion = "classic",
) {
  if (
    !callbackVersions.includes(callbacks) ||
    !isCoordinateMode(coordinateMode) ||
    !isLocalVisibility(visibility) ||
    !localOrderContracts.includes(orders)
  )
    throw new Error("Unknown local settings.")
  return (
    (callbacks === "author-v1" ? "author-v1:" : "") +
    (coordinateMode === "relative-v1" ? "relative-v1:" : "") +
    (orders === "structured-v1" ? orders + ":" : "") +
    (visibility === "clear-v1" ? "" : visibility + ":")
  )
}

export function matchOrders(bottom: string, top: string) {
  const contract = revisionOrders(bottom)
  if (revisionOrders(top) !== contract)
    throw new Error("Both revisions must use the same order format.")
  if (revisionVisibility(bottom) !== revisionVisibility(top))
    throw new Error("Both revisions must use the same visibility.")
  return contract
}

export const PERSONAL_OPPONENT = "player:opponent:personal"
export const isLocalRevision = (id: unknown): id is string =>
  typeof id === "string" &&
  /^strategy-revision:workshop:(typescript|python|rust|zig):(?:author-v1:)?(?:relative-v1:)?(?:structured-v1:)?(?:(?:stone|full)-cover-v1:)?[0-9a-f]{64}$/.test(
    id,
  )
