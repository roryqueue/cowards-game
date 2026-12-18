import { readFileSync } from "node:fs"
import { directory } from "./store.mjs"
import { clientError } from "../../apps/mcp/league.mjs"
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
  const command = (tool, args) => {
    const json = JSON.stringify(args).replaceAll("'", "'\\''")
    return `node --import tsx scripts/league/seat.mjs ${id} ${s} ${Number(n)} ${tool} '${json}'`
  }
  if (action === "practice" || action === "result") {
    for (const next of result.followUps ?? [])
      next.command = command(next.tool, next.args)
    if (result.comparison?.replays)
      result.comparison.replayCommands = result.comparison.replays.map((args) =>
        command("replay", args),
      )
  }
  if (action === "replay" && result.playgroundPreview)
    result.previewCommand = command("playground", result.playgroundPreview)
  if (action === "inspect_activation") {
    const cycle = result.cycles.find((c) => c.observation)
    if (cycle)
      result.previewCommand = command("playground", {
        setup: {
          matchId: result.matchId,
          sequence: cycle.sequence,
          includeMemory: true,
          includeObjective: true,
        },
        preview: true,
      })
  }
  console.log(JSON.stringify(result))
} catch (e) {
  console.error(
    JSON.stringify(
      e instanceof SyntaxError
        ? {
            code: "invalid_request",
            error: "Pass valid JSON in a single argument.",
          }
        : e.code === "ENOENT"
          ? {
              code: "invalid_request",
              error: "Check the season and draft file.",
            }
          : clientError(e),
    ),
  )
  process.exitCode = 1
}
