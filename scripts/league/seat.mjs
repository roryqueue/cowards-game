import { readFileSync } from "node:fs"
import { directory } from "./store.mjs"
import { author, practice } from "./actions.mjs"
process.umask(0o077)
const [id, s, n, action, ...args] = process.argv.slice(2)
try {
  const call = author(directory(id), s, Number(n))
  const input =
    action === "playground" && args[1]
      ? { ...JSON.parse(args[0]), source: readFileSync(args[1], "utf8") }
      : action === "status" && args[0] && !args[0].startsWith("{")
        ? { draft: readFileSync(args[0], "utf8") }
        : action === "submit" ||
            action === "validate" ||
            action === "save_candidate"
          ? {
              source: readFileSync(args[0], "utf8"),
              ...(action === "save_candidate"
                ? {
                    label: args[1],
                    statement: args[2] ?? "",
                    notebook: args[3] ?? "",
                  }
                : action === "submit"
                  ? { statement: args[1] ?? "", notebook: args[2] ?? "" }
                  : {}),
            }
          : JSON.parse(args[0] ?? "{}")
  const result =
    action === "practice"
      ? await practice(call, input)
      : await call(action, input)
  // Only format the read-only calls built by the seat, never player text.
  if (action === "practice" || action === "result") {
    for (const next of result.followUps ?? []) {
      const json = JSON.stringify(next.args).replaceAll("'", "'\\''")
      next.command = `node --import tsx scripts/league/seat.mjs ${id} ${s} ${Number(n)} ${next.tool} '${json}'`
    }
  }
  console.log(JSON.stringify(result, null, 2))
} catch (e) {
  console.error(e.message, e.details ?? "")
  process.exitCode = 1
}
