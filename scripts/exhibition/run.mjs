import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import { existsSync } from "node:fs"
import { limit, protocol, pairsBrief } from "./design.mjs"
import { rawPath, rawBytes, verify } from "./evidence.mjs"
import { read, save, write } from "./session.mjs"

export function run(dir, state, stage) {
  assert(state[stage], "Freeze both revisions first")
  assert(
    !state.stop && !state.running,
    "Session stopped or unresolved reservation",
  )
  const { rows } = read(dir + "/" + stage + ".json")
  const repeats =
    stage === "calibration"
      ? state.repeats
      : [
          protocol(state.paired ? pairsBrief : undefined).repeats[
            stage === "initial" ? 0 : 1
          ],
        ]
  const extra = repeats.map((id) => rows.find((r) => r.key === id))
  assert(extra.every(Boolean))
  for (const row of [...rows, ...extra].entries()) {
    const [index, scheduled] = row
    const key = (index >= rows.length ? "repeat-" : "") + scheduled.key
    if (state.attempts[key]) {
      assert.deepEqual(
        verify(scheduled, rawBytes(dir, key)).record,
        state.attempts[key],
      )
      continue
    }
    if (limit - state.elapsed < 90_000) {
      state.stop = "Execution budget reserve reached"
      save(dir, state)
      break
    }
    assert(!existsSync(rawPath(dir, key)), "Untracked recording")
    state.attempts[key] = { status: "reserved" }
    state.running = key
    state.started = Date.now()
    save(dir, state)
    const child = spawnSync(
      process.execPath,
      [
        "--import",
        "tsx",
        fileURLToPath(new URL("worker.mjs", import.meta.url)),
        dir,
        stage,
        key,
      ],
      {
        encoding: "utf8",
        timeout: limit - state.elapsed,
        killSignal: "SIGKILL",
        env: { PATH: process.env.PATH, HOME: process.env.HOME },
      },
    )
    const duration = Date.now() - state.started
    state.elapsed += duration
    delete state.running
    delete state.started
    let record
    if (
      child.error?.code === "ETIMEDOUT" ||
      state.elapsed > limit ||
      duration < 0
    )
      record = { status: "system timeout" }
    else if (child.status !== 0)
      record = {
        status: existsSync(rawPath(dir, key))
          ? "integrity failure"
          : "system failure",
      }
    else record = JSON.parse(child.stdout)
    state.attempts[key] = record
    if (!["ok", "player violation"].includes(record.status))
      state.stop = key + " · " + record.status
    save(dir, state)
    if (child.stderr) write(dir + "/private/" + key + ".log", child.stderr)
    console.log(
      key,
      record.status,
      record.result ?? "–",
      duration,
      state.elapsed,
    )
    if (state.stop) break
  }
}
