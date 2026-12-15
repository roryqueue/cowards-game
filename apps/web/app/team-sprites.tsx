"use client"

import { useEffect, useState } from "react"
import {
  builtInSprites,
  spriteName,
  type SpriteLibrary,
} from "@cowards/spec/local-sprites"
import { costume } from "./matches/[matchId]/replay/presentation.js"
import { pixels, type Pose } from "./matches/[matchId]/replay/pixel-art.js"
import styles from "./team-sprites.module.css"

interface Props {
  library: SpriteLibrary
  value: string
  disabled: boolean
  onChange: (id: string) => void
}
export function SpritePicker({ library, value, disabled, onChange }: Props) {
  const options = [...builtInSprites, ...library.sets]
  const choice = options.find((s) => s.id === value) ?? builtInSprites[0]
  const automatic = choice.id === "auto"
  function preview(
    side: "Blue" | "Orange",
    facing: Pose["facing"],
    caption: string,
    stoneRows = 0,
  ) {
    const team = {
      name: spriteName(choice),
      side,
      ...costume(choice, side === "Blue" ? "rook" : "fox"),
    }
    // Group same-color pixels into paths so a preview only needs a few SVG nodes.
    const paths = new Map<string, string>()
    for (const { x, y, fill } of pixels(team, {
      facing,
      shock: false,
      stoneRows,
    })) {
      if (fill) paths.set(fill, (paths.get(fill) ?? "") + `M${x} ${y}h1v1h-1Z`)
    }
    return (
      <div>
        <svg viewBox="0 0 16 16" aria-hidden="true" shapeRendering="crispEdges">
          {Array.from(paths, ([fill, d]) => (
            <path key={fill} fill={fill} d={d} />
          ))}
        </svg>
        {caption}
      </div>
    )
  }
  return (
    <div className={styles.picker}>
      <div>
        <label>
          Team sprite
          <select
            disabled={disabled}
            value={value}
            onChange={(e) => onChange(e.target.value)}
          >
            {options.map((s) => (
              <option key={s.id} value={s.id}>
                {spriteName(s)}
                {library.defaultId === s.id ? " · Default" : ""}
              </option>
            ))}
          </select>
        </label>
        <p className="workshop-muted">
          {automatic
            ? "Arcade assigns Rook or Fox to each team."
            : "Your Soldiers keep this look as they swap sides in Arcade."}
        </p>
      </div>
      <div
        className={styles.strip}
        role="img"
        aria-label={spriteName(choice) + " Arcade preview"}
      >
        {preview("Blue", "DOWN", automatic ? "Rook" : "Blue")}
        {preview("Orange", "DOWN", automatic ? "Fox" : "Orange")}
        {preview("Blue", "UP", "Back")}
        {preview("Orange", "RIGHT", "Side")}
        {preview("Blue", "DOWN", "STONE", 16)}
      </div>
    </div>
  )
}

export function TeamSprites({
  library,
  handle,
}: {
  library: SpriteLibrary
  handle: string
}) {
  // Server HTML can be visible before React is listening for account changes.
  const [ready, setReady] = useState(false)
  useEffect(() => setReady(true), [])
  const [active, setActive] = useState(library.defaultId)
  const [selected, select] = useState(active)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState("")
  async function save() {
    setSaving(true)
    setMessage("")
    try {
      const response = await fetch("/api/workshop/sprites", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-workshop-account": handle,
        },
        body: JSON.stringify({ defaultId: selected }),
      })
      if (!response.ok || (await response.json()).defaultId !== selected)
        throw new Error()
      setActive(selected)
      setMessage("Default saved for new Matches.")
    } catch {
      setMessage(
        "Couldn’t confirm your default. Refresh to check your account and try again.",
      )
    } finally {
      setSaving(false)
    }
  }
  return (
    <section id="team-sprites" className={"app-panel " + styles.panel}>
      <h2>Team sprites</h2>
      <p>
        Choose a default for practice and competitions. You can change it for a
        single entry. Existing replays stay the same.
      </p>
      <SpritePicker
        library={{ ...library, defaultId: active }}
        value={selected}
        disabled={!ready || saving}
        onChange={(id) => {
          select(id)
          setMessage("")
        }}
      />
      <div className="app-actions">
        <button
          type="button"
          className="primary"
          disabled={saving || active === selected}
          onClick={() => void save()}
        >
          {saving ? "Saving…" : "Save default"}
        </button>
        <span role="status">{message}</span>
      </div>
      <p className="workshop-muted">
        Want a custom set? Ask your MCP agent to start with{" "}
        <code>get_sprite_template</code> and submit it to @{handle}. Refresh to
        see it here. Selected art and names appear in public replays.
      </p>
    </section>
  )
}
