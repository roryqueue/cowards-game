import { useEffect, useRef, useState } from "react"
import { Diff } from "../source-tools.js"
import { settingsForRevision } from "../local-draft.js"
import { usePrivateDraft } from "../private-draft.js"
import { brief, tactics, type Example } from "./tactics.js"
import type { Note } from "./team.js"
import { savedSource, type Revision } from "./api.js"
import s from "./coach.module.css"

export function Proposal({
  current,
  examples,
  note,
  draftKey,
  handle,
  save,
  version,
}: {
  current: Revision
  examples: Example[]
  note: Note
  draftKey: string
  handle: string
  version: number
  save: (source: string, label: string) => Promise<boolean>
}) {
  const [source, setSource] = useState("")
  const [error, setError] = useState("")
  const [include, setInclude] = useState(false)
  const proposalPanel = useRef<HTMLDetailsElement>(null)
  const [paste, setPaste] = useState("")
  const [copy, setCopy] = useState("")
  const [choice, setChoice] = useState("")
  const format = current.sourceFormat
  const draft = usePrivateDraft(draftKey, "coach:" + handle, !!paste, {
    source: paste,
    sourceFormat: format === "javascript" ? "typescript" : format,
    label: current.id,
    notes: String(version),
    ...settingsForRevision(current.id),
  })
  useEffect(() => {
    let live = true
    void savedSource(current.id)
      .then((value) => {
        if (live) setSource(value)
      })
      .catch((e) => {
        if (live) setError(e.message)
      })
    return () => {
      live = false
    }
  }, [current.id])
  useEffect(() => {
    if (!paste) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [paste])
  // Reveal a recovered draft once the source loads. Keep the panel open
  // when the owner discards it so the next paste stays in reach.
  useEffect(() => {
    if (source && draft.saved && !paste && proposalPanel.current)
      proposalPanel.current.open = true
  }, [source, draft.saved, paste])
  if (error) return <p role="alert">{error}</p>
  if (!source) return <p>Reading your saved Strategy…</p>
  const options = tactics(format, source, examples)
  const tactic = options.find((t) => t.key === choice)
  const text = brief(note, format, include ? source : undefined)
  const old =
    draft.saved &&
    (draft.saved.label !== current.id || draft.saved.notes !== String(version))
  const proposal = paste || tactic?.source
  return (
    <>
      <h2>Try one change</h2>
      {options.length ? (
        <div className={s.pair}>
          {options.map((o) => (
            <button
              key={o.key}
              className={s.tactic}
              aria-pressed={choice === o.key}
              disabled={!!paste}
              onClick={() => setChoice(o.key)}
            >
              <strong>{o.title}</strong>
              <span>{o.benefit}</span>
              <span>Risk · {o.cost}</span>
              <code>
                {o.key} {o.from} → {o.to}
              </code>
            </button>
          ))}
        </div>
      ) : (
        <p>
          This revision has its own code. Automatic changes are available only
          for untouched trained TypeScript examples.
        </p>
      )}
      <details open={!options.length || undefined}>
        <summary>Work with an outside agent</summary>
        <p>
          Preview your brief. Nothing is sent from here. Review any text or
          comments for secrets before sharing.
        </p>
        <label className={s.inline}>
          <input
            type="checkbox"
            checked={include}
            onChange={(e) => {
              setInclude(e.target.checked)
              setCopy("")
            }}
          />{" "}
          Include my saved source
        </label>
        <textarea
          aria-label="Coaching brief"
          readOnly
          rows={8}
          value={text}
          onFocus={(e) => e.target.select()}
        />
        <button
          onClick={async () => {
            try {
              await window.navigator.clipboard.writeText(text)
              setCopy("Copied")
            } catch {
              setCopy("Select the preview and copy it manually.")
            }
          }}
        >
          Copy brief
        </button>{" "}
        <span role="status">{copy}</span>
      </details>
      <details ref={proposalPanel} open={!options.length || undefined}>
        <summary>Paste a proposed revision · {format}</summary>
        <p>
          Use the full file. This draft is separate from the Workshop editor.
        </p>
        {draft.saved && !paste && (
          <div className={s.notice}>
            {old ? (
              <>
                <p>
                  This draft predates the current team or instruction. Copy it
                  for review before discarding it.
                </p>
                <textarea
                  aria-label="Older proposal"
                  readOnly
                  value={draft.saved.source}
                />
              </>
            ) : (
              <button
                onClick={() => {
                  setChoice("")
                  setPaste(draft.saved!.source)
                }}
              >
                Recover proposal
              </button>
            )}
            <button
              onClick={() => {
                if (window.confirm("Discard this saved proposal?"))
                  draft.clear()
              }}
            >
              Discard saved proposal
            </button>
          </div>
        )}
        <label>
          Proposed source
          <textarea
            rows={6}
            spellCheck={false}
            disabled={!paste && !!draft.saved}
            value={paste}
            onChange={(e) => {
              setChoice("")
              setPaste(e.target.value)
            }}
          />
        </label>
        {paste && (
          <button
            onClick={() => {
              if (window.confirm("Discard your proposal?")) {
                setPaste("")
                draft.clear()
              }
            }}
          >
            Discard proposal
          </button>
        )}
        <small>{draft.status}</small>
      </details>
      {proposal && (
        <>
          <Diff before={source} after={proposal} />
          {proposal === source ? (
            <p>Same as the current revision. Change one decision first.</p>
          ) : (
            <button
              className={s.primary}
              onClick={async () => {
                if (
                  (await save(proposal, tactic?.title ?? "Coach proposal")) &&
                  paste
                )
                  draft.clear()
              }}
            >
              Validate &amp; save candidate
            </button>
          )}
          <p>
            Runs isolated validation and saves a new revision. Your lineup stays
            the same.
          </p>
        </>
      )}
    </>
  )
}
