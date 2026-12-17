import { useEffect, useState } from "react"
import type { Diagnostics } from "@cowards/spec"
import { getReplayHref } from "./workshop-client-state.js"
import styles from "./practice.module.css"

const labels = {
  explicit: "Explicit orders",
  filled: "Automatic fills",
  noCall: "No Soldier call",
  delivered: "Objectives delivered",
  distinctSignals: "Distinct Structured signals",
  commanderChanges: "StrategyMemory changes",
  soldierChanges: "SoldierMemory changes",
  withoutAdvance: "Closed without Advance",
}
function replay(id: string, sequence: number, label = "") {
  return (
    <a
      href={getReplayHref(id) + "?view=program&sequence=" + sequence}
      target="_blank"
      rel="noreferrer"
    >
      {label}#{sequence} ↗
    </a>
  )
}
function Counts({
  data,
  title,
}: {
  data: Diagnostics["current"]
  title: string
}) {
  const id = data.matchId
  return (
    <article className={styles.position}>
      <strong>
        {title} · {data.startingSide === "top" ? "Orange" : "Blue"} ·{" "}
        {data.revisionId.slice(-8)}
      </strong>
      {(Object.keys(labels) as (keyof typeof labels)[]).map((key) => {
        const m = data[key]
        return (
          <div key={key} className={styles.measure}>
            <span>{labels[key]}</span>
            <span>
              {!m || m.count === null ? (
                "Unavailable"
              ) : (
                <>
                  <b>{m.count}</b>
                  {m.known > 0 && " / " + m.known}
                </>
              )}
              {m &&
                m.known < m.total &&
                " · " + m.known + " of " + m.total + " known"}
              {m && m.first !== null && <> · {replay(id, m.first, "First ")}</>}
            </span>
          </div>
        )
      })}
      <strong>Cycles per Activation</strong>
      {data.cycles.map((c) => (
        <div className={styles.measure} key={c.cycles}>
          <span>
            {c.cycles} {c.cycles === 1 ? "Cycle" : "Cycles"}
          </span>
          <span>
            {c.slots} {c.slots === 1 ? "slot" : "slots"} ·{" "}
            {replay(id, c.first, "First ")}
          </span>
        </div>
      ))}
    </article>
  )
}
export function DiagnosticsPanel({
  matchId,
  before,
}: {
  matchId: string
  before?: string | undefined
}) {
  const [report, setReport] = useState<Diagnostics>()
  const [status, setStatus] = useState("")
  const active =
    report?.current.matchId === matchId && report.earlier?.matchId === before
      ? report
      : undefined
  async function load() {
    setStatus("Reading…")
    try {
      const res = await fetch("/api/workshop/inspect", {
        method: "POST",
        cache: "no-store",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ report: "diagnostics", matchId, before }),
      })
      if (!res.ok) throw Error()
      const data: Diagnostics = await res.json()
      if (data.current.matchId !== matchId || data.earlier?.matchId !== before)
        throw Error()
      setReport(data)
      setStatus("")
    } catch {
      setStatus(
        "Private counts unavailable. Check account history and matching conditions.",
      )
    }
  }
  const diff = active?.comparison
  return (
    <div>
      <button
        type="button"
        disabled={status === "Reading…"}
        aria-expanded={!!active}
        onClick={() => (active ? setReport(undefined) : void load())}
      >
        {active
          ? "Hide diagnostics"
          : before
            ? "Compare private diagnostics"
            : "Show private diagnostics"}
      </button>
      {status && <p role="status">{status}</p>}
      {active && (
        <section className={styles.trace} aria-label="Private diagnostics">
          {before && diff && (
            <>
              <strong>Matched opening · first recorded differences</strong>
              {(["decision", "board"] as const).map((k) => {
                const d = diff[k]
                return (
                  <div key={k}>
                    {k === "decision" ? "My decision" : "Public board"} ·{" "}
                    {d ? (
                      <>
                        <b>
                          {d.kind === "board" ? "position changed" : d.kind}
                        </b>{" "}
                        ·{" "}
                        {[
                          d.phase && "Phase " + d.phase,
                          d.round && "Round " + d.round,
                          d.activation && "Activation " + d.activation,
                          d.cycle && "Cycle " + d.cycle,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                        <br />
                        {replay(before, d.before, "Earlier ")} ·{" "}
                        {replay(matchId, d.after, "Selected ")}
                      </>
                    ) : (
                      "No difference found at aligned events."
                    )}
                  </div>
                )
              })}
              {diff.partial && (
                <p>
                  Some orders or calls lack matching evidence. Earlier
                  differences may be unavailable.
                </p>
              )}
              <small>
                Compare the same game context. Once boards differ, later
                outcomes alone can’t tell you what caused the change.
              </small>
            </>
          )}
          <div
            className={styles.columns}
            style={
              active.earlier
                ? undefined
                : { gridTemplateColumns: "minmax(0,1fr)" }
            }
          >
            {active.earlier && <Counts data={active.earlier} title="Earlier" />}
            <Counts data={active.current} title="Selected" />
          </div>
          <small>
            Counts use known cases. Links open the public replay. Inspect
            Activation separately to see private evidence.
          </small>
          <details>
            <summary>How these counts work</summary>
            <p>
              Each selected slot counts once, even with zero Cycles. Repeated
              skips add nothing. Objectives count once per called Activation.
              Signals count distinct values across deliveries with readable
              signals, including zero.
            </p>
            <p>
              Memory changes compare complete JSON before and after each
              Commander or Soldier call. Violations retain memory. Missing
              values stay unknown. Closed without Advance counts called
              Activations with a recorded end and no successful Advance,
              whatever the end reason.
            </p>
          </details>
        </section>
      )}
    </div>
  )
}

// Keep the result readable even when an older recording is no longer available.
export function MatchedSummary({
  matchId,
  before,
}: {
  matchId: string
  before: string
}) {
  const [report, setReport] = useState<Diagnostics>()
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      const r = await fetch("/api/workshop/inspect", {
        method: "POST",
        cache: "no-store",
        headers: { "content-type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ matchId, before, report: "diagnostics" }),
      })
      if (!r.ok) return
      const data: Diagnostics = await r.json()
      if (
        !controller.signal.aborted &&
        data.current.matchId === matchId &&
        data.earlier?.matchId === before
      )
        setReport(data)
    }
    void load().catch(() => {})
    return () => controller.abort()
  }, [before, matchId])
  const diff = report?.comparison
  if (
    !diff ||
    report?.current.matchId !== matchId ||
    report.earlier?.matchId !== before
  )
    return null
  const first = diff.decision ?? diff.board
  return (
    <div role="group" aria-label="Matched practice" className={styles.position}>
      <strong>
        Matched start · {report.earlier.revisionId.slice(-8)} →{" "}
        {report.current.revisionId.slice(-8)}
      </strong>
      {first ? (
        <div>
          First recorded{" "}
          {diff.decision ? "decision difference" : "board difference"} ·{" "}
          {first.kind} · Phase {first.phase}, Round {first.round}
          <br />
          {replay(before, first.before, "Earlier ")} ·{" "}
          {replay(matchId, first.after, "Selected ")}
        </div>
      ) : (
        <div>No difference found at aligned events.</div>
      )}
      {diff.partial && <small>Some earlier evidence is unavailable.</small>}
    </div>
  )
}
