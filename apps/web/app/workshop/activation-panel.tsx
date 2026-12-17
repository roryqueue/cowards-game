import { useState, useEffect } from "react"
import type { ActivationInspection, InspectionRequest } from "@cowards/spec"
import { OpenCycle } from "./practice-cycle.js"
import { boardCell, type SoloReview } from "./solo-review.js"
import { getReplayHref } from "./workshop-client-state.js"
import styles from "./practice.module.css"

type Choice = SoloReview["actions"][number]
export function ObservationGrid({
  label,
  cells,
  team,
  position,
  actual,
}: {
  label: string
  cells: NonNullable<Choice["cells"]>
  team: SoloReview["team"]
  position: Choice["position"]
  actual?: { board: NonNullable<Choice["board"]>; soldier: string } | undefined
}) {
  const glyphs: Record<string, string> = {
    UNKNOWN: "?",
    EMPTY: "·",
    WALL: "×",
    TERRAIN_STONE: "#",
    FRIENDLY_STONE: "◆",
    ENEMY_STONE: "◆",
    UP: "↑",
    DOWN: "↓",
    LEFT: "←",
    RIGHT: "→",
  }
  return (
    <div
      className={styles.cells}
      data-team={team}
      aria-label={label}
      role="group"
    >
      {cells.map((c) => {
        const x = position.x + c.dx,
          y = position.y + c.dy
        const { contents, facing } = !actual
          ? c
          : boardCell(actual.board, actual.soldier, x, y)
        const description = [`(${x}, ${y})`, contents, facing]
          .filter(Boolean)
          .join(" ")
        return (
          <span
            key={c.key}
            aria-label={description}
            title={description}
            style={{ gridRow: c.dy + 3, gridColumn: c.dx + 3 }}
            data-unit={contents.split("_")[0]}
            data-shadow={c.contents === "UNKNOWN"}
          >
            {glyphs[contents] ?? glyphs[facing ?? ""] ?? "●"}
          </span>
        )
      })}
    </div>
  )
}
export function Sight({
  move,
  team,
}: {
  move: Pick<Choice, "board" | "position" | "cells" | "soldier">
  team: SoloReview["team"]
}) {
  const { cells, board, position } = move
  if (!cells || !board) return <p>Observation unavailable for this Action.</p>

  return (
    <>
      <p>
        Before this Action ·{" "}
        {cells.some((c) => c.contents === "UNKNOWN")
          ? "A ? could hide empty ground, a stone or another Soldier. Check the next Cycle to see what came into view."
          : "All 25 cells were visible."}
      </p>
      <div className={styles.sight}>
        {["Actual board", "Recorded perception"].map((label, i) => (
          <div key={label}>
            <strong>{i ? "Soldier saw" : "Actual board"}</strong>
            <ObservationGrid
              label={label}
              cells={cells}
              team={team}
              position={position}
              actual={i ? undefined : { board, soldier: move.soldier }}
            />
          </div>
        ))}
      </div>
      <small>
        Center is your Soldier. {team} is friendly,{" "}
        {team === "Blue" ? "Orange" : "Blue"} is enemy. ? obscured · empty ×
        wall # terrain ◆ STONE. Outlines mark the same hidden squares on both
        grids.
      </small>
    </>
  )
}

type Slot = ActivationInspection["selected"]
const format = (value: unknown) =>
  value === undefined ? "Unavailable" : JSON.stringify(value)
const words = (reason: string) => reason.replaceAll("_", " ").toLowerCase()
function Memory({
  label,
  values,
}: {
  label: string
  values: { before?: unknown; after?: unknown }
}) {
  return (
    <div>
      <strong>{label}</strong>
      <pre>
        Before {format(values.before)}
        {"\n"}After {format(values.after)}
      </pre>
    </div>
  )
}

export function ActivationPanel({
  review,
  choice,
}: {
  review: Pick<SoloReview, "id" | "revision" | "team">
  choice?: Choice | undefined
}) {
  const [query, setQuery] = useState<InspectionRequest>(() => ({
    matchId: review.id,
    phase: choice?.phase,
    round: choice?.round,
    soldier: choice?.soldier,
  }))
  const [trace, setTrace] = useState<ActivationInspection>()
  const [failed, setFailed] = useState(false)
  const [number, setNumber] = useState((choice?.cycle ?? 0) + 1)
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const r = await fetch("/api/workshop/inspect", {
          method: "POST",
          headers: { "content-type": "application/json" },
          cache: "no-store",
          body: JSON.stringify(query),
          signal: controller.signal,
        })
        if (!r.ok) throw Error()
        const result: ActivationInspection = await r.json()
        if (!controller.signal.aborted) setTrace(result)
      } catch {
        if (!controller.signal.aborted) setFailed(true)
      }
    }
    void load()
    return () => controller.abort()
  }, [query])
  function change(request: InspectionRequest) {
    setTrace(undefined)
    setFailed(false)
    setQuery(request)
  }
  if (failed)
    return (
      <p role="alert">
        Activation unavailable. Check your account and recent solo history.
      </p>
    )
  if (!trace) return <p role="status">Reading your Activation…</p>
  const { selected, slots, selection, cycles, end } = trace
  const current = cycles.find((c) => c.cycle === number) ?? cycles[0]
  const view = current?.observation
  const piece = view?.board.soldiers.find((s) => s.id === selected.soldier)
  const replay =
    getReplayHref(review.id) +
    "?view=" +
    trace.perspective +
    "&soldier=" +
    selected.soldier +
    "&sequence="
  const team = review.team
  const name = (id: string) =>
    id.replace("bottom-soldier-", "Blue ").replace("top-soldier-", "Orange ")
  const list = (ids: string[] | null) =>
    ids === null ? "Unavailable" : ids.map(name).join(", ") || "None"
  function open(slot: Slot) {
    setNumber(1)
    change({
      matchId: review.id,
      phase: slot.phase,
      round: slot.round,
      activation: slot.activation,
    })
  }
  const inPhase = slots.filter((s) => s.phase === selected.phase)
  const inRound = inPhase.filter((s) => s.round === selected.round)
  const position = slots.findIndex((s) => s.sequence === selected.sequence)
  return (
    <section className={styles.trace} aria-label="Private Activation">
      <h3>{name(selected.soldier)} · Private Activation</h3>
      <small>
        {trace.coordinateMode === "relative-v1" ? "Player" : "Global"}{" "}
        coordinates · Revision {review.revision.slice(-8)} · Activation numbers
        include both teams. Only your slots appear here.
      </small>
      <div className={styles.traceButtons}>
        <label>
          Phase
          <select
            value={selected.phase}
            onChange={(e) =>
              open(slots.find((s) => s.phase === Number(e.target.value))!)
            }
          >
            {[...new Set(slots.map((s) => s.phase))].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          Round
          <select
            value={selected.round}
            onChange={(e) =>
              open(inPhase.find((s) => s.round === Number(e.target.value))!)
            }
          >
            {[...new Set(inPhase.map((s) => s.round))].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          Activation
          <select
            value={selected.sequence}
            onChange={(e) =>
              open(inRound.find((s) => s.sequence === Number(e.target.value))!)
            }
          >
            {inRound.map((s) => (
              <option key={s.sequence} value={s.sequence}>
                {s.activation} · {name(s.soldier)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Soldier
          <select
            value={selected.soldier}
            onChange={(e) =>
              open(slots.find((s) => s.soldier === e.target.value)!)
            }
          >
            {[...new Set(slots.map((s) => s.soldier))].sort().map((id) => (
              <option key={id} value={id}>
                {name(id)}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={!position}
          onClick={() => open(slots[position - 1]!)}
        >
          Previous Activation
        </button>
        <button
          type="button"
          disabled={position === slots.length - 1}
          onClick={() => open(slots[position + 1]!)}
        >
          Next Activation
        </button>
      </div>
      <div className={styles.change}>
        <div>
          <b>Commander selected</b>
          {list(selection.accepted)}
        </div>
        <div>
          <b>Automatic fills</b>
          {list(selection.automatic)}
        </div>
      </div>
      {selection.facts && (
        <div>
          ACTIVE · {selection.facts.activeSoldiers} friendly,{" "}
          {selection.facts.activeEnemies} enemy ·{" "}
          {selection.facts.requiredActivations} required
          <br />
          {selection.facts.activationSchedule
            .map((s) => s.team + " " + s.slot)
            .join(" → ")}
        </div>
      )}
      {selection.violation && (
        <strong>Commander violation · {selection.violation}</strong>
      )}
      <div>
        Objective · {trace.objective}
        {query.includeObjective && <pre>{format(trace.objectivePayload)}</pre>}
      </div>
      <div className={styles.traceButtons}>
        {trace.objective === "delivered" && (
          <button
            type="button"
            onClick={() =>
              change({ ...query, includeObjective: !query.includeObjective })
            }
          >
            {query.includeObjective ? "Hide" : "Show"} objective
          </button>
        )}
        <button
          type="button"
          onClick={() =>
            change({ ...query, includeMemory: !query.includeMemory })
          }
        >
          {query.includeMemory ? "Hide" : "Show"} memory
        </button>
        <a href={replay + selected.sequence}>Activation #{selected.sequence}</a>
      </div>
      {selection.strategyMemory && (
        <Memory label="StrategyMemory" values={selection.strategyMemory} />
      )}
      {current ? (
        <>
          <div className={styles.traceButtons}>
            <label>
              Cycle
              <select
                value={current.cycle}
                onChange={(e) => setNumber(Number(e.target.value))}
              >
                {cycles.map((c) => (
                  <option key={c.cycle} value={c.cycle}>
                    {c.cycle} · {c.action?.type ?? "No Action"}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              disabled={current.cycle === cycles.length}
              onClick={() => setNumber(current.cycle + 1)}
            >
              Next Cycle
            </button>
            <a href={replay + current.sequence}>
              Replay Cycle #{current.sequence}
            </a>
          </div>
          {view && (
            <OpenCycle
              key={current.sequence}
              matchId={review.id}
              sequence={current.sequence}
              revisionId={trace.revisionId}
            />
          )}
          <strong>
            {current.action
              ? [
                  current.action.type,
                  "direction" in current.action && current.action.direction,
                ]
                  .filter(Boolean)
                  .join(" ")
              : "No Action"}{" "}
            · {current.advanced ? "Advance" : "No Advance"}
          </strong>
          {current.violation && (
            <div>Soldier violation · {current.violation}</div>
          )}
          {current.resolution.map((r) => (
            <div key={r.sequence}>
              <a href={replay + r.sequence}>#{r.sequence}</a>{" "}
              {[
                r.soldierId && name(r.soldierId),
                words(r.type),
                r.targetSoldierId && name(r.targetSoldierId),
                r.reason && words(r.reason),
                r.pushedOffBoard && "off board",
              ]
                .filter(Boolean)
                .join(" · ")}
            </div>
          ))}
          {view && piece?.position && (
            <div>
              <Sight
                team={team}
                move={{
                  soldier: piece.id,
                  position: piece.position,
                  board: view.board,
                  cells:
                    view.cells?.map((c) => ({
                      ...c,
                      key: c.dx + "," + c.dy,
                    })) ?? null,
                }}
              />
            </div>
          )}
          {view?.clock && (
            <div>
              {view.clock.cyclesRemaining} Cycles left · bounds x{" "}
              {view.clock.boardBounds.minX}–{view.clock.boardBounds.maxX}, y{" "}
              {view.clock.boardBounds.minY}–{view.clock.boardBounds.maxY}
              {view.clock.contractsAfterRound && " · contraction due"}
            </div>
          )}
          {view?.lastAction && (
            <div>
              Previous Action · {view.lastAction.action.type}{" "}
              {"direction" in view.lastAction.action &&
                view.lastAction.action.direction}{" "}
              · {view.lastAction.result}
            </div>
          )}
          {view?.activationMemory && (
            <Memory label="Activation memory" values={view.activationMemory} />
          )}
          {view?.soldierMemory && (
            <Memory label="SoldierMemory" values={view.soldierMemory} />
          )}
        </>
      ) : (
        <p>No Cycle started for this Soldier.</p>
      )}
      <div>
        Activation end ·{" "}
        {end ? (
          <>
            <a href={replay + end.sequence}>#{end.sequence}</a>{" "}
            {words(end.reason)} {end.consequence}
          </>
        ) : (
          "Unavailable"
        )}{" "}
        · {trace.advanced ? "Advanced" : "No Advance"}
      </div>
    </section>
  )
}
