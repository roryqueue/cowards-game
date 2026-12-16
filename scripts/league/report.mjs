import { existsSync, readFileSync } from "node:fs"
import {
  read,
  write,
  state,
  releasePath,
  lastDay,
  comparisonLabel,
} from "./store.mjs"

export function report(dir) {
  const st = state(dir)
  const days = []
  for (let n = 1; n <= lastDay(st); n++) {
    if (!existsSync(releasePath(dir, n))) break
    days.push(read(releasePath(dir, n)))
  }
  if (!days.length) return
  const comparisons = []
  for (const n of [3, 6]) {
    const path = dir + "/public/" + comparisonLabel(n) + ".json"
    if (n <= days.length && existsSync(path))
      comparisons.push({ ...read(path), checkpoint: n })
  }
  const data = {
    days,
    comparisons,
    challenge: !!st.challenge,
    training: !!st.training,
    total: st.challenge ? 6 : lastDay(st),
  }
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
