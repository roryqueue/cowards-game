// The director normally cancels its own process groups. This independent
// pipe also closes on a director crash, while the synchronous Go job may
// still be running. No Strategy data goes through it.
import assert from "node:assert/strict"
import process from "node:process"
import { execFileSync } from "node:child_process"
const [session, group] = process.argv.slice(2)
assert(/^[a-f0-9-]{36}$/.test(session) && Number(group) > 1)
function stop() {
  try {
    process.kill(-Number(group), "SIGKILL")
  } catch (e) {
    if (!["EPERM", "ESRCH"].includes(e.code)) throw e
  }
  const ids = execFileSync(
    "docker",
    ["ps", "-aq", "--filter", "label=cg.author=" + session],
    { encoding: "utf8", timeout: 10000 },
  ).trim()
  if (ids)
    execFileSync("docker", ["rm", "-f", ...ids.split(/\s+/)], {
      timeout: 10000,
    })
  process.exit()
}
let settled = false
process.stdin.on("data", () => {
  settled = true
})
process.stdin.on("end", () => {
  if (!settled) stop()
})
