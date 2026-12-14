import { revisionLabel, settingsForRevision } from "./local-draft.js"
import { useState } from "react"
import {
  boardCell,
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
type Choice = SoloReview["actions"][number]
function Sight({ move }: { move: Choice }) {
  const { cells, board, position } = move
  if (!cells || !board) return <p>Observation unavailable for this Action.</p>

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
            <div className={styles.cells} aria-label={label} role="group">
              {cells.map((c) => {
                const x = position.x + c.dx,
                  y = position.y + c.dy
                const { contents, facing } = i
                  ? c
                  : boardCell(board, move.soldier, x, y)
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
          </div>
        ))}
      </div>
      <small>
        Center is your Soldier. Blue is friendly, orange is enemy. ? obscured ·
        empty × wall # terrain ◆ STONE. Outlines mark the same hidden squares on
        both grids.
      </small>
    </>
  )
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
        {title} · {revisionLabel(review.revision)} · {review.revision.slice(-8)}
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
            Phase {move.phase} · Round {move.round} · Cycle{" "}
            {(move.cycle ?? 0) + 1}
            <br />
            {move.soldier} at ({move.position.x}, {move.position.y}), facing{" "}
            {move.facing} → <strong>{move.action}</strong>
          </p>
          <a href={replay + "?sequence=" + (move.sequence - 1)}>
            Before #{move.sequence}
          </a>{" "}
          <a href={replay + "?sequence=" + move.sequence}>
            View Action #{move.sequence}
          </a>
          <Sight move={move} />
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
  crossSetting,
  hasEarlier,
  notice,
  onTest,
  disabled,
}: {
  id: string
  prior: string | undefined
  crossSetting: boolean
  hasEarlier: boolean
  notice: string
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
        // Start at a recorded wide shadow when available. No board inference.
        const shadow =
          settingsForRevision(after.revision).visibility === "stone-cover-v1"
            ? after.actions.findIndex(
                (move) =>
                  (move.cells?.filter((cell) => cell.contents === "UNKNOWN")
                    .length ?? 0) >= 3,
              )
            : -1
        setIndex(Math.max(0, shadow))
        setMessage(
          (prior
            ? before
              ? "The recorded Match conditions differ. Showing this Match only. "
              : "The earlier Match couldn’t be loaded. Showing this Match only. "
            : "") +
            (shadow >= 0
              ? "Look for the shadow at Blue choice " +
                (shadow + 1) +
                ". What changes after that Action?"
              : "Choose a Blue Action to inspect its recorded view."),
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
  const choices = Array.from(
    { length: Math.max(0, ...pair.map((r) => r.actions.length)) },
    (_, i) => ({
      sequence:
        pair.at(-1)?.actions[i]?.sequence ?? pair[0]?.actions[i]?.sequence,
      hidden: pair.some((r) =>
        r.actions[i]?.cells?.some((c) => c.contents === "UNKNOWN"),
      ),
    }),
  )
  const nextHidden = choices.findIndex((c, i) => i > index && c.hidden)
  const firstHidden = choices.findIndex((c) => c.hidden)
  return (
    <div className={styles.inspect}>
      {!pair.length && notice && <p role="status">{notice}</p>}
      {!prior && hasEarlier && (
        <p>
          No compatible earlier revision found. Comparison requires the same
          arena and verified opponent code.
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {!pair.length ? (
        <button disabled={busy} onClick={() => void open()}>
          {busy
            ? "Reading…"
            : prior
              ? crossSetting
                ? "Compare revisions across settings"
                : "Compare revisions"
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
                : "Different local settings. Same arena, side, initiative and opponent code. The same choice number may show different positions."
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
              {choices.map(({ sequence, hidden }, i) => (
                <option key={i} value={i}>
                  {i + 1} · #{sequence}
                  {hidden ? " · ?" : ""}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={index + 1 >= choices.length}
            onClick={() => setIndex(index + 1)}
          >
            Next choice
          </button>
          {firstHidden >= 0 && (
            <button
              type="button"
              onClick={() =>
                setIndex(nextHidden < 0 ? firstHidden : nextHidden)
              }
            >
              Next obscured view
            </button>
          )}
          <div
            className={styles.columns}
            style={
              pair.length === 1
                ? { gridTemplateColumns: "minmax(0,1fr)" }
                : undefined
            }
          >
            {pair.map((r, i) => (
              <Position
                key={r.id}
                review={r}
                index={index}
                title={pair.length === 2 && !i ? "Before" : "Selected Match"}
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
          {notice && <p>{notice}</p>}
          <button disabled={disabled} onClick={onTest}>
            Test draft from this start
          </button>
        </>
      )}
    </div>
  )
}
