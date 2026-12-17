"use client"

import { useEffect, useState } from "react"
import {
  revisionLabel,
  settingsLabel,
  type DraftSettings,
} from "./local-draft.js"
import type { CandidateBook } from "./candidates.js"
import type { WorkshopRevisionSummary } from "./types.js"
import { post } from "./coach/api.js"
import styles from "./practice.module.css"

type Start = CandidateBook["candidates"][number]["starts"][number]
export function CandidatePanel({
  handle,
  revision,
  source,
  sourceFormat,
  settings,
  busy,
  refresh,
  repeat,
  book,
  setBook,
}: {
  handle: string
  revision: WorkshopRevisionSummary | undefined
  source: string
  sourceFormat: string
  settings: DraftSettings
  busy: boolean
  refresh: string
  repeat: (start: Start) => void
  book: CandidateBook
  setBook: (next: CandidateBook) => void
}) {
  const [name, setName] = useState("")
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState("")
  const [hash, setHash] = useState("")
  const id = revision?.id
  const item = book.candidates.find((c) => c.revisionId === id)
  useEffect(() => {
    let active = true
    setHash("")
    if (id)
      void globalThis.crypto.subtle
        .digest("SHA-256", new TextEncoder().encode(source))
        .then((digest) => {
          if (active)
            setHash(
              Array.from(new Uint8Array(digest), (v) =>
                v.toString(16).padStart(2, "0"),
              ).join(""),
            )
        })
    return () => {
      active = false
    }
  }, [id, source])
  useEffect(() => {
    setMessage("")
    setName(item?.label ?? revision?.label ?? "")
  }, [id, item?.label, revision?.label])
  const missing = !!id && !item
  useEffect(() => {
    if ((!refresh && !missing) || pending) return
    let active = true
    void fetch("/api/workshop/candidates", {
      headers: { "x-workshop-account": handle },
      cache: "no-store",
    })
      .then(async (r) => {
        if (!r.ok) throw Error()
        const next = await r.json()
        if (active) setBook(next)
      })
      .catch(() => {
        if (active)
          setMessage("Practice evidence unavailable. Reload to retry.")
      })
    return () => {
      active = false
    }
  }, [refresh, handle, setBook, pending, id, missing])
  if (!id || !revision)
    return (
      <p>
        Choose a saved revision to name, practice or field it. Your draft stays
        in the editor.
      </p>
    )
  const same = book.candidates.filter(
    (c) =>
      c.sourceHash === revision.sourceHash && c.revisionId !== id && c.tested,
  )
  const changed =
    hash !== revision.sourceHash ||
    sourceFormat !== revision.sourceFormat ||
    settingsLabel(settings) !== revisionLabel(id)
  const earlier = book.candidates.flatMap((c) =>
    c.starts.map((s) => ({ ...s, id: c.revisionId, label: c.label })),
  )
  const starts = earlier.filter((s) => s.id === id)
  async function save(action: "name" | "select") {
    setPending(true)
    try {
      setBook(
        await post<CandidateBook>("candidates", handle, {
          action,
          revisionId: id,
          ...(action === "name" && { label: name.trim() }),
        }),
      )
      setMessage(
        action === "select"
          ? "Selection saved. Confirm the entry in Competitions."
          : "Private name saved.",
      )
    } catch {
      setMessage("Could not confirm this change. Reload the candidate list.")
    } finally {
      setPending(false)
    }
  }
  return (
    <section className={styles.candidate} aria-label="Private candidate">
      <strong>
        {item?.label ?? revision.label} · {id.slice(-8)}
      </strong>
      <p>
        {item?.tested
          ? "Tested this ID · " + starts.length + " completed solo starts"
          : "No completed solo test recorded for this ID."}{" "}
        {hash
          ? changed
            ? "Draft differs. Practice and entry use the saved revision."
            : "Draft matches the saved source and settings."
          : "Checking draft…"}
      </p>
      {item?.missingEvidence && (
        <p>Some recorded conditions are missing. Repeat a fresh baseline.</p>
      )}
      {same.length > 0 && (
        <p>
          Identical source was tested under a different ID ·{" "}
          {same.map((c) => c.revisionId.slice(-8)).join(", ")}. Those tests
          belong to that ID.
        </p>
      )}
      <div className={styles.traceButtons}>
        <label>
          Private candidate name
          <input
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <button
          type="button"
          disabled={pending || !name.trim()}
          onClick={() => void save("name")}
        >
          Save name
        </button>
      </div>
      <details>
        <summary>Recorded starts and repeat options</summary>
        {earlier.length === 0 && (
          <p>Launch a test below to record the first start.</p>
        )}
        {[...starts, ...earlier.filter((s) => s.id !== id)].map((s) => {
          const compatible =
            revisionLabel(s.id) === revisionLabel(id) && s.available
          return (
            <div key={s.matchId}>
              <a
                href={
                  "/matches/" +
                  encodeURIComponent(s.matchId) +
                  "/replay?view=player"
                }
              >
                {s.label} · {s.id.slice(-8)}
              </a>
              {" · "}
              {s.arena === "smoke" ? "Smoke" : "Standard Cross"} ·{" "}
              {s.startingSide}, {s.initialInitiative} vs{" "}
              {s.opponent.startsWith("strategy-") ? "own" : s.opponent} ·{" "}
              {s.opponentRevisionId.slice(-8)} ({s.opponentCoordinates}) ·{" "}
              {s.seed}{" "}
              {compatible ? (
                <button
                  type="button"
                  disabled={busy || pending}
                  onClick={() => repeat(s)}
                >
                  Repeat with {id.slice(-8)}
                </button>
              ) : (
                <span>Opponent or settings differ. Start a fresh trial.</span>
              )}
            </div>
          )
        })}
      </details>
      <div className={styles.traceButtons}>
        {book.selected === id ? (
          <a href={"/competitions?revision=" + encodeURIComponent(id)}>
            Review selected entry · {id.slice(-8)}
          </a>
        ) : (
          <button
            type="button"
            disabled={pending || busy}
            onClick={() => void save("select")}
          >
            Select for competition
          </button>
        )}
        {book.selected && book.selected !== id && (
          <span>Selected for competition · {book.selected.slice(-8)}</span>
        )}
      </div>
      {message && <p role="status">{message}</p>}
    </section>
  )
}
