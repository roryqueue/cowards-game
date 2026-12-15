import { roomHref, roomId, withRoom } from "../room-invitation.js"
import { workshopEntry } from "../workshop/entry.js"

export type AuthQuery = {
  next?: string
  starter?: string
  room?: string | string[]
}

// Preserve intent across switching forms. Never accept a return URL.
export function authEntry(query: AuthQuery, local: boolean) {
  const room = roomId(query.room)
  const starter = local && !room ? workshopEntry(query.starter) : ""
  if (room)
    return {
      room,
      starter,
      suffix: withRoom("", room),
      destination: roomHref(room),
    }
  if (starter) {
    const suffix = "?starter=" + starter
    return { room, starter, suffix, destination: "/workshop" + suffix }
  }
  if (local && (query.next === "workshop" || query.next === "coach"))
    return {
      room,
      starter,
      suffix: "?next=" + query.next,
      destination: query.next === "coach" ? "/workshop/coach" : "/workshop",
    }
  return { room, starter, suffix: "", destination: "/account" }
}
