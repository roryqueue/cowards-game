import { useMemo, useState } from "react"
import {
  halfTurn,
  type Direction,
  type ReplayFilters,
  type Perspective,
} from "@cowards/spec"
import type { ReplayReadyDto } from "../../types.js"
import { queryReplay, searchable } from "../../../workshop/replay-query.js"
import styles from "./practice-review.module.css"

const limit = 8
const numbers = (length: number) => Array.from({ length }, (_, i) => i + 1)
const label = (value: string | number) =>
  String(value)
    .replaceAll("_", " ")
    .replace("bottom-soldier-", "Blue ")
    .replace("top-soldier-", "Orange ")
export function EventSearch({
  data,
  view,
  onJump,
}: {
  data: ReplayReadyDto
  view: Perspective
  onJump: (sequence: number) => void
}) {
  const initial = { matchId: data.metadata.matchId, offset: 0, limit }
  const [filters, set] = useState<ReplayFilters>(initial)
  const turn = useMemo(() => halfTurn(data.states[0]!.board.bounds), [data])
  const direction =
    filters.direction && view === "top"
      ? turn.direction(filters.direction)
      : filters.direction
  const page = useMemo(
    () => queryReplay(data, { ...filters, direction, perspective: view }),
    [data, filters, direction, view],
  )
  const types = useMemo(
    () =>
      [
        ...new Set(
          data.projection.events.map((e) => e.type).filter(searchable),
        ),
      ].sort(),
    [data],
  )
  function field(
    key: Exclude<keyof ReplayFilters, "offset" | "limit" | "matchId">,
    name: string,
    options: readonly (string | number)[],
  ) {
    return (
      <label className={key === "eventType" ? styles.eventType : undefined}>
        {name}
        <select
          value={(key === "direction" ? direction : filters[key]) ?? ""}
          onChange={(e) => {
            const value = options.find((v) => String(v) === e.target.value)
            set({
              ...filters,
              [key]:
                key === "direction" && view === "top" && value
                  ? turn.direction(value as Direction)
                  : value,
              offset: 0,
            })
          }}
        >
          <option value="">Any</option>
          {options.map((v) => (
            <option key={v} value={v}>
              {label(v)}
            </option>
          ))}
        </select>
      </label>
    )
  }
  function link(sequence: number, text: string) {
    return (
      <a
        href={"?sequence=" + sequence + "&view=" + view}
        onClick={(e) => {
          if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
            return
          e.preventDefault()
          onJump(sequence)
        }}
      >
        {text}
      </a>
    )
  }
  return (
    <section className={styles.search} aria-label="Public event search">
      <div className={styles.filters}>
        {field("team", "Team", ["Blue", "Orange"])}
        {field(
          "soldier",
          "Soldier",
          data.states[0]!.board.soldiers.map((s) => s.id),
        )}
        {field(
          "phase",
          "Phase",
          numbers(
            Math.max(
              1,
              ...data.timeline.map((e) => e.context.phaseNumber ?? 0),
            ),
          ),
        )}
        {field("round", "Round", numbers(4))}
        {field("activation", "Activation", numbers(8))}
        {field("cycle", "Cycle", numbers(12))}
        {field("eventType", "Event type", types)}
        {field("direction", "Resolved direction", [
          "UP",
          "RIGHT",
          "DOWN",
          "LEFT",
        ])}
        {field("action", "Action", ["MOVE", "TURN", "TURN_TO_STONE"])}
        {field("outcome", "Action outcome", [
          "failed",
          "blocked",
          "walked_off",
          "advanced",
          "turned",
          "stoned",
        ])}
      </div>
      <small>
        Direction filters apply to Advances and turns. Each Action counts once
        at resolution. Failed MOVEs include blocks and walks off the board. For
        a loss, filter by the Soldier who fell or turned to STONE.
      </small>
      <div className={styles.heading}>
        <strong role="status">
          {page.total} {page.total === 1 ? "event" : "events"}
          {page.total > limit &&
            " · " +
              (filters.offset + 1) +
              "–" +
              (filters.offset + page.events.length)}
        </strong>
        <button type="button" onClick={() => set(initial)}>
          Clear filters
        </button>
      </div>
      {page.events.map((e) => (
        <div className={styles.hit} key={e.sequence}>
          <span>
            {link(e.sequence, "#" + e.sequence + " · " + label(e.eventType))}{" "}
            {e.soldier && label(e.soldier)} {e.direction}{" "}
            {e.reason && " · " + label(e.reason)}
            <small>
              {[
                e.phase && "Phase " + e.phase,
                e.round && "Round " + e.round,
                e.activation && "Activation " + e.activation,
                e.cycle && "Cycle " + e.cycle,
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </span>
          {e.before !== null && link(e.before, "Before #" + e.sequence)}
        </div>
      ))}
      {page.total > limit && (
        <div className={styles.heading}>
          <button
            type="button"
            disabled={!filters.offset}
            onClick={() => set({ ...filters, offset: filters.offset - limit })}
          >
            Previous events
          </button>
          <button
            type="button"
            disabled={page.nextOffset === null}
            onClick={() => set({ ...filters, offset: page.nextOffset ?? 0 })}
          >
            Next events
          </button>
        </div>
      )}
    </section>
  )
}
