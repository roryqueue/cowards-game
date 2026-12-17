import { DiagnosticsPanel } from "../diagnostics.js"
import { useState } from "react"
import { soloColor } from "../../../lib/solo-seats.js"
import { differentChoice } from "../solo-review.js"
import { matched, type Evidence } from "./evidence.js"
import { watch, useRecording } from "./moments.js"
import type { Note } from "./team.js"
import s from "./coach.module.css"

function Result({
  data,
  measure,
  index,
  label,
}: {
  data: Evidence
  measure: string
  index: number
  label: string
}) {
  const metric = data.measures.find((m) => m.name === measure)!
  const move = data.actions[index]
  const id = data.opening.id
  const first = metric.sequences.find(
    (sequence) => !move || sequence >= move.sequence,
  )
  const instance = data.moments.find((m) => m.sequence === first)
  const next = move && data.moments.find((m) => m.sequence > move.sequence)
  const contraction = data.measures.find(
    (m) => m.name === soloColor(data.opening.side) + " lost to contraction",
  )
  return (
    <article className={s.result}>
      <small>{label}</small>
      <h3>{data.result}</h3>
      <span>
        ACTIVE · Blue {data.active.Blue} / Orange {data.active.Orange}
      </span>
      <strong>
        {measure} · {metric.count}
      </strong>
      {move && first === undefined && (
        <small>No further instances after this choice.</small>
      )}
      {first !== undefined && (
        <a href={watch(id, first)} target="_blank" rel="noreferrer">
          {move ? "Next" : "First"} · #{first} ·{" "}
          {instance?.fact ?? "First instance"} ↗
        </a>
      )}
      {contraction && measure !== contraction.name && (
        <small>
          {contraction.name} · {contraction.count}
        </small>
      )}
      {index >= 0 && <hr />}
      {index >= 0 &&
        (move ? (
          <a target="_blank" rel="noreferrer" href={watch(id, move.sequence)}>
            {soloColor(data.opening.side)} {move.soldier.split("-").at(-1)} at (
            {move.position.x}, {move.position.y}) · {move.action} · #
            {move.sequence} ↗
          </a>
        ) : (
          <p>No further {soloColor(data.opening.side)} Action.</p>
        ))}
      {next && <span>Next on the board · {next.fact}</span>}
      <a target="_blank" rel="noreferrer" href={watch(id)}>
        Watch {label.toLowerCase()} ↗
      </a>
    </article>
  )
}

export function Comparison({
  note,
  trial,
  warning,
  candidate,
  launch,
  decide,
}: {
  note: Note
  trial: string | undefined
  warning: string
  candidate: string
  launch: (fresh: boolean) => void
  decide: (command: object) => void
}) {
  const [reason, setReason] = useState("")
  const before = useRecording(warning ? undefined : note.opening.id)
  const after = useRecording(warning ? undefined : trial)
  const a = before.data,
    b = after.data
  const mismatch =
    warning ||
    before.error ||
    after.error ||
    (a &&
    b &&
    (!matched(a.opening, b.opening) ||
      a.opening.revision !== note.opening.revision ||
      b.opening.revision !== candidate)
      ? "The recorded opponent, arena, revision or starting conditions changed."
      : "")
  const ready = a && b && !mismatch
  const i = ready ? differentChoice(a.actions, b.actions) : -1
  return (
    <section>
      <h2>Did the change help?</h2>
      {mismatch ? (
        <>
          <p role="alert">
            {mismatch} These runs can’t establish the effect of your edit.
          </p>
          <button onClick={() => launch(true)}>Run fresh baseline</button>
        </>
      ) : ready ? (
        <>
          <p>
            {i < 0
              ? "Same recorded Soldier and Action sequence."
              : "First different Soldier or Action at " +
                soloColor(a.opening.side) +
                " choice " +
                (i + 1) +
                ". After this, the original position may never recur."}
          </p>
          <DiagnosticsPanel matchId={b.opening.id} before={a.opening.id} />
          <div className={s.pair}>
            <Result label="Current" data={a} index={i} measure={note.measure} />
            <Result
              label="Candidate"
              data={b}
              index={i}
              measure={note.measure}
            />
          </div>
          <p>
            Same opening and opponent version. This is one comparison. The fixed
            JSON / Clear series is separate.
          </p>
        </>
      ) : !trial && a ? (
        <>
          <p>
            Replay the opening with your candidate. Your original Match is
            frozen.
          </p>
          <button className={s.primary} onClick={() => launch(false)}>
            Run candidate from this start
          </button>
        </>
      ) : (
        <p role="status">Reading the recorded choices…</p>
      )}
      <hr />
      <h3>Your call</h3>
      <p>
        {ready
          ? "What did you gain, and what did it cost?"
          : "You can set this candidate aside without a comparison."}
      </p>
      <label>
        Reason (optional)
        <input
          value={reason}
          maxLength={240}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      <div className={s.row}>
        {["Keep current", "Field candidate", "Revise again"].map((choice) => (
          <button
            key={choice}
            className={choice === "Field candidate" ? s.primary : undefined}
            disabled={choice === "Field candidate" && !ready}
            onClick={() =>
              decide({
                action: "decide",
                choice,
                reason,
                ...(ready ? { match: trial } : {}),
              })
            }
          >
            {choice}
          </button>
        ))}
      </div>
    </section>
  )
}
