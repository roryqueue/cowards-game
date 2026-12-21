"use client"

import {
  revisionVisibility,
  visibilityLabels,
  type LocalVisibility,
} from "@cowards/spec/local-settings"
import type { CandidateBook } from "../workshop/candidates.js"
import { useEffect, useState } from "react"
import { withRoom, roomHref as href, roomId } from "../room-invitation.js"
import type { SpriteLibrary } from "@cowards/spec/local-sprites"
import { SpritePicker } from "../team-sprites.js"
import styles from "./local.module.css"

interface Game {
  id: string
  bottom: string
  top: string
  first: string
  status: "pending" | "running" | "failed_system" | "complete"
  winner: string
  attempt: number
}
interface Contest {
  visibility: LocalVisibility
  orderContract: string
  id: string
  name: string
  capacity: number
  arena: string
  players: { handle: string; language: string; spriteName: string }[]
  matches: Game[] | null
  standings:
    | {
        handle: string
        wins: number
        draws: number
        losses: number
        points: number
      }[]
    | null
}
interface Props {
  library: SpriteLibrary | null
  handle: string
  book?: CandidateBook | null
  revisions: { id: string; label: string }[]
}
const languageNames: Record<string, string> = {
  typescript: "TypeScript",
  python: "Python",
  rust: "Rust",
  zig: "Zig",
}
const endpoint = "/api/local-competitions"
const arenaName = (id: string) =>
  id === "arena:smoke:v1" ? "Smoke" : "Standard Cross"

export function LocalContests({ handle, revisions, library, book }: Props) {
  const [spriteId, chooseSprite] = useState(library?.defaultId ?? "auto")
  const [events, setEvents] = useState<Contest[] | null>(null)
  const [revision, setRevision] = useState(
    revisions.find((r) => r.id === book?.selected)?.id ??
      revisions[0]?.id ??
      "",
  )
  const candidate = book?.candidates.find((c) => c.revisionId === revision)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [offline, setOffline] = useState(false)
  const [target, setTarget] = useState<string | null>(null)
  const focused = target === null ? null : Boolean(target)
  const invitation = roomId(target)
  const [copy, setCopy] = useState("")
  const [capacity, setCapacity] = useState(2)
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("id")
    const preferred = new URLSearchParams(window.location.search).get(
      "revision",
    )
    if (!id && preferred && revisions.some((r) => r.id === preferred))
      setRevision(preferred)
    setTarget(id ?? "")
    let active = true
    let timer: number
    let pending = false
    let finished = false
    const controller = new AbortController()
    async function refresh() {
      if (window.document.hidden || pending || finished) return
      pending = true
      try {
        const response = await fetch(
          endpoint + (id ? "?id=" + encodeURIComponent(id) : ""),
          { cache: "no-store", signal: controller.signal },
        )
        if (!active) return
        if (response.status === 404) {
          finished = true
          setError(
            "Competition unavailable. Check the link. For a competition started under earlier rules, create a fresh v4 room.",
          )
          setEvents([])
          return
        }
        if (!response.ok) throw new Error()
        const list: Contest[] = await response.json()
        if (!active) return
        setEvents(list)
        setOffline(false)
        finished = Boolean(id && list[0]?.standings)
      } catch {
        if (active) setOffline(true)
      } finally {
        pending = false
      }
      if (active && !finished && !window.document.hidden)
        timer = window.setTimeout(refresh, id ? 2000 : 6000)
    }
    function onVisibilityChange() {
      window.clearTimeout(timer)
      void refresh()
    }
    window.document.addEventListener("visibilitychange", onVisibilityChange)
    void refresh()
    return () => {
      active = false
      window.document.removeEventListener(
        "visibilitychange",
        onVisibilityChange,
      )
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [])
  async function submit(body: object) {
    setBusy(true)
    setError("")
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-workshop-account": handle,
        },
        body: JSON.stringify(body),
      })
      if (!response.ok) {
        setError(
          response.status === 429
            ? "The local limit was reached. Wait a minute or for Matches to finish, then try again."
            : response.status === 409
              ? "Entry unavailable. Check the selected revision and open seats."
              : response.status === 401
                ? "Sign in again to enter."
                : "Unable to reach the organizer. Try again.",
        )
        return
      }
      const result: { id: string } = await response.json()
      window.location.assign(href(result.id))
    } catch {
      setError(
        "Connection lost. Refresh to check your entry before trying again.",
      )
    } finally {
      setBusy(false)
    }
  }
  const room = focused ? events?.[0] : undefined
  const canEnter =
    focused === false ||
    (room &&
      room.players.length < room.capacity &&
      !room.players.some((p) => p.handle === handle))
  return (
    <main className={"app-page " + styles.page}>
      <section className="app-panel">
        <div className="app-section-header">
          <div>
            <p className="workshop-muted">Local alpha · Unranked</p>
            <h1>{focused ? "Competition room" : "Competitions"}</h1>
          </div>
          <div className="app-actions">
            {focused && <a href="/competitions">All competitions</a>}
            {focused === null ? null : handle ? (
              <a href="/account">@{handle}</a>
            ) : (
              <>
                <a href={withRoom("/auth/sign-up", invitation)}>
                  Create account
                </a>
                <a href={withRoom("/auth/sign-in", invitation)}>Sign in</a>
              </>
            )}
          </div>
        </div>
        {room && (
          <div>
            <p>
              This room runs on this computer. Open the link here in a separate
              browser profile to play as another account.
            </p>
            <button
              type="button"
              onClick={async () => {
                const url = new URL(href(room.id), window.location.origin).href
                try {
                  await window.navigator.clipboard.writeText(url)
                  setCopy("Link copied")
                } catch {
                  setCopy(url)
                }
              }}
            >
              Copy room link
            </button>
            <p role="status" style={{ overflowWrap: "anywhere" }}>
              {copy}
            </p>
          </div>
        )}
        {focused === false && (
          <p>
            Choose two players for an exhibition or three to six for a round
            robin. When the last seat fills, each pair plays four Matches,
            swapping sides and first initiative.
          </p>
        )}
        {canEnter &&
          (!handle ? (
            <p>
              Sign in to enter with your own Strategy Revision. Anyone can
              watch.
            </p>
          ) : revision ? (
            <>
              <div className={styles.choices}>
                <label>
                  Your revision
                  <select
                    disabled={busy}
                    value={revision}
                    onChange={(e) => setRevision(e.target.value)}
                  >
                    {revisions.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label} ·{" "}
                        {r.id.includes(":structured-v1:")
                          ? "Structured orders"
                          : "JSON"}{" "}
                        · {visibilityLabels[revisionVisibility(r.id)]} ·{" "}
                        {r.id.includes(":relative-v1:") ? "Player" : "Global"}{" "}
                        coordinates
                      </option>
                    ))}
                  </select>
                </label>
                <span>
                  {candidate?.tested
                    ? "Tested this ID · " +
                      candidate.starts.length +
                      " solo starts. "
                    : "No completed solo test recorded for this ID. "}
                  {book?.candidates.some(
                    (c) =>
                      c.tested &&
                      c.sourceHash === candidate?.sourceHash &&
                      c.revisionId !== revision,
                  ) && "Identical source has tests under a different ID. "}
                  Entry locks your revision and sprite. Your handle, language
                  and sprite are public.
                </span>
                {candidate?.tested && (
                  <details>
                    <summary>Starts for {revision.slice(-8)}</summary>
                    {candidate.starts.map((s) => (
                      <p key={s.matchId}>
                        {s.arena} · {s.startingSide}, {s.initialInitiative} vs{" "}
                        {s.opponentRevisionId.slice(-8)} · {s.seed}
                        {!s.available && " · opponent changed"}
                      </p>
                    ))}
                  </details>
                )}
                <a href={withRoom("/workshop", invitation)}>Open Workshop</a>
              </div>
              {library ? (
                <SpritePicker
                  library={library}
                  disabled={busy}
                  value={spriteId}
                  onChange={chooseSprite}
                />
              ) : (
                <p role="alert">
                  Unable to load team sprites. Refresh to choose a set.
                </p>
              )}
              <p className="workshop-muted">
                This entry only.{" "}
                <a href="/account#team-sprites">Change your default</a>
              </p>
            </>
          ) : (
            <a href={withRoom("/workshop", invitation)}>
              Submit your first revision in the Workshop
            </a>
          ))}
        {error && <p role="alert">{error}</p>}
        {offline && (
          <p role="alert">Unable to refresh results. Reconnecting…</p>
        )}
      </section>
      {focused === false && revision && (
        <section className="app-panel">
          <h2>Host a competition</h2>
          <form
            className={styles.form}
            onSubmit={(e) => {
              e.preventDefault()
              const data = new FormData(e.currentTarget)
              void submit({
                action: "create",
                name: data.get("name"),
                capacity,
                arena: data.get("arena"),
                revision,
                spriteId,
              })
            }}
          >
            <label>
              Competition name
              <input
                required
                name="name"
                disabled={busy}
                maxLength={60}
                placeholder="Friday cup"
              />
            </label>
            <label>
              Arena
              <select name="arena" disabled={busy}>
                <option value="arena:smoke:v1">Smoke</option>
                <option value="arena:standard-cross:v1">Standard Cross</option>
              </select>
            </label>
            <label>
              Players
              <select
                disabled={busy}
                value={capacity}
                onChange={(e) => setCapacity(Number(e.target.value))}
              >
                {[2, 3, 4, 5, 6].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <button
              type="submit"
              className="primary"
              disabled={busy || !library}
            >
              Create and enter
            </button>
          </form>
          <p className="workshop-muted">
            {revisions.find((r) => r.id === revision)?.label} · {capacity}{" "}
            players · {capacity === 2 ? "Exhibition" : "Round robin"} ·{" "}
            {2 * capacity * (capacity - 1)} Matches · No ladder points
          </p>
        </section>
      )}
      {events === null && !offline && (
        <p role="status">Loading competitions…</p>
      )}
      {events?.length === 0 && !focused && (
        <p>No competitions yet. Enter a revision to start the first one.</p>
      )}
      {events?.map((event) => {
        const matches = event.matches ?? []
        const failed = matches.filter(
          (m) => m.status === "failed_system",
        ).length
        const complete = matches.filter((m) => m.status === "complete").length
        const member = event.players.some((p) => p.handle === handle)
        const structured = event.orderContract === "structured-v1"
        const compatible =
          structured === revision.includes(":structured-v1:") &&
          revisionVisibility(revision) === event.visibility
        const open = event.capacity > event.players.length
        return (
          <section className="app-panel" key={event.id}>
            <div className="app-section-header">
              <div>
                <p className="workshop-muted">
                  {structured ? "Structured orders" : "JSON"} ·{" "}
                  {visibilityLabels[event.visibility]} ·{" "}
                  {arenaName(event.arena)} ·{" "}
                  {event.capacity === 2 ? "Exhibition" : "Round robin"} ·{" "}
                  {event.players.length} / {event.capacity} players
                </p>
                <h2>
                  <a href={href(event.id)}>{event.name}</a>
                </h2>
              </div>
              <div className="app-actions">
                {!focused && <a href={href(event.id)}>View room</a>}
                {open && revision && !member && !compatible && (
                  <p>
                    Choose a {structured ? "Structured orders" : "JSON"}{" "}
                    revision with {visibilityLabels[event.visibility]} to join.
                  </p>
                )}
                {open && revision && !member && (
                  <button
                    type="button"
                    className="primary"
                    disabled={busy || !compatible || !library}
                    onClick={() =>
                      void submit({
                        action: "join",
                        id: event.id,
                        revision,
                        spriteId,
                      })
                    }
                  >
                    Join competition
                  </button>
                )}
              </div>
            </div>
            <ul className={styles.players}>
              {event.players.map((p) => (
                <li key={p.handle}>
                  @{p.handle} · {languageNames[p.language] ?? p.language}
                  {p.handle === handle ? " (you)" : ""} · {p.spriteName}
                </li>
              ))}
            </ul>
            {open ? (
              <p role="status">
                Waiting for {event.capacity - event.players.length} more{" "}
                {event.capacity - event.players.length === 1
                  ? "player"
                  : "players"}
                . Share the room link with players using this server.
              </p>
            ) : (
              <>
                {!event.standings && (
                  <progress
                    value={complete}
                    max={matches.length}
                    aria-label="Completed Matches"
                  />
                )}
                <p role="status">
                  {complete} / {matches.length} Matches complete
                  {!event.standings && " · Standings pending"}
                </p>
                {failed > 0 && (
                  <div role="alert">
                    <p>
                      {failed} system {failed === 1 ? "failure" : "failures"}.
                      No points awarded. Check the runtime and Docker before
                      retrying.
                    </p>
                    {member && (
                      <button
                        disabled={busy}
                        onClick={() =>
                          void submit({ action: "retry", id: event.id })
                        }
                      >
                        Retry failed Matches
                      </button>
                    )}
                  </div>
                )}
                {event.standings && (
                  <>
                    <h3>Final standings</h3>
                    <table>
                      <thead>
                        <tr>
                          <th>Player</th>
                          <th>W</th>
                          <th>D</th>
                          <th>L</th>
                          <th>Points</th>
                        </tr>
                      </thead>
                      <tbody>
                        {event.standings.map((s) => (
                          <tr key={s.handle}>
                            <th scope="row">@{s.handle}</th>
                            <td>{s.wins}</td>
                            <td>{s.draws}</td>
                            <td>{s.losses}</td>
                            <td>
                              <strong>{s.points}</strong>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="workshop-muted">
                      Win 3 · Draw 1 · Loss 0. Wins break points ties. Equal
                      records share a place.
                    </p>
                  </>
                )}
                {focused && (
                  <>
                    <h3>Match results</h3>
                    {matches.map((m, i) => (
                      <div key={m.id} className={styles.game}>
                        <span>
                          {i + 1}. @{m.bottom} <small>bottom</small> · @{m.top}{" "}
                          <small>top</small>
                        </span>
                        <span>
                          @{m.first} first
                          {m.attempt > 1 && " · Attempt " + m.attempt}
                        </span>
                        <strong>
                          {m.status === "complete"
                            ? m.winner
                              ? "@" + m.winner + " won"
                              : "Draw"
                            : m.status === "failed_system"
                              ? "System failure"
                              : m.status === "running"
                                ? "Playing"
                                : "Queued"}
                        </strong>
                        {m.status === "complete" && (
                          <a
                            href={
                              "/matches/" + encodeURIComponent(m.id) + "/replay"
                            }
                          >
                            Replay
                          </a>
                        )}
                      </div>
                    ))}
                  </>
                )}
              </>
            )}
          </section>
        )
      })}
    </main>
  )
}
