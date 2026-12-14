import { useState } from "react"
import {
  firstDifference,
  samePosition,
  type SoloReview,
} from "./solo-review.js"
import {
  getReplayHref,
  getAccountRevisionSourceHref,
} from "./workshop-client-state.js"
import styles from "./practice.module.css"
import { Diff } from "./source-tools.js"

async function inspect(id: string): Promise<SoloReview> {
  const r = await fetch(
    "/api/workshop/inspect?match=" + encodeURIComponent(id),
    { cache: "no-store" },
  )
  if (!r.ok) throw Error()
  return r.json()
}
async function source(id: string) {
  const r = await fetch(getAccountRevisionSourceHref(id), { cache: "no-store" })
  if (!r.ok) throw Error()
  return r.text()
}
function Position({
  review,
  index,
  title,
}: {
  review: SoloReview
  index: number
  title: string
}) {
  const move = review.actions[index]
  const replay = getReplayHref(review.id)
  return (
    <article className={styles.position}>
      <strong>
        {title} ·{" "}
        {review.revision.includes(":structured-v1:")
          ? "Structured orders"
          : "JSON"}{" "}
        · {review.revision.slice(-8)}
      </strong>
      <h3>
        {review.result} · {review.active} ACTIVE left for Blue
      </h3>
      {review.facts.map(({ name, count, sequence }) => (
        <div key={name}>
          {name} · {count}{" "}
          {sequence !== undefined && (
            <a href={replay + "?sequence=" + sequence}>First #{sequence}</a>
          )}
        </div>
      ))}
      {move ? (
        <>
          <p>
            {move.soldier} at ({move.position.x}, {move.position.y}), facing{" "}
            {move.facing} → <strong>{move.action}</strong>
          </p>
          <a href={replay + "?sequence=" + move.sequence}>
            View Action #{move.sequence}
          </a>
          {move.cells ? (
            <>
              <div className={styles.cells} aria-label="Recorded perception">
                {move.cells.map((c) => (
                  <span
                    key={c.key}
                    title={c.contents + " " + (c.facing ?? "")}
                    style={{ gridRow: c.dy + 3, gridColumn: c.dx + 3 }}
                    data-unit={c.contents.split("_")[0]}
                  >
                    {c.contents === "EMPTY"
                      ? "·"
                      : c.contents === "WALL"
                        ? "×"
                        : c.contents.includes("STONE")
                          ? "◆"
                          : c.facing
                            ? (
                                {
                                  UP: "↑",
                                  DOWN: "↓",
                                  LEFT: "←",
                                  RIGHT: "→",
                                } as Record<string, string>
                              )[c.facing]
                            : "●"}
                  </span>
                ))}
              </div>
              <small>
                Center is this Soldier. Blue is friendly, orange is enemy. ×
                wall · ◆ STONE
              </small>
            </>
          ) : (
            <p>Observation unavailable for this Action.</p>
          )}
        </>
      ) : (
        <p>No recorded Action here.</p>
      )}
    </article>
  )
}
export function Inspect({
  id,
  prior,
  onTest,
  disabled,
}: {
  id: string
  prior: string | undefined
  onTest: () => void
  disabled: boolean
}) {
  const [pair, setPair] = useState<SoloReview[]>([])
  const [index, setIndex] = useState(0)
  const [message, setMessage] = useState("")
  const [diff, setDiff] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  async function open() {
    setBusy(true)
    setMessage("")
    try {
      const after = await inspect(id)
      const before = prior ? await inspect(prior).catch(() => null) : null
      if (!before || !samePosition(before, after)) {
        setPair([after])
        setMessage(
          "No compatible earlier revision available. Change the code and run the same setup to compare.",
        )
      } else {
        const first = firstDifference(before, after)
        setPair([before, after])
        setIndex(Math.max(0, first))
        setMessage(
          first < 0
            ? "Same recorded Soldier and Action sequence."
            : "First different Soldier or Action at Blue choice " +
                (first + 1) +
                ".",
        )
        const sources = await Promise.all([
          source(before.revision),
          source(after.revision),
        ]).catch(() => [])
        setDiff(sources)
      }
    } catch {
      setMessage("Unavailable. Check your account and recent solo history.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className={styles.inspect}>
      {message && <p role="status">{message}</p>}
      {!pair.length ? (
        <button disabled={busy} onClick={() => void open()}>
          {busy
            ? "Reading…"
            : prior
              ? "Compare revisions"
              : "Inspect my decisions"}
        </button>
      ) : (
        <>
          <strong>
            Owner review · Blue starts first · Both teams’ event totals
          </strong>
          <p>
            {pair.length === 2
              ? pair[0]?.opponentRevision === pair[1]?.opponentRevision
                ? "Matched arena, opponent revision, side and initiative. The same choice number may show different positions."
                : "Different order formats. Same arena, side, initiative and opponent code. The same choice number may show different positions."
              : ""}
          </p>
          <p>
            First Backstab ·{" "}
            {pair.map((r, i) => (
              <span key={r.id}>
                {i > 0 && " → "}
                {r.firstBackstab ? (
                  <a
                    href={
                      getReplayHref(r.id) +
                      "?sequence=" +
                      r.firstBackstab.sequence
                    }
                  >
                    {r.firstBackstab.victim ?? "Soldier"} caught at #
                    {r.firstBackstab.sequence}
                  </a>
                ) : (
                  "None recorded"
                )}
              </span>
            ))}
          </p>
          <label>
            Blue choice{" "}
            <select
              value={index}
              onChange={(e) => setIndex(Number(e.target.value))}
            >
              {Array.from(
                { length: Math.max(...pair.map((r) => r.actions.length)) },
                (_, i) => (
                  <option key={i} value={i}>
                    {i + 1}
                  </option>
                ),
              )}
            </select>
          </label>
          <div className={styles.columns}>
            {pair.map((r, i) => (
              <Position
                key={r.id}
                review={r}
                index={index}
                title={pair.length === 2 && !i ? "Before" : "Latest"}
              />
            ))}
          </div>
          {pair.length === 2 &&
            (diff.length === 2 ? (
              <Diff before={diff[0]!} after={diff[1]!} />
            ) : (
              <p>Source diff unavailable.</p>
            ))}
          <p>
            Test your current code from this Match’s opening in isolation. Later
            positions may differ. Private memory, objectives and arbitrary
            mid-Match restarts are unavailable here.
          </p>
          <button disabled={disabled} onClick={onTest}>
            Test draft from this start
          </button>
        </>
      )}
    </div>
  )
}
