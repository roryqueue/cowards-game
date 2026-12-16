import { settingsForRevision, type DraftSettings } from "./local-draft.js"
import type { PlayerSide, SoloInitiative } from "@cowards/spec"

export function StartingSide({
  side,
  initiative,
  onInitiative,
  onChange,
  disabled,
}: {
  initiative: SoloInitiative
  onInitiative: (order: SoloInitiative) => void
  side: PlayerSide
  onChange: (side: PlayerSide) => void
  disabled?: boolean
}) {
  return (
    <>
      <label>
        <span className="workshop-label">Starting side</span>{" "}
        <select
          autoComplete="off"
          value={side}
          disabled={disabled}
          onChange={(event) =>
            onChange(event.target.value === "top" ? "top" : "bottom")
          }
        >
          <option value="bottom">Bottom · Blue</option>
          <option value="top">Top · Orange</option>
        </select>
      </label>
      <label>
        <span className="workshop-label">Initial initiative</span>{" "}
        <select
          autoComplete="off"
          value={initiative}
          disabled={disabled}
          onChange={(e) =>
            onInitiative(e.target.value === "second" ? "second" : "first")
          }
        >
          <option value="first">Act first</option>
          <option value="second">Act second</option>
        </select>
      </label>
    </>
  )
}

export function PersonalOpponents({
  revisions,
  settings,
}: {
  revisions: { id: string; label?: string | undefined; sourceFormat: string }[]
  settings: DraftSettings
}) {
  if (!revisions.length) return null
  return (
    <optgroup label="My revisions">
      {revisions.map((r) => {
        const other = settingsForRevision(r.id)
        const compatible =
          other.orderContract === settings.orderContract &&
          other.visibility === settings.visibility
        return (
          <option key={r.id} value={r.id} disabled={!compatible}>
            {r.label || r.sourceFormat} · {r.id.slice(-8)}
            {compatible ? "" : " · Different settings"}
          </option>
        )
      })}
    </optgroup>
  )
}
