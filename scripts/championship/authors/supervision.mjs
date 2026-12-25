import assert from "node:assert/strict"
import { execFile, execFileSync } from "node:child_process"
import process from "node:process"
import { setTimeout as wait } from "node:timers/promises"
import { promisify } from "node:util"

const options = {
  env: { PATH: process.env.PATH },
  encoding: "utf8",
  timeout: 15000,
}
const run = promisify(execFile)
function list(session, job) {
  assert(/^[a-f0-9-]{36}$/.test(session))
  const args = ["ps", "-aq", "--filter", "label=cg.author=" + session]
  if (job !== undefined) {
    assert(/^[a-f0-9-]{36}$/.test(job))
    args.push("--filter", "label=cg.job=" + job)
  }
  return args
}
export function sessionIdle(session, job) {
  return !execFileSync("docker", list(session, job), options).trim()
}

export async function cleanup(session, job, interrupted = false) {
  // A killed docker run can still be creating the guest in the daemon.
  // Require consecutive empty listings after a kill. Never remove a peer.
  let empty = 0
  for (let i = 0; i < 12; i++) {
    const { stdout } = await run("docker", list(session, job), options)
    const ids = stdout.trim().split(/\s+/).filter(Boolean)
    if (ids.length) {
      empty = 0
      await run("docker", ["rm", "-f", ...ids], options).catch(() => {})
    } else if (!interrupted || ++empty === 4) return
    await wait(interrupted ? 250 : 100)
  }
  throw Error("Author cleanup failed")
}

export function groupAlive(group) {
  assert(Number.isSafeInteger(group) && group > 1)
  try {
    process.kill(-group, 0)
    return true
  } catch (error) {
    return error.code !== "ESRCH"
  }
}
export function killGroup(group) {
  assert(Number.isSafeInteger(group) && group > 1)
  try {
    process.kill(-group, "SIGKILL")
  } catch (error) {
    if (!["ESRCH", "EPERM"].includes(error.code)) throw error
  }
}
export async function stopGroup(group) {
  killGroup(group)
  for (let i = 0; i < 50 && groupAlive(group); i++) await wait(100)
  assert(!groupAlive(group), "Worker group still running")
}
