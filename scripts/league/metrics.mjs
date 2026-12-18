// Private, best-effort measurements. Never persist arguments, responses or error text.
import { appendFileSync, existsSync, readFileSync } from "node:fs"
import { Buffer } from "node:buffer"
import { performance } from "node:perf_hooks"
import { clientError, tools } from "../../apps/mcp/league.mjs"
export async function measured(path, name, run) {
  const start = performance.now()
  let code = "ok",
    bytes = 0
  try {
    const value = await run()
    bytes = Buffer.byteLength(JSON.stringify(value))
    return value
  } catch (error) {
    code = clientError(error).code
    throw error
  } finally {
    try {
      const tool = Object.hasOwn(tools, name) ? name : "unknown"
      appendFileSync(
        path + ".usage",
        JSON.stringify({
          tool,
          code,
          ms: Math.round(performance.now() - start),
          bytes,
        }) + "\n",
        { mode: 0o600 },
      )
    } catch {
      // An accounting failure must never invite replay of a completed write.
    }
  }
}
export function metrics(path) {
  if (!existsSync(path + ".usage")) return null
  const byTool = {},
    failures = {}
  let calls = 0
  for (const line of readFileSync(path + ".usage", "utf8").split("\n")) {
    if (!line) continue
    let row
    try {
      row = JSON.parse(line)
    } catch {
      continue
    }
    const { tool, code, ms, bytes } = row
    const item = (byTool[tool] ??= { calls: 0, ms: 0, bytes: 0, failed: 0 })
    calls++
    item.calls++
    item.ms += ms
    item.bytes += bytes
    if (code !== "ok") {
      item.failed++
      failures[code] = (failures[code] ?? 0) + 1
    }
  }
  return { calls, byTool, failures }
}
