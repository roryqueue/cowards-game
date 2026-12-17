import { settingsForRevision, type DraftSettings } from "./local-draft.js"
import {
  CANONICAL_ARENA_CATALOG_V1_37,
  TOP_STARTING_POSITIONS,
  BOTTOM_STARTING_POSITIONS,
  halfTurn,
  type PlayerSide,
  type SoloInitiative,
} from "@cowards/spec"

export function StartingSide({
  side,
  standard,
  initiative,
  onInitiative,
  onChange,
  disabled,
}: {
  standard: boolean
  initiative: SoloInitiative
  onInitiative: (order: SoloInitiative) => void
  side: PlayerSide
  onChange: (side: PlayerSide) => void
  disabled?: boolean
}) {
  return (
    <>
      <label>
        <span className="workshop-label">Starting position</span>{" "}
        <select
          autoComplete="off"
          value={side}
          disabled={disabled}
          onChange={(event) =>
            onChange(event.target.value === "top" ? "top" : "bottom")
          }
        >
          <option value="bottom">Position A · Blue</option>
          <option value="top">Position B · Orange</option>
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
      <Opening side={side} standard={standard} />
    </>
  )
}

function Opening({ side, standard }: { side: PlayerSide; standard: boolean }) {
  const arena = CANONICAL_ARENA_CATALOG_V1_37.arenas.find(
    (a) => a.id === (standard ? "arena:standard-cross:v1" : "arena:smoke:v1"),
  )!
  const point =
    side === "top"
      ? halfTurn(arena.initialBounds).point
      : (p: { x: number; y: number }) => p
  const name = side === "bottom" ? "Position A" : "Position B"
  return (
    <figure
      style={{ margin: 0, display: "flex", alignItems: "center", gap: 10 }}
    >
      <svg
        role="img"
        aria-label={
          name +
          " · " +
          (standard ? "Standard Cross" : "Smoke") +
          " from your side"
        }
        width="108"
        height="108"
        viewBox="0 0 120 120"
        style={{ background: "#142133", borderRadius: 6 }}
      >
        {Array.from({ length: 11 }, (_, i) => (
          <path
            key={i}
            stroke="#314052"
            strokeWidth=".7"
            d={`M${10 * i + 10} 0v120M0 ${10 * i + 10}h120`}
          />
        ))}
        {arena.terrainStones.map(point).map(({ x, y }) => (
          <rect
            key={x + "," + y}
            x={10 * x + 1}
            y={10 * y + 1}
            width={8}
            height={8}
            fill="#c6c7af"
            rx={2}
          />
        ))}
        {[...BOTTOM_STARTING_POSITIONS, ...TOP_STARTING_POSITIONS]
          .map(point)
          .map(({ x, y }, i) => (
            <path
              key={i}
              transform={`translate(${10 * x + 5} ${10 * y + 5}) rotate(${y === 0 ? 180 : 0})`}
              fill={i < 8 ? "#65caff" : "#ff9d52"}
              d="M0 -4L4 4 0 2 -4 4Z"
            />
          ))}
      </svg>
      <figcaption style={{ fontSize: "0.82rem", maxWidth: 145 }}>
        {name} · Your view
        <br />
        You face ↑<br />
        Soldier 1 at (
        {
          point(
            (side === "top"
              ? TOP_STARTING_POSITIONS
              : BOTTOM_STARTING_POSITIONS)[0]!,
          ).x
        }
        ,11)
      </figcaption>
    </figure>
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
            {r.label || r.sourceFormat} · {r.id.slice(-8)} ·{" "}
            {other.coordinateMode === "relative-v1" ? "Player" : "Global"}
            {compatible ? "" : " · Different settings"}
          </option>
        )
      })}
    </optgroup>
  )
}
