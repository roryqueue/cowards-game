import { expect, it } from "vitest"
import { authEntry } from "./entry.js"

it("only returns to known local pages and preserves invitation and starter priority", () => {
  const room = "12345678-1234-1234-1234-123456789abc"
  expect(
    authEntry({ room, starter: "new", next: "coach" }, true),
  ).toMatchObject({
    suffix: "?room=" + room,
    destination: "/competitions?id=" + room,
  })
  expect(authEntry({ starter: "1", next: "workshop" }, true).destination).toBe(
    "/workshop?starter=1",
  )
  expect(authEntry({ next: "coach" }, true).destination).toBe("/workshop/coach")
  for (const entry of [
    authEntry({ next: "workshop" }, false),
    authEntry({ next: "//example.org" }, true),
    authEntry({}, true),
  ])
    expect(entry).toMatchObject({ suffix: "", destination: "/account" })
})
