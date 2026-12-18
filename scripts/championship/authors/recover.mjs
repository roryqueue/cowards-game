// Interrupt one synthetic transport, restore its files and deadline and
// confirm that the other author need not repeat a completed window.
import assert from "node:assert/strict"
import console from "node:console"
import { mkdtempSync, rmSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { fixture } from "../format.mjs"
import { prepare, Season } from "../season.mjs"
import { wave } from "./loop.mjs"
import { scripted } from "./double.mjs"

const root = mkdtempSync(tmpdir() + "/cg-recovery-")
const dir = root + "/pilot"
try {
  const config = fixture(2, 2)
  const plan = {
    fixture: true,
    days: 2,
    policy: "A",
    calls: 12,
    qualification: 1,
    identity: 1,
    cup: 3,
    computeUsd: 1,
    contingencyUsd: 1,
    entries: config.teams.map(({ model }, i) => ({
      model,
      transport: i ? "ollama" : "responses",
      digest: "fixture",
    })),
  }
  prepare(dir, config)
  let s = new Season(dir)
  s.open()
  const [a, b] = s.teams
  const shell = (command) => ({ tool: "shell", args: { command } })
  const submit = { tool: "submit", args: { file: "draft.ts" } }
  const finish = { tool: "finish" }
  const draft = shell("cp /game/control.ts draft.ts")
  await assert.rejects(
    wave(s, plan, {
      width: 2,
      doubles: {
        [a]: scripted([draft], (_, index) => {
          if (index === 1) throw Error("SENSITIVE_MARKER")
        }),
        [b]: scripted([draft, submit, finish]),
      },
    }),
    /interrupted/,
  )
  const deadline = s.current[a].deadline
  const locked = s.current[b].locked
  assert(locked)
  assert(
    !readFileSync(dir + "/state.json", "utf8").includes("SENSITIVE_MARKER"),
  )
  s = new Season(dir)
  s.reconcile(a)
  const result = await wave(s, plan, {
    width: 1,
    doubles: {
      [a]: scripted(
        [shell("test -s draft.ts && echo restored"), submit, finish],
        (packet, i) => {
          if (!i) assert.deepEqual(packet.feedback.files, ["draft.ts"])
          if (i === 1) assert.equal(packet.feedback.stdout.trim(), "restored")
        },
      ),
    },
  })
  assert.equal(s.current[a].deadline, deadline)
  assert.equal(s.current[b].locked, locked)
  assert.equal(result.balance.uncertainRequests, 1)
  assert.equal(s.current[a].usage.length, 5)
  assert.equal(s.current[b].usage.length, 3)
  s.freeze()
  console.log(
    "Recovered one interrupted request without resetting the clock, allowance or other lock.",
  )
} finally {
  rmSync(root, { recursive: true, force: true })
}
