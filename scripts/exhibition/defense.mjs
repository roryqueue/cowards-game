import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

export const defenders = [
  ["a1", "a2"],
  ["brace1", "brace2"],
  ["early1", "early2"],
]
export const defenseLabels = {
  a1: "Astra 1",
  a2: "Astra 2",
  contest: "Contest",
  brace1: "Brace 1",
  brace2: "Brace 2",
  early1: "Early 1",
  early2: "Early 2",
}
export const archiveHash =
  "c3828ce1933b8cf230f583a5b17c79d842f809d03bf28874a3be90a1b0447993"

export function defenseSources(sources) {
  const template = readFileSync(
    new URL("defense-probe.ts", import.meta.url),
    "utf8",
  )
  const out = {}
  for (const i of [1, 2]) {
    const source = sources["a" + i]
    assert.equal(source.split("export default").length, 2)
    const prefix = source.replace("export default", "const original =") + "\n"
    const early = template.replace("const early = false", "const early = true")
    assert.notEqual(template, early)
    out["brace" + i] = prefix + template
    out["early" + i] = prefix + early
  }
  return out
}
