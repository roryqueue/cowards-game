// Only carry a local room ID through setup. Never accept a redirect URL.
export function roomId(value: unknown): string {
  return typeof value === "string" &&
    /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value)
    ? value
    : ""
}
export const withRoom = (path: string, id: string) =>
  roomId(id) ? path + "?room=" + id : path
export const roomHref = (id: string) =>
  "/competitions?id=" + encodeURIComponent(id)
