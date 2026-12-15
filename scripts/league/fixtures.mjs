// One scripted day and a private practice to exercise the production-shaped loop.
import assert from "node:assert/strict"
import { author, practice } from "./actions.mjs"
import { seats, summary } from "./store.mjs"

export async function fixtures(dir) {
  const st = summary(dir)
  assert(
    st.fixtures && st.day === 1 && st.stage === "open",
    "Only for a fresh fixture opening",
  )
  for (const s of seats) {
    const call = author(dir, s, 1)
    const status = await call("status")
    if (status.locked) continue
    const { example } = await call("start")
    const source =
      example.replace(
        'type: "TURN", direction: "UP"',
        'type: "TURN_TO_STONE"',
      ) +
      "\n// " +
      s
    await call("submit", {
      source,
      statement: "Testing " + s,
      notebook: "private fixture",
    })
    if (s === "a" && !status.practiceUsed)
      assert.equal(
        (
          await practice(call, {
            opponent: "cautious",
            arena: "standard-cross",
          })
        ).status,
        "complete",
      )
    await call("finish")
  }
}
