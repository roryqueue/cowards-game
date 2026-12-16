import type { PlayerSide } from "@cowards/spec"

export function StartingSide({
  side,
  onChange,
  disabled,
}: {
  side: PlayerSide
  onChange: (side: PlayerSide) => void
  disabled?: boolean
}) {
  return (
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
  )
}
