import { memo, useEffect, useState } from "react"
import { pixels } from "./pixel-art.js"
import {
  resolvePreset,
  type Preset,
  type Motion,
  type Presentation,
  type Team,
} from "./presentation.js"

export function usePresentation(local: boolean, look: Presentation) {
  const [choice, setChoice] = useState<Preset>(local ? "Arcade" : "Classic")
  const [motion, setMotion] = useState<Motion>("System")
  useEffect(() => {
    try {
      const art = window.localStorage.getItem("cowards.replay.preset")
      const mode = window.localStorage.getItem("cowards.replay.motion")
      if (art !== null) setChoice(art === "Arcade" ? "Arcade" : "Classic")
      if (mode === "On" || mode === "Off") setMotion(mode)
    } catch {
      /* Storage is optional in private windows. */
    }
  }, [])
  function save(key: string, value: string) {
    try {
      window.localStorage.setItem("cowards.replay." + key, value)
    } catch {
      /* Session-only choice. */
    }
  }
  const preset = resolvePreset(choice, look)
  const controls = (
    <div className="replay-settings">
      <div role="group" aria-label="Board style">
        {(["Arcade", "Classic"] as const).map((name) => (
          <button
            key={name}
            disabled={resolvePreset(name, look) !== name}
            aria-pressed={preset === name}
            onClick={() => {
              setChoice(name)
              save("preset", name)
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <label>
        Motion{" "}
        <select
          aria-label="Motion"
          value={motion}
          onChange={(event) => {
            const mode = event.target.value as Motion
            setMotion(mode)
            save("motion", mode)
          }}
        >
          <option>System</option>
          <option>On</option>
          <option>Off</option>
        </select>
      </label>
    </div>
  )
  return { preset, motion, controls }
}
const Portrait = memo(function Portrait({ team }: { team: Team }) {
  return (
    <svg
      data-sprite={team.custom?.set.name ?? team.art}
      viewBox="0 0 16 16"
      aria-hidden="true"
      shapeRendering="crispEdges"
    >
      {pixels(team).map((p) => (
        <rect
          key={p.x + 16 * p.y}
          x={p.x}
          y={p.y}
          width="1"
          height="1"
          fill={p.fill}
        />
      ))}
    </svg>
  )
})
export function Scoreboard({
  look,
  counts,
  preset,
}: {
  look: Presentation
  counts: Record<Team["side"], number>
  preset: Preset
}) {
  function score(team: Team) {
    return (
      <div data-side={team.side}>
        {preset === "Arcade" && <Portrait team={team} />}
        <div>
          <small>{team.side}</small>
          <b title={team.name}>{team.name}</b>
        </div>
        <strong>{counts[team.side]}</strong>
      </div>
    )
  }
  return (
    <div className="replay-score" aria-label="ACTIVE Soldiers">
      {score(look.bottom)}
      <div>
        <small>ACTIVE</small>
        <b>{look.arena}</b>
      </div>
      {score(look.top)}
    </div>
  )
}
