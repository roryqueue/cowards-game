// Readable copies of the two Scout ports for the Workshop comparison.
// The scored run uses the frozen, unformatted sources in roster.mjs.
import { mkdirSync, writeFileSync } from "node:fs"
import { format } from "prettier"
import { roster, dir, counter } from "./study.mjs"
if (counter) throw Error("Trial starters use Clear")
mkdirSync(dir, { recursive: true, mode: 0o700 })
for (const orders of ["json-v1", "structured-v1"]) {
  const code = roster(orders)
    .scout.replace(
      "const bearings",
      `// Adjust these values or change a decision below.
const pushBonus=42
const edgePenalty=32
const bearings`,
    )
    .replace("250 : 42", "250 : pushBonus")
    .replace("-180 : -32", "-180 : -edgePenalty")
  const source = await format(code, { parser: "typescript", semi: false })
  writeFileSync(dir + "/" + orders + ".txt", source)
}
