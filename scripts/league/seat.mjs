import { readFileSync } from "node:fs"
import { directory } from "./store.mjs"
import { author, practice } from "./actions.mjs"
process.umask(0o077)
const [id, s, n, action, ...args] = process.argv.slice(2)
try {
  const call = author(directory(id), s, Number(n))
  const input =
    action === "submit" || action === "validate"
      ? {
          source: readFileSync(args[0], "utf8"),
          ...(action === "submit"
            ? { statement: args[1] ?? "", notebook: args[2] ?? "" }
            : {}),
        }
      : JSON.parse(args[0] ?? "{}")
  const result =
    action === "practice"
      ? await practice(call, input)
      : await call(action, input)
  console.log(JSON.stringify(result, null, 2))
} catch (e) {
  console.error(e.message, e.details ?? "")
  process.exitCode = 1
}
