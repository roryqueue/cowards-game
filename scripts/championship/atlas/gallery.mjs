import { readFileSync } from "node:fs"
import practice from "./practice.json" with { type: "json" }
import { screen } from "./geometry.mjs"
import { current } from "./generate.mjs"

const sampleNotes = [
  "The forward pairs start in contact. Which flank can you leave alone?",
  "One side has cover near home. Can the other bring its scouts back before the edges fall?",
]
function render(items, privateView) {
  const data = items.map((item) => ({ ...item, ...screen(item.board) }))
  return readFileSync(import.meta.dirname + "/gallery.html", "utf8")
    .replace(
      "Public practice",
      privateView ? "Private selection" : "Public practice",
    )
    .replace("/*BOARDS*/ []", () =>
      JSON.stringify(data).replaceAll("<", "\\u003c"),
    )
}
// Public export is constructed without a pool argument.
export const gallery = () =>
  render(
    practice.map((board, i) => ({
      board,
      note: sampleNotes[i],
      label: board.name,
    })),
    false,
  )
export function preview(pool, results) {
  return render(
    pool.slots.flatMap((slot, i) => {
      const selected = current(slot)
      return [
        selected,
        ...slot.options.filter((b) => b.id !== selected.id),
      ].map((board, n) => ({
        board,
        slot: i + 1,
        label:
          i +
          1 +
          " · " +
          board.name +
          " · " +
          slot.partition +
          (n ? " · option " + (slot.options.indexOf(board) + 1) : ""),
        note: slot.reason,
        edit: n ? null : slot.edits.at(-1)?.reason,
        report: n ? null : results[i],
        review: n ? null : slot.review?.reason,
      }))
    }),
    true,
  )
}
