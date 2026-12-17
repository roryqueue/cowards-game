import { soloSeat, soloColor } from "../../../lib/solo-seats.js"
import { useEffect, useState } from "react"
import { getReplayHref } from "../workshop-client-state.js"
import type { SoloRun } from "../types.js"
import { recording } from "./api.js"
import type { Evidence } from "./evidence.js"
import { rival } from "./tactics.js"
import s from "./coach.module.css"

export const matchId = (r: SoloRun) => r.summary.matches[0]!.matchId
export function watch(id: string, sequence?: number) {
  return (
    getReplayHref(id) +
    (sequence === undefined
      ? "?view=program"
      : "?view=program&sequence=" + sequence)
  )
}
export function useRecording(id: string | undefined) {
  const [loaded, setLoaded] = useState<Evidence>()
  const [error, setError] = useState("")
  useEffect(() => {
    let live = true
    setError("")
    if (id)
      void recording(id)
        .then((data) => {
          if (live) setLoaded(data)
        })
        .catch((e) => {
          if (live) setError(e.message)
        })
    return () => {
      live = false
    }
  }, [id])
  return { data: loaded?.opening.id === id ? loaded : undefined, error }
}

export function Moments({
  runs,
  focus,
  sequence,
  pin,
}: {
  runs: SoloRun[]
  focus: string | undefined
  sequence: number
  pin: (command: object) => void
}) {
  const [selected, setSelected] = useState(focus)
  const id =
    selected && runs.some((r) => matchId(r) === selected)
      ? selected
      : matchId(runs[0]!)
  const { data, error } = useRecording(id)
  const [event, setEvent] = useState(sequence)
  const [instruction, setInstruction] = useState("")
  const [measure, setMeasure] = useState("")
  const moment =
    data?.moments.find((m) => m.sequence === event) ??
    data?.moments.find((m) => m.kind === "BACKSTAB_RESOLVED") ??
    data?.moments[0]
  return (
    <>
      <h2>Where did the plan break?</h2>
      <div className={s.row}>
        <label>
          Recent starts with this lineup
          <select
            value={id}
            onChange={(e) => {
              setSelected(e.target.value)
              setEvent(-1)
              setMeasure("")
            }}
          >
            {runs.map((r) => (
              <option key={matchId(r)} value={matchId(r)}>
                {r.arena} vs {rival(soloSeat(r.summary.matches[0]!).opponent)} ·{" "}
                {soloSeat(r.summary.matches[0]!).team} ·{" "}
                {r.summary.initialInitiative ?? "first"} ·{" "}
                {matchId(r).slice(-8, -2)}
              </option>
            ))}
          </select>
        </label>
        <a href={watch(id)} target="_blank" rel="noreferrer">
          Watch from start ↗
        </a>
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !data || !moment ? (
        <p role="status">Reading the Chronicle…</p>
      ) : (
        <>
          <p>
            {data.result} · {soloColor(data.opening.side)} acted{" "}
            {data.opening.initialInitiative} · {rival(data.opening.opponent)}{" "}
            version {data.opening.opponentRevision.slice(-8)}
          </p>
          {Number.isFinite(event) &&
            event >= 0 &&
            event !== moment.sequence && (
              <p>
                This event has no public change. Showing a recorded moment
                instead.
              </p>
            )}
          <label>
            Public event
            <select
              value={moment.sequence}
              onChange={(e) => setEvent(Number(e.target.value))}
            >
              {data.moments.map((m) => (
                <option key={m.sequence} value={m.sequence}>
                  #{m.sequence} · {m.fact}
                </option>
              ))}
            </select>
          </label>
          <p className={s.notice}>
            <a
              target="_blank"
              rel="noreferrer"
              href={watch(id, moment.sequence)}
            >
              Replay #{moment.sequence} ↗
            </a>{" "}
            {moment.fact}
          </p>
          <label>
            What should we try?
            <textarea
              rows={2}
              maxLength={280}
              value={instruction}
              placeholder="Protect the exposed rear without getting trapped by contraction."
              onChange={(e) => setInstruction(e.target.value)}
            />
          </label>
          <div className={s.row}>
            <label>
              Judge the change by
              <select
                value={measure || data.measures[0]!.name}
                onChange={(e) => setMeasure(e.target.value)}
              >
                {data.measures.map((m) => (
                  <option key={m.name} value={m.name}>
                    {m.name} · {m.count} here
                  </option>
                ))}
              </select>
            </label>
            <button
              className={s.primary}
              disabled={!instruction.trim()}
              onClick={() =>
                pin({
                  action: "pin",
                  match: id,
                  sequence: moment.sequence,
                  instruction,
                  measure: measure || data.measures[0]!.name,
                })
              }
            >
              Save coaching moment
            </button>
          </div>
        </>
      )}
    </>
  )
}
