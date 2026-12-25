// Independent watchdog for director death or a stalled event loop. A normal
// job completion disarms this process after the parent confirms cleanup.
import assert from "node:assert/strict"
import process from "node:process"
import { setTimeout, clearTimeout } from "node:timers"
import { cleanup, stopGroup } from "./supervision.mjs"

const [session, group, deadline] = process.argv.slice(2)
assert(
  /^[a-f0-9-]{36}$/.test(session) && Number.isSafeInteger(Number(deadline)),
)
let settled = false
async function stop() {
  if (settled) return
  settled = true
  try {
    await stopGroup(Number(group))
  } finally {
    await cleanup(session, undefined, true)
    process.stdin.destroy()
  }
}
const timer = setTimeout(stop, Math.max(0, Number(deadline) - Date.now()))
process.stdin.on("data", () => {
  settled = true
  clearTimeout(timer)
})
process.stdin.on("end", () => {
  clearTimeout(timer)
  void stop()
})
