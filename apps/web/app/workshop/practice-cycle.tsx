import { createContext, useContext, useState } from "react"
import type { PlaygroundPosition } from "@cowards/spec"

export type PracticeCycle = {
  revisionId: string
  setup: Extract<PlaygroundPosition, { method: "soldierBrain" }>
}
export const LoadCycle = createContext<((data: PracticeCycle) => void) | null>(
  null,
)

export function OpenCycle({
  matchId,
  sequence,
  revisionId,
}: {
  matchId: string
  sequence: number
  revisionId: string
}) {
  const load = useContext(LoadCycle)
  const [message, setMessage] = useState("")
  if (!load) return null
  async function open() {
    setMessage("Reading Cycle…")
    try {
      const response = await fetch("/api/workshop/inspect", {
        method: "POST",
        cache: "no-store",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          report: "playground",
          matchId,
          sequence,
          includeMemory: true,
          includeObjective: true,
        }),
      })
      if (!response.ok) throw Error()
      const data: PracticeCycle = await response.json()
      if (
        data.revisionId !== revisionId ||
        data.setup.method !== "soldierBrain"
      )
        throw Error()
      setMessage("")
      load?.(data)
    } catch {
      setMessage(
        "This Cycle’s full private input is unavailable. The playground is unchanged.",
      )
    }
  }
  return (
    <div>
      <button
        type="button"
        onClick={() => void open()}
        disabled={message === "Reading Cycle…"}
      >
        Open Cycle in playground
      </button>{" "}
      <small>
        Loads the recorded board, private memory and objective into the editor.
        Replaces the playground setup only. No code runs.
      </small>
      {message && <p role="status">{message}</p>}
    </div>
  )
}
