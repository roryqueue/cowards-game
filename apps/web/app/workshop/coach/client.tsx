"use client"
import { useState, useEffect, useSyncExternalStore } from "react"
import {
  newStrategy,
  revisionLabel,
  settingsForRevision,
} from "../local-draft.js"
import { soloSeat, soloColor, soloOpponentId } from "../../../lib/solo-seats.js"
import { StartingSide, PersonalOpponents } from "../starting-side.js"
import type { PlayerSide, SoloInitiative } from "@cowards/spec"
import { rematchNotice } from "../solo-compatibility.js"
import type { SoloRun, SoloSummary, WorkshopOpponentSummary } from "../types.js"
import { post, checkVersion, submit, title, type Revision } from "./api.js"
import type { Team } from "./team.js"
import { rival, type Example } from "./tactics.js"
import { Moments, matchId, watch } from "./moments.js"
import { Proposal } from "./proposal.js"
import { Comparison } from "./comparison.js"
import s from "./coach.module.css"

const subscribe = () => () => undefined

type Props = {
  handle: string
  draftKey: string
  initial: Team
  saved: Revision[]
  history: SoloRun[]
  examples: Example[]
  opponents: WorkshopOpponentSummary[]
  target: SoloRun | undefined
  sequence: number
  missing: boolean
}

export function Coach({
  handle,
  draftKey,
  initial,
  saved,
  history,
  examples,
  opponents,
  target,
  sequence,
  missing,
}: Props) {
  // The controlled fields must not accept edits before their change
  // handlers are attached, or Create team can stay disabled after typing.
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  )
  const [team, setTeam] = useState(initial)
  const [revisions, setRevisions] = useState(saved)
  const [runs, setRuns] = useState(history)
  const [busy, setBusy] = useState("")
  const [error, setError] = useState("")
  const [status, setStatus] = useState("")
  const [name, setName] = useState(initial.notebook?.name ?? "")
  const [philosophy, setPhilosophy] = useState(
    initial.notebook?.philosophy ?? "",
  )
  const [lineup, setLineup] = useState<string>(
    target?.revisionId ?? saved[0]?.id ?? "template:reckless",
  )
  const [focus, setFocus] = useState(target && matchId(target))
  const [initialInitiative, setInitialInitiative] =
    useState<SoloInitiative>("first")
  const [startingSide, setStartingSide] = useState<PlayerSide>("bottom")
  const [arena, setArena] = useState("Standard Cross")
  const [opponent, setOpponent] = useState("opponent:cautious")
  const [editing, setEditing] = useState(
    !!target && !initial.notebook?.candidate,
  )
  const [restore, setRestore] = useState("")
  const book = team.notebook
  const current = revisions.find((r) => r.id === book?.current)
  const describe = (id: string) => title(revisions.find((r) => r.id === id)!)
  const note = book?.note
  const baseline = runs.find((r) => matchId(r) === note?.opening.id)
  const eligible = runs.filter(
    (r) => r.revisionId === current?.id && r.summary.status === "complete",
  )
  const trial = runs.find(
    (r) =>
      r.revisionId === book?.candidate &&
      r.summary.status === "complete" &&
      r.summary.opponentRevisionId === note?.opening.opponentRevision &&
      r.arena === note?.opening.arena &&
      r.summary.seed === note?.opening.seed &&
      (r.summary.initialInitiative ?? "first") ===
        (note?.opening.initialInitiative ?? "first") &&
      soloSeat(r.summary.matches[0]!).opponent === note?.opening.opponent &&
      soloSeat(r.summary.matches[0]!).team === soloColor(note!.opening.side),
  )
  const pending = runs.find((r) =>
    ["pending", "running"].includes(r.summary.status),
  )
  const polling = pending?.summary.matchSetId
  useEffect(() => {
    if (!polling) return
    let stopped = false
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(
          "/api/workshop/tests/" + encodeURIComponent(polling),
          { cache: "no-store" },
        )
        if (!res.ok) throw Error()
        const summary: SoloSummary = await res.json()
        if (stopped || summary.matchSetId !== polling) return
        if (
          summary.status === "complete" ||
          summary.status === "failed_system"
        ) {
          setRuns((old) =>
            old.map((r) =>
              r.summary.matchSetId === polling ? { ...r, summary } : r,
            ),
          )
          setError(
            summary.status === "complete"
              ? ""
              : "The service failed. No result. Retry when the runtime is ready.",
          )
          setStatus(summary.status === "complete" ? "Match complete." : "")
        }
      } catch {
        if (!stopped) setError("Status unavailable. Retrying…")
      }
    }, 1500)
    return () => {
      stopped = true
      window.clearInterval(timer)
    }
  }, [polling])
  async function work(message: string, task: () => Promise<void>) {
    setBusy(message)
    setError("")
    setStatus("")
    try {
      await task()
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : "Reload and try again.")
      return false
    } finally {
      setBusy("")
    }
  }
  async function update(command: object, message: string) {
    const result = await post<Team>("coach", handle, {
      version: team.version,
      ...command,
    })
    setTeam(result)
    setStatus(message)
    setEditing(false)
    setRestore("")
    window.history.replaceState(null, "", "/workshop/coach")
  }
  async function create() {
    await checkVersion(team.version)
    const example = examples.find((t) => t.id === lineup)
    const revision = example
      ? await submit(
          handle,
          example.source,
          "typescript",
          example.label,
          newStrategy,
        )
      : undefined
    if (revision) setRevisions((old) => [revision, ...old])
    await update(
      { action: "profile", name, philosophy, revision: revision?.id ?? lineup },
      book ? "Team updated." : "Your team is ready.",
    )
  }
  function launch(mode: "new" | "fresh" | "trial") {
    void work("Queuing a solo Match…", async () => {
      await checkVersion(team.version)
      const revisionId = mode === "trial" ? book!.candidate! : book!.current
      const board = mode === "new" ? arena : note!.opening.arena
      const opponentId =
        mode === "new"
          ? opponent
          : soloOpponentId(
              note!.opening.opponent,
              note!.opening.opponentRevision,
            )
      const summary = await post<SoloSummary>("tests", handle, {
        revisionId,
        presetId: board === "Smoke" ? "smoke-v1" : "standard-v1",
        opponentId,
        initialInitiative:
          mode === "new"
            ? initialInitiative
            : (note!.opening.initialInitiative ?? "first"),
        startingSide:
          mode === "new"
            ? startingSide
            : note!.opening.side === "top"
              ? "top"
              : "bottom",
      })
      setRuns((old) =>
        [{ revisionId, arena: board, summary }, ...old].slice(0, 12),
      )
      if (mode !== "trial") {
        setFocus(summary.matches[0]!.matchId)
        setEditing(true)
      }
    })
  }
  function decide(command: object) {
    void work("Saving your decision…", async () => {
      await update(command, "Decision saved.")
      setEditing("choice" in command && command.choice === "Keep current")
      setFocus(undefined)
    })
  }
  const setup = (
    <>
      <label>
        Team name
        <input
          maxLength={40}
          placeholder="Night Watch"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label>
        Tactical philosophy
        <input
          maxLength={160}
          placeholder="Cover each other and leave the rim early."
          value={philosophy}
          onChange={(e) => setPhilosophy(e.target.value)}
        />
      </label>
      {!book && (
        <>
          <label>
            Starting lineup
            <select value={lineup} onChange={(e) => setLineup(e.target.value)}>
              {examples.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label} ·{" "}
                  {t.id.endsWith("reckless")
                    ? "Chase contact"
                    : "Defend the interior"}
                </option>
              ))}
              {saved.map((r) => (
                <option key={r.id} value={r.id}>
                  {title(r)} · {revisionLabel(r.id)}
                </option>
              ))}
            </select>
          </label>
          {lineup.startsWith("template:") && (
            <p>
              We’ll validate and save a TypeScript example with Structured
              orders and Stone cover. You can tune it without writing code.
            </p>
          )}
        </>
      )}
      <button
        className={s.primary}
        disabled={!name.trim() || !philosophy.trim()}
        onClick={() => void work("Saving your team…", create)}
      >
        {book ? "Save team details" : "Create team"}
      </button>
    </>
  )
  const start = (
    <>
      <div className={s.row}>
        <label>
          Arena
          <select value={arena} onChange={(e) => setArena(e.target.value)}>
            <option>Standard Cross</option>
            <option>Smoke</option>
          </select>
        </label>
        <label>
          Opponent
          <select
            value={opponent}
            onChange={(e) => setOpponent(e.target.value)}
          >
            {opponents.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
            {current && (
              <PersonalOpponents
                revisions={revisions}
                settings={settingsForRevision(current.id)}
              />
            )}
          </select>
        </label>
        <StartingSide
          standard={arena === "Standard Cross"}
          side={startingSide}
          initiative={initialInitiative}
          onInitiative={setInitialInitiative}
          onChange={setStartingSide}
        />
        <button className={s.primary} onClick={() => launch("new")}>
          Play baseline
        </button>
      </div>
      <p>
        You play {startingSide === "top" ? "Position B" : "Position A"} and act{" "}
        {initialInitiative}. Watch for a decision you’d change.
      </p>
    </>
  )
  const warning = baseline
    ? baseline.summary.opponentRevisionId !== note?.opening.opponentRevision
      ? "The recorded opponent version has changed."
      : rematchNotice(baseline, opponents)
    : "The original Match is outside your recent solo history."
  return (
    <main className={s.page} data-coaching>
      <nav className={s.row}>
        <a href="/workshop">← Strategy Workshop</a>
        <small>Private · @{handle} · Unranked</small>
      </nav>
      {missing && (
        <p role="alert">That Match isn’t in your recent solo history.</p>
      )}
      {(busy || error || status || pending) && (
        <div className={s.banner} role={error ? "alert" : "status"}>
          {error ||
            busy ||
            (pending
              ? "Soldiers in play. You can leave and return while the Match runs."
              : status)}
        </div>
      )}
      <fieldset disabled={!ready || !!busy || !!pending}>
        {!book || !current ? (
          <>
            <header>
              <h1>Coach your team</h1>
              <p>
                Pick a style. Watch one exchange. Change a decision and see what
                it costs.
              </p>
            </header>
            <section>{setup}</section>
          </>
        ) : (
          <>
            <header>
              <div className={s.row}>
                <h1>{book.name}</h1>
                <a
                  href={
                    "/competitions?revision=" + encodeURIComponent(current.id)
                  }
                >
                  Review room entry →
                </a>
              </div>
              <p>{book.philosophy}</p>
              <div className={s.pair}>
                <div>
                  <small>Fielded</small>
                  <strong>{title(current)}</strong>
                  <small>
                    {current.sourceFormat} · {revisionLabel(current.id)}
                  </small>
                </div>
                <div>
                  <small>Candidate</small>
                  <strong>
                    {book.candidate ? describe(book.candidate) : "Open spot"}
                  </strong>
                  <small>Only you can change the lineup.</small>
                </div>
              </div>
            </header>
            {focus &&
              runs.some(
                (r) => matchId(r) === focus && r.revisionId !== current.id,
              ) && (
                <p className={s.notice}>
                  That replay uses a different revision. Choose it in Lineup
                  &amp; decisions to coach it.
                </p>
              )}
            {(!note || editing) && (
              <>
                <section>
                  {eligible.length ? (
                    <>
                      <Moments
                        key={focus}
                        runs={eligible}
                        focus={focus}
                        sequence={
                          target && focus === matchId(target) ? sequence : NaN
                        }
                        pin={(command) =>
                          void work("Checking the replay…", () =>
                            update(command, "Moment saved."),
                          )
                        }
                      />
                      {!book.candidate && (
                        <details>
                          <summary>Play another baseline</summary>
                          {start}
                        </details>
                      )}
                    </>
                  ) : (
                    <>
                      <h2>See your team in action</h2>
                      {start}
                    </>
                  )}
                  {note && (
                    <button onClick={() => setEditing(false)}>
                      Return to saved moment
                    </button>
                  )}
                </section>
              </>
            )}
            {note && !editing && (
              <>
                <section>
                  <div className={s.row}>
                    <h2>Your coaching moment</h2>
                    {!book.candidate && (
                      <button onClick={() => setEditing(true)}>
                        Choose another moment
                      </button>
                    )}
                  </div>
                  <small>
                    {note.opening.arena} vs {rival(note.opening.opponent)} ·{" "}
                    {note.opening.opponentRevision.slice(-8)} ·{" "}
                    {soloColor(note.opening.side)} acts{" "}
                    {note.opening.initialInitiative ?? "first"}
                  </small>
                  <p>
                    <a
                      href={watch(note.opening.id, note.moment.sequence)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Recorded #{note.moment.sequence} ↗
                    </a>{" "}
                    {note.moment.fact}
                  </p>
                  <div className={s.notice}>
                    <strong>Your instruction</strong>
                    <p>{note.instruction}</p>
                    <small>Watch for · {note.measure}</small>
                  </div>
                </section>
                {book.candidate ? (
                  <>
                    <p>
                      {describe(book.candidate)} ·{" "}
                      {trial && !warning
                        ? "Tested on this start"
                        : "No verified matching start for this ID"}
                    </p>
                    <Comparison
                      note={note}
                      warning={warning}
                      candidate={book.candidate}
                      trial={trial && matchId(trial)}
                      launch={(fresh) => launch(fresh ? "fresh" : "trial")}
                      decide={decide}
                    />
                  </>
                ) : (
                  <section>
                    {warning && (
                      <>
                        <p role="alert">{warning}</p>
                        <button onClick={() => launch("fresh")}>
                          Run fresh baseline
                        </button>
                      </>
                    )}
                    <label>
                      Try an accepted candidate
                      <select
                        value=""
                        onChange={(e) => {
                          const revision = e.target.value
                          if (revision)
                            void work("Choosing candidate…", () =>
                              update(
                                { action: "candidate", revision },
                                "Accepted candidate selected. The lineup stays unchanged.",
                              ),
                            )
                        }}
                      >
                        <option value="">Choose a saved revision</option>
                        {revisions
                          .filter(
                            (r) =>
                              r.id !== current.id &&
                              revisionLabel(r.id) === revisionLabel(current.id),
                          )
                          .map((r) => (
                            <option key={r.id} value={r.id}>
                              {title(r)} ·{" "}
                              {r.tested ||
                              runs.some(
                                (run) =>
                                  run.revisionId === r.id &&
                                  run.summary.status === "complete",
                              )
                                ? "tested"
                                : "no recorded solo test"}
                            </option>
                          ))}
                      </select>
                    </label>
                    <Proposal
                      key={current.id}
                      current={current}
                      examples={examples}
                      draftKey={draftKey}
                      note={note}
                      version={team.version}
                      handle={handle}
                      save={(source, label) =>
                        work(
                          "Checking the proposal in isolation…",
                          async () => {
                            await checkVersion(team.version)
                            const candidate = await submit(
                              handle,
                              source,
                              current.sourceFormat,
                              label,
                              settingsForRevision(current.id),
                            )
                            setRevisions((old) => [
                              candidate,
                              ...old.filter((r) => r.id !== candidate.id),
                            ])
                            await update(
                              { action: "candidate", revision: candidate.id },
                              "Candidate saved. Your lineup is unchanged.",
                            )
                          },
                        )
                      }
                    />
                  </section>
                )}
              </>
            )}
            <section>
              <h2>Lineup &amp; decisions</h2>
              {!book.candidate && (
                <details>
                  <summary>Field a saved revision</summary>
                  <label>
                    Saved lineup
                    <select
                      value={restore}
                      onChange={(e) => setRestore(e.target.value)}
                    >
                      <option value="">Choose a revision</option>
                      {revisions
                        .filter((r) => r.id !== book.current)
                        .map((r) => (
                          <option key={r.id} value={r.id}>
                            {title(r)} · {revisionLabel(r.id)}
                          </option>
                        ))}
                    </select>
                  </label>
                  <p>
                    Changing the lineup clears the working moment. Saved
                    decisions and previous Matches stay intact.
                  </p>
                  <button
                    disabled={!restore}
                    onClick={() =>
                      decide({
                        action: "decide",
                        choice: "Restore",
                        revision: restore,
                        reason: "",
                      })
                    }
                  >
                    Field selected revision
                  </button>
                </details>
              )}
              {book.history.map((d, i) => (
                <article key={i} className={s.notice}>
                  <strong>
                    {d.choice} · {describe(d.candidate)}
                  </strong>
                  <p>Started with {describe(d.current)}</p>
                  {d.note && (
                    <p>
                      <a
                        href={watch(d.note.opening.id, d.note.moment.sequence)}
                      >
                        #{d.note.moment.sequence}
                      </a>{" "}
                      {d.note.instruction}{" "}
                      {d.trial && <a href={watch(d.trial)}>Trial replay</a>}
                    </p>
                  )}
                  {d.reason && <p>{d.reason}</p>}
                  {!book.candidate && book.current !== d.current && (
                    <button
                      onClick={() =>
                        decide({
                          action: "decide",
                          choice: "Restore",
                          revision: d.current,
                          reason: "",
                        })
                      }
                    >
                      Restore {describe(d.current)}
                    </button>
                  )}
                </article>
              ))}
              <details>
                <summary>Edit team details</summary>
                {setup}
              </details>
            </section>
          </>
        )}
      </fieldset>
    </main>
  )
}
