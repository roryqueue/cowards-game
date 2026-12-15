import { existsSync, readFileSync } from "node:fs"
import { read, write, state, releasePath } from "./store.mjs"

export function report(dir) {
  const st = state(dir)
  const days = []
  for (let n = 1; n <= 3; n++) {
    if (!existsSync(releasePath(dir, n))) break
    days.push(read(releasePath(dir, n)))
  }
  if (!days.length) return
  const path = dir + "/public/comparison.json"
  const data = { days, comparison: existsSync(path) ? read(path) : null }
  const template = readFileSync(
    new URL("./report.html", import.meta.url),
    "utf8",
  )
  write(
    dir + "/public/index.html",
    template.replace("<!--season-->", () =>
      JSON.stringify(data).replaceAll("<", "\\u003c"),
    ),
  )
}
